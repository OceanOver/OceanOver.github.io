---
title: "TomeCal 技术栈全景：一个对话式日历应用的选型与架构"
description: "TomeCal 是一个日历优先的应用：用一句话把日程放进日历，支持场景模板、CalDAV 单向同步、事件级提醒与订阅计费。这篇是它的技术栈复盘——前端、后端、AI Agent、部署四个层面，聊聊每个选型为什么这么做。"
pubDatetime: 2026-12-01T00:00:00+08:00
tags: [ "Next.js", "FastAPI", "LangChain", "架构" ]
draft: false
---
最近把一直在做的 [TomeCal](https://tomecal.cc) 整理了一遍。它是一个**日历优先的应用**，核心体验是"用一句话把日程放进日历"——通过对话式 AI 创建和修改日程与任务，辅以场景模板、CalDAV 单向拉取、事件级提醒，以及订阅计费。中英双语（zh-CN / en-US），支持 PWA 安装到桌面。

一句话概括它的形态：**Next.js 前端 + FastAPI 后端 + LangChain Agent + PostgreSQL，Docker Compose 部署**。

这篇文章从前端、后端、Agent、部署四个层面拆解它的技术栈，聊聊每个选型"为什么这么做"。

<img src="/assets/posts/tomecal-tech-stack/tomecal-architecture.png" width="800" height="578" align=center />

## 一、全景架构：公网只有一个入口

生产环境由四个容器组成：

| 容器      | 职责            | 说明                                                                         |
| --------- | --------------- | ---------------------------------------------------------------------------- |
| `caddy` | 唯一公网入口    | 自动 TLS，80/443；`/cal /auth /billing /webhooks` 直达 api，其余全部给 web |
| `web`   | Next.js 14 前端 | React 18 · Zustand · Tailwind · shadcn/ui                                 |
| `api`   | FastAPI 后端    | auth · cal · caldav · chat(SSE) · billing · reminder + 3 个常驻 worker  |
| `pg`    | PostgreSQL 16   | 仅内网可达，另绑宿主机 loopback 供 SSH 隧道查询                              |

两个设计点说一下：

**同源部署消灭 CORS。** 浏览器只跟 Caddy 说话，api 请求全部走同源反代，CORS 中间件默认不挂载。AI 聊天走 `/cal` 路径的 SSE 流式响应，Caddy 配了 `flush_interval -1`，保证每个 token 即时推送到浏览器。

**配置驱动的部署形态。** 数据库连接、鉴权密钥、第三方服务的开关全部外置到环境变量；数据库统一用 PostgreSQL（psycopg 3），schema 交给 Alembic 管理。本地开发与线上部署是同一套代码，只差一份配置，不维护两个分支。

## 二、前端：Next.js 14 + React 18

| 领域   | 选型                                                              |
| ------ | ----------------------------------------------------------------- |
| 框架   | Next.js 14（App Router）· React 18 · TypeScript                 |
| 状态   | Zustand（+ immer），URL 状态用 nuqs                               |
| 数据   | SWR                                                               |
| UI     | Tailwind CSS + shadcn/ui（Radix 全家桶）                          |
| 交互   | @dnd-kit 拖拽 · react-day-picker · react-hotkeys-hook · sonner |
| 国际化 | i18next + 浏览器语言探测 + RTL 检测                               |
| 测试   | vitest + Testing Library + jsdom                                  |

日 / 周 / 月 / 议程 / 任务五种视图都建在这套组件体系上。工程化上比较讲究：ESLint 挂了 import-sort、unicorn 一整套插件，还用 **dpdm 做循环依赖检查**——循环依赖刚冒头就会报警，而不是烂掉之后靠人肉排查。

### 双模式 Service Seam：前端可以脱离后端开发

这是前端里我自己最满意的一处设计。所有数据读写都收敛到一个**服务接口缝**上，只有两个实现知道持久化的存在：

```ts
// frontend/src/services/calendar/index.ts
export const calendarService: CalendarService =
  SERVICE_MODE === 'server' ? new CalendarRemote() : new CalendarLocalMock();
```

- `pnpm dev:mock`：数据存 localStorage，**不启动后端就能开发和演示**；
- `pnpm dev:server`：走真实 FastAPI。

页面和 store 只依赖接口定义，后端接入不碰任何 UI 代码。顺带的好处：模板种子数据在前后端各有一份对齐的实现，后端 Agent 的 `apply_template` 工具直接移植了前端的排布算法，两边行为完全一致。

## 三、后端：FastAPI + SQLAlchemy 2.0

| 领域   | 选型                                                                         |
| ------ | ---------------------------------------------------------------------------- |
| 框架   | FastAPI + uvicorn · pydantic v2                                             |
| ORM    | SQLAlchemy 2.0（`mapped_column` 新风格）+ Alembic                          |
| 认证   | fastapi-users：注册 / 登录 / 邮箱验证 / 密码重置 / Google OAuth，argon2 散列 |
| 邮件   | Resend                                                                       |
| 包管理 | uv workspace + hatchling，版本号唯一来源 `__init__.py`                     |
| 质量   | ruff · pytest（测试组里带了 radicale，起一个真的 CalDAV 服务来测同步）      |

启动入口是一个 CLI：`uv run tomecal start --api`。`oss`（自托管）模式启动时自动建表，并挂起三个后台循环：**CalDAV 同步、提醒调度、未验证用户清理**。

## 四、AI Agent 层：LangChain 1.x + 两阶段确认

对话是 TomeCal 的灵魂，实现不长，但设计上花的心思最多。

<img src="/assets/posts/tomecal-tech-stack/tomecal-agent-flow.png" width="800" height="524" align=center />

**底座**是 LangChain 1.x 的标准 `create_agent`，模型走 OpenAI 兼容端点（`MODEL_API_BASE` / `MODEL_CHAT_MODEL` 可任意替换），可选 Tavily 联网搜索。工具层是一组普通 async 函数——可以直接单元测试——再用 `@tool` 壳接入 LLM。

**六个工具按"写语义"分级**，这是整个设计里最有趣的部分：

| 分级       | 工具                                   | 执行策略                                            |
| ---------- | -------------------------------------- | --------------------------------------------------- |
| 只读       | `list_events` · `find_free_slot`  | 直接执行                                            |
| 可撤回写入 | `create_event` · `apply_template` | 直接执行（新增可以整体删除撤回）                    |
| 危险操作   | `update_event` · `delete_event`   | **不直接执行**，返回 `needs_confirm` 确认卡 |

为什么这么分？让 AI 自由修改或删除用户的既有日程，风险不可控；但把所有操作都套上确认，体验又变得繁琐。分级的好处是：**大多数操作零摩擦，危险操作多一次点击**。

危险操作走**两阶段确认**：第一轮只生成确认卡展示给用户，不执行任何写操作；用户点确认后，前端携带 `call_id` 和参数请求 `/cal/chat/agent/confirm` 二次执行，服务端**重做归属校验后才真正执行**——确认卡本身无状态，不保存待执行的操作，参数即使被篡改，也过不了归属校验。对"不存在"与"非本人"，校验统一返回 `event_not_owned`，不给探测留口子。

**流式响应**一共四个 SSE 事件：`delta`（文本流）、`tool_call`（工具状态行）、`done`、`error`。一个克制的细节：`tool_call` 的中英文文案（"查看日历事项"、"创建日程"……）是**服务端按工具名映射的，不取 LLM 输出**——UI 文案不受模型幻觉影响。会话上下文截取最近 20 条。

**配额**：一轮对话 = 一次用户请求，入口处原子扣减（429 提前拒绝），超限尝试也计数，防止并发场景下少计。免费版每月 20 条、Pro 1000 条，月界取 UTC 自然月。前端展示值一律从 `/cal/usage` 接口拉取，代码里禁止另存常量副本。

另外，仓库里还保留了一个只读**知识库模块**（FAISS 向量 + jieba 分词 + BM25 的混合检索）——TomeCal 的前身是一个私有 RAG 应用，这套基础设施留了下来。

## 五、CalDAV 单向同步：一个务实的轮询 worker

同步是**单向拉取、只读聚合**：把用户勾选的外部日历（Nextcloud、iCloud 等）拉进来展示，不回写。几个技术点：

- `caldav` + `icalendar` + `python-dateutil`：拉取、解析、RRULE 与时区展开；
- 凭据用 **Fernet 对称加密**落库，主密钥独立配置，解密只发生在同步瞬间；
- 调度是 lifespan 里的常驻线程，默认 300 秒一轮（带 ±30 秒抖动，避免整点共振）；
- 失败处理：单日历失败独立事务落审计日志，不中断整轮；连续失败按 `[30, 120, 600, 3600]` 秒逐级退避，成功即清零。

一个实现细节值得一提：退避计数挂在进程级内存 dict 上，而不是 ORM 实例属性——因为事务 rollback 会 expire 实例，下一轮重查又是新对象，挂在实例上计数必然归零，退避永远卡在第一步。这种坑只有踩过才知道。

worker 与手动同步暂不共享锁，并发双拉靠数据库唯一键自愈。代码注释里明确写着："v1 单进程可接受，多实例前须先引入互斥。"**把已知限制写进注释，比过度设计更诚实。**

## 六、提醒引擎与订阅计费

**提醒**：60 秒轮询循环，启动时先补跑一轮，支持全局提醒与事件级覆盖。策略和 CalDAV worker 一致：异常吞掉继续跑，永不因单次失败停摆。

**计费**：Creem 订阅（checkout / portal / webhook）。配额与定价的唯一权威源是 `billing/usage.py` 一个文件：免费 20 条 / 月，Pro 1000 条 / 月。用量表以 `(user_id, month)` 为主键，原子 upsert 维护——没有行就是 0，天然无并发竞态。

## 七、部署与 CI/CD

`docker-compose.prod.yaml` 里全是小细节：

- 每个容器都有内存上限（Caddy 128M / web 512M / api 768M / pg 768M）和日志轮转（10M × 3 个文件）；
- api 带健康检查，pg 带 `pg_isready`，api 等 pg 健康后才启动；
- pg 只绑 `127.0.0.1:5432`，公网不可达，本地查库走 SSH 隧道。

CI/CD 用 GitHub Actions：push 到 main（按路径过滤，改了前端才构建 web）→ 构建 api / web 双镜像推 GHCR（`git sha` + `latest` 双标签，用 GHA 缓存加速）→ SSH 进 VPS：`pull → up -d → alembic upgrade → 健康检查`。DNS 和边缘防护交给 Cloudflare。

## 复盘：这几点我认为最值

1. **Service Seam 双模式**——接口缝隔离持久化，前端永远可以离线跑，后端是可插拔的。
2. **Agent 工具写语义分级**——只读直执行、可撤回直执行、危险操作二次确认，把"AI 能做什么"变成一张明确的权限表，而不是一句 prompt 里的"请小心"。
3. **确认卡无状态 + 服务端重校验**——不信任前端传回的任何参数，安全边界留在服务端。
4. **单一权威源**——配额定价只在一个文件、版本号只在一处、UI 文案由服务端映射。散落的常量是 bug 的温床。
5. **配置外置**——数据库、密钥、第三方服务的开关全走环境变量，本地与线上是同一套代码，不维护两个分支。
6. **把已知限制写进注释**——"多实例前须先引入互斥"，比假装架构能无限扩展更务实。
