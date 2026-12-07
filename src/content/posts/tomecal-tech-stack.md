---
title: "TomeCal 技术栈全景：一个对话式日历应用的选型与架构"
description: "TomeCal 是一个日历优先的应用：用一句话把日程放进日历，支持场景模板、任务、CalDAV/ICS 订阅同步、图片输入、事件级提醒与订阅计费。这篇是它的技术栈复盘——前端、后端、AI Agent、部署四个层面，聊聊每个选型为什么这么做。"
pubDatetime: 2026-12-07T12:00:00+08:00
tags: [ "Next.js", "FastAPI", "LangChain", "架构" ]
draft: false
---
最近把一直在做的 [TomeCal](https://tomecal.cc) 整理了一遍。它是一个日历优先的应用，核心体验是"用一句话把日程放进日历"——通过对话式 AI 创建和修改日程与任务、铺入场景模板，聊天里现在还能发图片让它解析；日程来源除了手动与 AI，还有 CalDAV 单向拉取和 ICS 订阅（覆盖 Google 日历的"私密 iCal"地址），辅以事件级提醒与订阅计费。中英双语（zh-CN / en-US），支持 PWA 安装到桌面。

一句话概括它的形态：Next.js 前端 + FastAPI 后端 + LangChain Agent + PostgreSQL，Docker Compose 部署。

这篇文章从前端、后端、Agent、部署四个层面拆解它的技术栈，聊聊每个选型"为什么这么做"。文章首发后项目又迭代了一轮（ICS 订阅、任务与模板服务端化、聊天图片输入），这篇照当前状态更新了一遍。

<img src="/assets/posts/tomecal-tech-stack/tomecal-architecture.png" width="800" height="578" align=center />

## 一、全景架构：公网只有一个入口

生产环境由四个容器组成：

| 容器      | 职责            | 说明                                                                         |
| --------- | --------------- | ---------------------------------------------------------------------------- |
| `caddy` | 唯一公网入口    | 自动 TLS，80/443；`/cal /auth /billing /webhooks` 直达 api，其余全部给 web |
| `web`   | Next.js 14 前端 | React 18 · Zustand · Tailwind · shadcn/ui                                 |
| `api`   | FastAPI 后端    | auth · cal · caldav · templates · chat(Agent SSE) · billing · reminder + 4 个常驻循环 |
| `pg`    | PostgreSQL 16   | 仅内网可达，另绑宿主机 loopback 供 SSH 隧道查询                              |

两个设计点说一下：

**同源部署消灭 CORS。** 浏览器只跟 Caddy 说话，api 请求全部走同源反代，CORS 中间件默认不挂载。AI 聊天走 `/cal` 路径的 SSE 流式响应，Caddy 配了 `flush_interval -1`，保证每个 token 即时推送到浏览器。

**配置驱动的部署形态。** 数据库连接、鉴权密钥、第三方服务的开关全部外置到环境变量；生产统一用 PostgreSQL（psycopg 3），schema 交给 Alembic 管理；本地开发与自托管默认 SQLite，启动即建表，一份 `DATABASE_URL` 即可切换。本地开发与线上部署是同一套代码，只差一份配置，不维护两个分支。

## 二、前端：Next.js 14 + React 18

| 领域   | 选型                                                              |
| ------ | ----------------------------------------------------------------- |
| 框架   | Next.js 14（App Router）· React 18 · TypeScript                 |
| 状态   | Zustand（+ immer），URL 状态直接走 Next.js searchParams（视图 / 日期 / 事件深链） |
| UI     | Tailwind CSS + shadcn/ui（Radix 全家桶）                          |
| 交互   | react-day-picker · react-textarea-autosize · sonner              |
| 聊天渲染 | 自研 mdLite 轻量 Markdown（表格 / 分隔线 / 行内格式），没为这个引 react-markdown |
| 国际化 | i18next + SSR 首访语言协商（cookie → Accept-Language）+ RTL 检测  |
| 测试   | vitest + Testing Library + jsdom                                  |

日 / 周 / 月 / 议程 / 任务五种视图都建在这套组件体系上。工程化上比较讲究：ESLint 挂了 import-sort、unicorn 一整套插件，还用 **dpdm 做循环依赖检查**——`pnpm lint` 一条命令把三者串起来，循环依赖刚冒头就会报警，而不是烂掉之后靠人肉排查。

### 双模式 Service Seam：前端可以脱离后端开发

这是前端里我自己最满意的一处设计。所有数据读写都收敛到一个**服务接口缝**上，只有两个实现知道持久化的存在。这套模式后来复制到了九个领域缝（auth / billing / calendar / caldav / categories / chatlog / prefs / templates + chatagent），模板、分类这些后加的领域都是照着它接入的：

```ts
// frontend/src/services/calendar/index.ts
export const calendarService: CalendarService =
  SERVICE_MODE === 'server' ? new CalendarRemote() : new CalendarLocalMock();
```

- `pnpm dev:mock`：数据存 localStorage，**不启动后端就能开发和演示**；
- `pnpm dev:server`：走真实 FastAPI。

页面和 store 只依赖接口定义，后端接入不碰任何 UI 代码。也不是每个缝都有两副面孔：CalDAV 连接在本地模式没有可模拟的东西，只有 remote 实现；billing 的双实现则内联在同一个文件里。模板走了另一条路：升级成服务端一等实体，13 个官方模板入库为权威源，排布算法保持三端同源：后端 `template_engine.py` 与前端 `_lib/template.ts` 是同一套 autoFrom / 冲突避让逻辑，Agent 的 `apply_template` 工具也查这份实现，铺出来的周计划完全一致。

## 三、后端：FastAPI + SQLAlchemy 2.0

| 领域   | 选型                                                                         |
| ------ | ---------------------------------------------------------------------------- |
| 框架   | FastAPI + uvicorn · pydantic v2                                             |
| ORM    | SQLAlchemy 2.0（`mapped_column` 新风格）+ Alembic                          |
| 认证   | fastapi-users：注册 / 登录 / 邮箱验证 / 密码重置 / Google OAuth，argon2 散列 |
| 邮件   | Resend                                                                       |
| 包管理 | uv workspace + hatchling，版本号唯一来源 `__init__.py`                     |
| 质量   | ruff · pytest（测试组里带了 radicale，起一个真的 CalDAV 服务来测同步）      |

启动入口是一个 CLI：`uv run tomecal start --api`。oss（自托管）模式默认 SQLite、启动即建表，生产把 `DATABASE_URL` 指向 PostgreSQL 即完成切换；FastAPI lifespan 里挂了四个常驻循环：**CalDAV/ICS 同步（300 秒一轮）、提醒调度（60 秒）、未验证用户清理（24 小时）、删除宽限期清理（24 小时）**。

这一轮迭代里，几个领域升级成了服务端一等能力。模板有了 `templates` 表和 `/cal/templates` 路由（preview / apply / pause / defer / revert），铺入单事务原子完成；Free 用户限 3 个并行模板，超了就 409 `template_quota_exceeded`，前端据此弹升级引导。任务有了独立模块（`/cal/tasks` CRUD + 日历里的 TaskPopover），分类开放用户自定义（`/cal/categories`），自己的日历可一键导出标准 ICS（`/cal/events/export.ics`）。账户支持自助删除，数据保留 7 天宽限期，之后由清理循环物理清除；另有一个无鉴权的 `/cal/healthz`，专供容器探针。

## 四、AI Agent 层：LangChain 1.x + 两阶段确认

TomeCal 的主交互就是对话，实现不长，但设计上花的心思最多。

<img src="/assets/posts/tomecal-tech-stack/tomecal-agent-flow.png" width="800" height="534" align=center />

**底座**是 LangChain 1.x 的标准 `create_agent`，模型走 OpenAI 兼容端点（`MODEL_API_BASE` / `MODEL_CHAT_MODEL` 可任意替换），可选 Tavily 联网搜索。工具层是一组普通 async 函数——可以直接单元测试——再用 `@tool` 壳接入 LLM。系统提示注入用户时区的"今天"、未来 7 天事件（≤20）、全部未完成任务（≤20）和官方模板清单，多数上下文问题不用查库就能答对。

**十个工具按"写语义"分级**，这是整个设计里最有趣的部分：

| 分级       | 工具                                                                                       | 执行策略                                     |
| ---------- | ------------------------------------------------------------------------------------------ | -------------------------------------------- |
| 只读       | `list_events` · `find_free_slot`                                                      | 直接执行                                     |
| 可撤回写入 | `create_event` · `create_task` · `complete_task`                                | 直接执行（新增可以整体删除撤回）             |
| 危险操作   | `update_event` · `delete_event` · `update_task` · `delete_task` · `apply_template` | 不直接执行，返回 `needs_confirm` 确认卡 |

为什么这么分？让 AI 自由修改或删除用户的既有日程，风险不可控；但把所有操作都套上确认，体验又变得繁琐。分级的好处是：**大多数操作零摩擦，危险操作多一次点击**。任务工具加入后规则原样平移：新建和勾选完成直接执行，改与删要确认。

危险操作走**两阶段确认**：第一轮只生成确认卡展示给用户，不执行任何写操作；用户点确认后，前端携带 `call_id` 和参数请求 `/cal/chat/agent/confirm` 二次执行，服务端重做归属校验后才真正执行——确认卡本身无状态，不保存待执行的操作，参数即使被篡改，也过不了归属校验。对"不存在"与"非本人"，校验统一返回 `event_not_owned`，不给探测留口子。`apply_template` 这轮也移进了确认档：确认卡附带 preview 干跑结果，看清要铺哪几块再放行；铺入成功的消息附一枚"撤销"按钮，指向 `/cal/templates/{id}/revert`，窗口到用户下一条消息为止。另外，CalDAV 拉进来的远程事件一律只读（`event_readonly`），AI 改不动别人的镜像。

**流式响应**一共六个 SSE 事件：`delta`（文本流）、`tool_status`（工具运行状态行）、`cards`（结构化事件卡）、`tool_call`（确认卡）、`done`、`error`。一个克制的细节：`tool_status` 的中英文文案（"查看日历事项"、"创建日程"……）是**服务端按工具名映射的，不取 LLM 输出**——UI 文案不受模型幻觉影响。查询和创建的结果渲染成可点的事件卡片，深链直达日历对应时刻。会话上下文截取最近 20 条。

**图片输入**是这轮新增的：`POST /cal/chat/image` 上传后拿 `image_id`，类型校验靠**文件头 magic number 嗅探**而非 content-type；5MB 上限、1MB 分块读取、超限即断，不给无界内存读取留机会；入库前用 pillow 降采样（仅当 >512KB 且长边 >1600px：EXIF 转正、缩到 1600、JPEG 质量 85），LLM 侧的 base64 负载随存储同步下降。对话时把最后一条历史替换成带图片的多模态消息，**历史不回放旧图**，边界写在系统提示里。图片消息按 2 个额度单位计。

**配额**：一轮对话 = 一次用户请求，入口处原子扣减（429 提前拒绝），超限尝试也计数，防止并发场景下少计。免费版每月 20 条、Pro 1000 条，月界取 UTC 自然月。前端展示值一律从 `/cal/usage` 接口拉取，代码里禁止另存常量副本。

这轮还做了一点减法：TomeCal 的前身是一个私有 RAG 应用，那套 FAISS + jieba + BM25 的知识库代码整体删掉了，还专门写了守卫测试，防止它哪天被"顺手"加回来。删代码比加代码更需要决心。

## 五、日历同步：CalDAV 之外，加了 ICS 订阅

同步是**单向拉取、只读聚合**：把用户勾选的外部日历拉进来展示，不回写。这轮最大的变化是接入源从一类变成两类，`kind ∈ {caldav, ics}` 由数据库 CHECK 约束钉死。

**CalDAV**（Nextcloud、iCloud、Fastmail）：`caldav` + `icalendar` + `python-dateutil` 拉取解析，`sync-collection` 增量同步（服务端不支持 RFC 6578 就回退全量 + href 差集删除），密码用 **Fernet 对称加密**落库，主密钥独立配置，解密只发生在同步瞬间。

**ICS 订阅**：为 Google 日历准备的绕行道，个人账号不对第三方开放 CalDAV，但"私密 iCal"订阅地址人人都有。这里的凭据模型很特别：**订阅 URL 本身就是凭据**，整条 URL 加密存进 `url_enc`，明文字段只落一份掩码（`scheme://host/…末 4 字符`），前端回显只见掩码，日志不出 URL。同步走全量拉取 + **UID 差集删除**，代码注释里特意写明：Google 的例外事件与 master 共享 UID，差集要按 UID 判。

两类源共用同一个 worker：调度是 lifespan 里的常驻线程，默认 300 秒一轮（带 ±30 秒抖动，避免整点共振）；失败处理也一致，单日历失败独立事务落审计日志，不中断整轮，连续失败按 `[30, 120, 600, 3600]` 秒逐级退避，成功即清零。

一个实现细节值得一提：退避计数挂在进程级内存 dict 上，而不是 ORM 实例属性——因为事务 rollback 会 expire 实例，下一轮重查又是新对象，挂在实例上计数必然归零，退避永远卡在第一步。这种坑只有踩过才知道。

worker 与手动同步暂不共享锁，并发双拉靠数据库唯一键自愈。代码注释里明确写着："v1 单进程部署可接受，多实例前须先引入互斥。"**把已知限制写进注释，比过度设计更诚实。**

## 六、提醒引擎与订阅计费

**提醒**：60 秒轮询循环，启动时先补跑一轮（代码注释原话："先跑一轮再睡 60s"），支持全局提醒与事件级覆盖。策略和同步 worker 一致：异常吞掉继续跑，永不因单次失败停摆。

**计费**：Creem 订阅（checkout / portal / webhook）。配额与定价的唯一权威源是 `billing/usage.py` 一个文件：免费 20 条 / 月，Pro 1000 条 / 月。用量表以 `(user_id, month)` 为主键，原子 upsert 维护——没有行就是 0，天然无并发竞态。这轮还修了一个只在真实支付时才暴露的 bug：生产 compose 漏透传 `FRONTEND_URL`，Creem checkout 的回跳会落进 localhost 默认值；现在显式透传，支付完成固定回到 tomeal.cc 的账单页。

## 七、部署与 CI/CD

`docker-compose.prod.yaml` 里全是小细节：

- 每个容器都有内存上限（Caddy 128M / web 512M / api 768M / pg 768M）和日志轮转（10M × 3 个文件）；
- api 的健康检查打 `/cal/healthz`，一个无鉴权、专为探针开的端点；pg 带 `pg_isready` 且限了 `max_connections=50`，api 等 pg 健康后才启动；
- pg 只绑 `127.0.0.1:5432`，公网不可达，本地查库走 SSH 隧道。

CI/CD 用 GitHub Actions：push 到 main（按路径过滤，改了前端才构建 web）→ 构建 api / web 双镜像推 GHCR（`git sha` + `latest` 双标签，用 GHA 缓存加速）→ SSH 进 VPS：`pull → up -d → 健康轮询（18 次 × 5 秒，失败时兜底打 127.0.0.1 并带 Host 头重试）`。**alembic 那一步从 CI 里拿掉了**：api 镜像的 ENTRYPOINT 是 `alembic upgrade head && exec python -m tomecal.cli start --api`，迁移在容器每次启动时自动跑，schema 版本跟着发布顺序走，也少了一个可能在错误顺序下执行的手工步骤。DNS 和边缘防护交给 Cloudflare。

## 复盘：这几点我认为最值

1. Service Seam 双模式：接口缝隔离持久化，前端永远可以离线跑，后端是可插拔的。新领域（模板、分类）照着同一个模式接入，成本几乎为零。
2. Agent 工具写语义分级：十个工具，五个直执行、五个二次确认，把"AI 能做什么"变成一张明确的权限表，而不是一句 prompt 里的"请小心"。任务工具加入时规则原样平移，说明这张表立得住。
3. 确认卡无状态 + 服务端重校验：不信任前端传回的任何参数，安全边界留在服务端。模板铺入还带 preview 干跑和一键撤销。
4. 单一权威源：配额定价只在一个文件、版本号只在一处、工具文案由服务端映射、模板排布算法三端同源。散落的常量是 bug 的温床。
5. 配置外置：数据库、密钥、第三方服务的开关全走环境变量，本地与线上是同一套代码，不维护两个分支。
6. 已知限制写进注释：worker 与手动同步暂不共享锁，代码里注明"v1 单进程部署可接受，多实例前须先引入互斥"。
7. 删代码也要有仪式感：前身 RAG 的知识库整模块移除，还配了守卫测试防止复活。依赖还挂在 pyproject 里没清，是下一笔要还的债，但至少代码不会自己长回来。
