# OceanOver 个人主页重建 — 设计文档

日期：2026-11-30
状态：已确认（用户批准：作品集+博客兼顾 / 极简耐看风格）

## 1. 背景与问题

现状（OceanOver.github.io，Hexo 站）：

- Hexo 3.8 + NexT v6.6.0 (Pisces)，均为 2018 年版本，主题生态已停止演进
- 部署依赖 Travis CI，其免费 OSS 通道 2021 年已关闭，构建管线实质失效
- `_config.yml` 中 `url` 未配置（仍是 `http://yoursite.com`），无 canonical/sitemap/RSS 生效，搜索引擎与 AI 检索基本无法收录
- 内容 13 篇（2015–2018，iOS/JS 方向），与本人当前"AI/LLM 应用开发"身份脱节（代表作：Tomechat — LangChain RAG 应用，22★）
- GitHub 账号无 Profile README，个人主页 tab 无门面

## 2. 目标 / 非目标

**目标**

1. 以 Astro + AstroPaper 重建"个人主页 + 博客"一体站，风格极简耐看
2. GitHub Actions 部署替换 Travis，push 即上线
3. SEO 基建生效：site url、RSS、sitemap、OG 图
4. 迁移全部 13 篇旧文
5. 新增轻作品集：首页展示近期项目（Tomechat 等）
6. 配套 GitHub Profile README（极简克制版）与账号 bio

**非目标（明确不做，YAGNI）**

- 评论系统、多语言 i18n、自定义域名
- 奖杯/贪吃蛇等装饰堆砌
- 终端风 / Bento / 3D 重交互（Astro islands 保证未来可随时以组件形式加入，v1 不实现）
- 旧文 URL 逐条重定向

## 3. 方案选择记录

| 候选 | 结论 | 理由 |
|---|---|---|
| **Astro 7.x + AstroPaper（选定）** | ✅ | 2026 内容站默认选择（63k★，islands 默认 0 JS，MDX，Content Layer）；AstroPaper 4.6k★、SEO/无障碍友好、中文长文排版好；与本人 TS/React 技术栈匹配 |
| Hexo 原地升级（Hexo 7 + NexT 8） | 备选否决 | 1–2 小时可止血，但主题审美与生态退潮，上限为"2018 审美修复版" |
| Hugo + PaperMod | 否决 | 13 篇量级下构建速度无意义，Go 模板学习成本高，好看中文主题少 |
| VitePress / Valaxy / Quartz | 否决 | 文档站/花园场景为主，博客氛围弱 |

依据：2026 年多篇中英文选型实测（Astro 为内容站共识首选；"内容层都是 Markdown，选错的成本远比想象低"）。

## 4. 设计

### 4.1 技术栈与仓库结构

- Astro 7.x + AstroPaper v6（MIT）+ Tailwind CSS
- 仓库 `OceanOver/OceanOver.github.io` 重组为单分支 `main`：源码 + Actions 构建一体
- 旧 `source` 分支（Hexo 源码）与 `master`（旧构建产物）保留不动，git 历史完整可回溯
- 部署目标不变：GitHub Pages，`https://oceanover.github.io`

### 4.2 页面结构

| 路由 | 内容 |
|---|---|
| `/`（首页） | Hero：名字 + 一句话定位（"AI 应用开发者 · LangChain / RAG / 全栈"）→ 精选项目区：2–4 张极简卡片（标题 + 一句话描述 + GitHub 链接）→ 最新文章列表（4–6 篇） |
| `/posts` | 全部文章流，标签归组 |
| `/posts/[slug]` | 文章页（主题默认排版） |
| `/about` | 简介 + 技术栈 + 社交链接 |
| `/archives` | 归档（主题自带） |
| `/search` | Pagefind 全文搜索（主题自带） |

精选项目数据以单一配置文件维护（如 `src/config.ts` 或独立 data 文件），首版收录：Tomechat、DjangoTodo、ReactTodo（可视完成度调整）。

### 4.3 内容迁移

- `source/_posts/*.md` → `src/data/blog/`
- Frontmatter 映射：`date`/`title`/`tags` 保留；Hexo `categories` 并入 `tags`；移除 Hexo 特有字段
- 图片资源（如 `memery.png`）随文迁入对应资产目录
- 旧文包含两个同名资源目录（iOS9 与 Xcode Targets 两篇），迁移时合并其内图片
- 旧链接（`:year/:month/:day/:title/`）失效属预期行为，仅 git 历史可回溯，不做重定向

### 4.4 部署与 SEO

- 采用 Astro 官方 GitHub Pages workflow（`withastro/action`）：push 到 `main` → build → deploy Pages
- Astro `site` 配置为 `https://oceanover.github.io`；RSS、sitemap、OG 图由主题/集成自动生成
- Pages 设置改为 "GitHub Actions" 来源（替换旧 branch-based 部署）

### 4.5 配套：GitHub Profile README

- 新建 `OceanOver/OceanOver` 仓库 + README.md
- 内容（克制版）：一句定位 + skill-icons 技术栈图标行 + github-readme-stats 单张 stats 卡 + 置顶项目指引（Tomechat 链接）
- GitHub 账号 bio 补一句定位；置顶仓库调整（Tomechat 置顶）

## 5. 验收标准

1. 本地 `npm run build` 通过，无 frontmatter 报错
2. push 后 GitHub Actions 绿、Pages 更新为新版首页
3. 13 篇旧文在 `/posts` 全部可见、图片正常显示
4. RSS（`rss.xml`）与 sitemap（`sitemap-index.xml`）可访问
5. Lighthouse 移动端 Performance ≥ 90
6. 明暗主题切换、搜索、归档功能正常
7. Profile README 在 github.com/OceanOver 正常渲染

## 6. 风险与注意事项

- **分支重组**：本地当前在 `source` 分支；新版在 `main` 上初始化，避免覆盖旧历史
- **Node 版本**：Astro 7.x 需要 Node 20+；本地与 CI 均需确认
- **中文 slug**：旧文文件名为中文，AstroPaper slug 处理需验证（必要时文件名改拼音/英文，title 保持中文）
- **GitHub 图片代理缓存**：Profile README 中外部 SVG（stats 卡）更新有延迟，属正常现象
- **Pages 构建限额**：GitHub Pages 无构建时限压力（站点仅 13+ 文章）
