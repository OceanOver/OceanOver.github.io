# OceanOver 个人主页重建 — 实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 以 Astro + AstroPaper 重建 oceanover.github.io（作品集+博客，极简风），GitHub Actions 部署，迁移 13 篇旧文，配套 Profile README。

**Architecture:** 在独立 worktree 中基于新 `main` 分支全新构建 Astro 站点；旧 Hexo 源码保留在 `source`/`master` 分支不动；文章经脚本迁移（frontmatter 映射 + slug 重命名）；部署走 Astro 官方 GitHub Pages Action。

**Tech Stack:** Astro 7.x、AstroPaper v6、Tailwind CSS、GitHub Actions、GitHub Pages。

**设计文档:** `docs/plans/2026-11-30-homepage-rebuild-design.md`（已确认）

---

### Task 1: 备份与 worktree 准备

**Files:**
- Create: worktree 目录 `../OceanOver-main/`（基于新分支 `main`）

**Step 1: 确认工作区干净并备份 source 分支**

```bash
cd /Users/YT/MySpace/agent/OceanOver.github.io
git status   # 预期：nothing to commit（设计文档已提交）
git push origin source master
```
Expected: 两个分支推送到远端成功（或已是最新）。

**Step 2: 创建 main 分支与 worktree**

```bash
git worktree add ../OceanOver-main -b main
cd ../OceanOver-main
ls   # 预期：与当前仓库相同内容（main 继承 source 历史，后续 Task 9 会清理 Hexo 文件）
```

**Step 3: 在 worktree 内验证 git 状态**

```bash
cd /Users/YT/MySpace/agent/OceanOver-main
git branch --show-current   # 预期：main
```

### Task 2: 环境检查（Node ≥ 20）

**Step 1: 检查 Node 版本**

```bash
node -v && npm -v
```
Expected: Node ≥ 20.x（Astro 7 要求）。若 < 20：先 `brew upgrade node`（或 nvm 安装 22 LTS）后重跑。

### Task 3: AstroPaper 脚手架迁入

**Files:**
- Create: `package.json`, `astro.config.ts`, `src/`, `public/`, `tsconfig.json` 等全站骨架

**Step 1: 临时目录生成 AstroPaper 项目**

```bash
cd /private/var/folders/sd/cywm7dr93v7_cr61br6spklc0000gp/T/opencode
rm -rf astro-paper-tmp && mkdir astro-paper-tmp
cd astro-paper-tmp
npm create astro@latest . -- --template satnaing/astro-paper --install --no-git --yes
```
Expected: 项目生成完成，`npm install` 成功。

**Step 2: 拷入仓库 worktree（排除 .git / node_modules）**

```bash
cd /Users/YT/MySpace/agent/OceanOver-main
rsync -a --exclude node_modules --exclude .git /private/var/folders/sd/cywm7dr93v7_cr61br6spklc0000gp/T/opencode/astro-paper-tmp/ ./
```
注意：不覆盖已有 `docs/` 与 `.git`。

**Step 3: 安装依赖并启动开发服务器验证**

```bash
npm install
npm run dev
```
Expected: `http://localhost:4321` 打开显示 AstroPaper 默认首页。Ctrl+C 退出。

**Step 4: Commit**

```bash
git add -A && git commit -m "feat: scaffold Astro site with AstroPaper template"
```

### Task 4: 站点配置

**Files:**
- Modify: `src/config.ts`（以 scaffold 实际路径为准；v6 位于 `src/config.ts`）
- Modify: `package.json`（name 改为 `oceanover-homepage`）

**Step 1: 编辑 SITE 配置**

将 `src/config.ts` 中 siteConfig 改为：

```ts
const SITE = {
  author: "OceanOver",
  desc: "AI 应用开发者 · LangChain / RAG / 全栈 —— 记录学习与项目",
  title: "OceanOver",
  ogImage: "og.png",
  site: "https://oceanover.github.io",
  postPerPage: 5,
  // scaffold 中的其余字段保持默认
}
```

**Step 2: 验证**

```bash
npm run dev   # 打开 http://localhost:4321，标题/作者已更新，无报错
```

**Step 3: Commit**

```bash
git add -A && git commit -m "config: set site metadata for oceanover.github.io"
```

### Task 5: 迁移 13 篇旧文

**Files:**
- Create: `scripts/migrate-posts.mjs`（一次性迁移脚本）
- Create: `src/data/blog/*.md`（13 篇）

**Step 1: 写迁移脚本**

`scripts/migrate-posts.mjs`：

```js
import fs from "node:fs"
import path from "node:path"

const SRC = "/Users/YT/MySpace/agent/OceanOver.github.io/source/_posts"
const DST = path.resolve("src/data/blog")

// 中文文件名 → 英文 slug（title 保留中文）
const SLUG_MAP = {
  "NSString内存相关特性strong、copy": "nsstring-strong-copy",
  "如何使用Xcode的Targets来管理开发和生产构建": "xcode-targets-dev-prod-builds",
  "block的一些基础": "block-basics",
  "react学习之组件生命周期": "react-component-lifecycle",
  "ES6函数拓展-箭头函数": "es6-arrow-functions",
  "Async-Await-优雅的异步代码": "async-await-elegant-async",
  "iOS9和Xcode7中-Stack-Views-介绍": "ios9-xcode7-stack-views",
  "JavaScript-学习之正则篇": "javascript-regex",
  "Promise学习之bluebird-基础篇": "promise-bluebird-basics",
  "iOS开发ARC内存管理": "ios-arc-memory-management",
  "iOS中category添加属性": "ios-category-associated-objects",
  "从iOS的内存说起": "ios-memory-notes",
  "动画基础之CALayer": "calayer-animation-basics",
}

fs.mkdirSync(DST, { recursive: true })

for (const file of fs.readdirSync(SRC)) {
  if (!file.endsWith(".md")) continue
  const raw = fs.readFileSync(path.join(SRC, file), "utf8")
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?/)
  if (!m) { console.error("NO FRONTMATTER:", file); continue }

  // 解析 Hexo frontmatter（仅 date/title/tags/categories/copyright 等简单行）
  const lines = m[1].split("\n")
  let title = "", date = "", tags = []
  let inTags = false
  for (const line of lines) {
    if (/^title:/.test(line)) { title = line.slice(6).trim().replace(/^['"]|['"]$/g, ""); inTags = false }
    else if (/^date:/.test(line)) { date = line.slice(5).trim(); inTags = false }
    else if (/^tags:|categories:/.test(line)) { inTags = true; tags = [] }
    else if (inTags && /^\s*-\s*/.test(line)) tags.push(line.replace(/^\s*-\s*/, "").trim())
    else if (/^\S/.test(line)) inTags = false // 其他 Hexo 字段丢弃
  }

  const oldName = file.replace(/\.md$/, "")
  const slug = SLUG_MAP[oldName]
  if (!slug) { console.error("NO SLUG MAP:", file); continue }

  let body = raw.slice(m[0].length)
  // 旧文中同名目录图片引用：![](文件名/xx.png) → /assets/posts/<slug>/xx.png
  body = body.replace(/!\[([^\]]*)\]\((?!http)([^)/]+)\/([^)]+)\)/g,
    (_, alt, dir, img) => `![${alt}](/assets/posts/${slug}/${img})`)
  body = body.replace(/!\[([^\]]*)\]\((?!http)([^)/]+\.(?:png|jpe?g|gif|webp))\)/g,
    (_, alt, img) => `![${alt}](/assets/posts/${slug}/${img})`)

  const fm = ["---", `title: "${title}"`, `slug: "${slug}"`,
    `date: ${new Date(date).toISOString().slice(0, 10)}`,
    tags.length ? `tags: [ ${tags.map(t => `"${t}"`).join(", ")} ]` : `tags: []`,
    "draft: false", "---", ""].join("\n")

  fs.writeFileSync(path.join(DST, `${slug}.md`), fm + body)
  console.log("OK:", file, "->", slug + ".md")
}
```

**Step 2: 运行脚本**

```bash
node scripts/migrate-posts.mjs
```
Expected: 输出 13 行 `OK: ...`，无 `NO SLUG MAP` / `NO FRONTMATTER` 错误；`src/data/blog/` 下 13 个 `.md`。

**Step 3: 本地验证文章渲染**

```bash
npm run dev   # 打开 http://localhost:4321/posts/，13 篇全部可见、标题正确、中文 slug 已变英文
```

**Step 4: Commit**

```bash
git add -A && git commit -m "feat: migrate 13 legacy posts from Hexo with slug remapping"
```

### Task 6: 迁移图片资源

**Files:**
- Create: `public/assets/posts/<slug>/*.png`（两篇文章的资源目录 + `_posts/memery.png`）

**Step 1: 拷贝图片**

```bash
cd /Users/YT/MySpace/agent/OceanOver.github.io/source/_posts
DST=/Users/YT/MySpace/agent/OceanOver-main/public/assets/posts
mkdir -p "$DST/xcode-targets-dev-prod-builds" "$DST/ios9-xcode7-stack-views" "$DST/async-await-elegant-async"
cp "如何使用Xcode的Targets来管理开发和生产构建"/* "$DST/xcode-targets-dev-prod-builds/"
cp "iOS9和Xcode7中-Stack-Views-介绍"/* "$DST/ios9-xcode7-stack-views/"
cp memery.png "$DST/async-await-elegant-async/"   # 若文章正文引用了该图
```
注意：先 `grep -rl "memery" src/data/blog/` 确认引用位置，按实际引用归属目录。

**Step 2: 验证图片可访问**

```bash
npm run dev   # 打开含图片的文章，图片正常显示、无 404（浏览器 Network 面板确认）
```

**Step 3: Commit**

```bash
cd /Users/YT/MySpace/agent/OceanOver-main
git add -A && git commit -m "feat: migrate legacy post images"
```

### Task 7: 首页精选项目区（作品集）

**Files:**
- Modify: `src/config.ts`（追加 projects 数据）
- Create: `src/components/Projects.astro`
- Modify: `src/pages/index.astro`（引入 `<Projects />`，置于 Hero 之后、RecentPosts 之前）

**Step 1: config.ts 追加数据**

```ts
const PROJECTS = [
  {
    title: "Tomechat",
    desc: "基于 LangChain 的 RAG 知识库问答应用 — FAISS 向量检索、FastAPI 后端、Next.js WebUI",
    url: "https://github.com/OceanOver/Tomechat",
  },
  {
    title: "DjangoTodo",
    desc: "Django REST Framework Todo demo（Docker Compose 部署）",
    url: "https://github.com/OceanOver/DjangoTodo",
  },
  {
    title: "ReactTodo",
    desc: "React + TypeScript + UmiJS Todo demo",
    url: "https://github.com/OceanOver/ReactTodo",
  },
]
export const PROJECTS_LIST = PROJECTS
```

**Step 2: 新建 Projects.astro**

```astro
---
import { PROJECTS_LIST } from "@/config"
---
<div class="my-8">
  <h2 class="text-2xl font-semibold mb-4">精选项目</h2>
  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {PROJECTS_LIST.map((p) => (
      <a href={p.url} target="_blank" rel="noopener noreferrer"
        class="rounded-lg border p-4 transition hover:border-black/40 dark:hover:border-white/40">
        <h3 class="font-semibold">{p.title}</h3>
        <p class="mt-1 text-sm text-black/60 dark:text-white/60">{p.desc}</p>
      </a>
    ))}
  </div>
</div>
```
（若 alias `@/config` 不可用则用相对路径 `../config`。）

**Step 3: index.astro 引入组件**，位置：`<Hero />` 之后、`<RecentPosts />` 之前。

**Step 4: 验证**

```bash
npm run dev   # 首页 Hero 下方出现 3 张项目卡，链接正确，明暗主题下样式正常
```

**Step 5: Commit**

```bash
git add -A && git commit -m "feat: add featured projects section to homepage"
```

### Task 8: About 页

**Files:**
- Modify: `src/pages/about.md`

**Step 1: 重写内容**：一段中文简介（背景 iOS → 前端/全栈 → AI 应用开发）、技术栈列表（Swift/ObjC、React/TS、Python/FastAPI、LangChain、Docker）、社交链接（GitHub）。保持简洁。

**Step 2: 验证** `npm run dev` → `/about/` 正常渲染。

**Step 3: Commit**

```bash
git add -A && git commit -m "docs: rewrite about page"
```

### Task 9: 清理 Hexo 残留

**Files:**
- Delete: `_config.yml`, `package.json`(旧)/`package-lock.json`(旧), `scaffolds/`, `themes/`, `source/`, `.travis.yml`, `db.json`(如有)
- 保留: `.git/`, `docs/`, `.gitignore`（合并 AstroPaper 版内容）

**Step 1: 删除**

```bash
cd /Users/YT/MySpace/agent/OceanOver-main
rm -rf _config.yml scaffolds themes source .travis.yml db.json
git rm --cached package-lock.json 2>/dev/null; rm -f package-lock.json.bak
```
注意：Astro 的 `package.json`/`.gitignore` 已由 Task 3 rsync 覆盖，勿误删。

**Step 2: 验证构建不受影响**

```bash
npm run build
```
Expected: `dist/` 生成成功，无报错。

**Step 3: Commit**

```bash
git add -A && git commit -m "chore: remove legacy Hexo scaffolding"
```

### Task 10: GitHub Actions 部署 workflow

**Files:**
- Create: `.github/workflows/deploy.yml`

**Step 1: 写 workflow（Astro 官方方案）**

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Install, build, and upload site
        uses: withastro/action@v3

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

**Step 2: 本地构建复核**

```bash
npm run build   # 预期成功
```

**Step 3: Commit**

```bash
git add -A && git commit -m "ci: deploy to GitHub Pages via Astro official action"
```

### Task 11: 推送上线与 Pages 切换

**Step 1: 推送 main**

```bash
git push -u origin main
```

**Step 2: 切换 Pages 构建来源为 Actions**

```bash
gh api repos/OceanOver/OceanOver.github.io/pages -X PUT -f build_type=workflow
```
（若无 `gh` 或权限不足：仓库 Settings → Pages → Source 选 "GitHub Actions"。）

**Step 3: 验证**

```bash
gh run watch   # 或浏览器打开仓库 Actions tab
```
Expected: workflow 绿；`https://oceanover.github.io/` 呈现新版首页；`/rss.xml`、`/sitemap-index.xml` 可访问。

### Task 12: 线上验收

**Step 1: 功能核查清单**（逐项确认）
- 首页：Hero 文案 + 3 张项目卡 + 最新文章列表
- `/posts/`：13 篇全部可见；点进一篇含图文章，图片正常
- 明暗切换、搜索（`/search/`）、归档正常
- `/about/` 正常

**Step 2: Lighthouse 移动端**

```bash
npx lighthouse https://oceanover.github.io/ --preset=perf --form-factor=mobile --view
```
Expected: Performance ≥ 90。

### Task 13: GitHub Profile README 与门面

**Files:**
- Create: 新仓库 `OceanOver/OceanOver` 的 `README.md`

**Step 1: 本地建目录写 README**

```bash
mkdir -p /private/var/folders/sd/cywm7dr93v7_cr61br6spklc0000gp/T/opencode/profile-readme && cd $_
git init
```

`README.md`：

```markdown
### 你好，我是 OceanOver 👋

AI 应用开发者 · LangChain / RAG / 全栈（此前 iOS / React 背景）

- 🔭 当前在做：**[Tomechat](https://github.com/OceanOver/Tomechat)** — LangChain RAG 知识库问答应用（FAISS + FastAPI + Next.js）
- 🌱 近期关注：LLM 应用工程、向量检索、Agent
- 📝 博客：[oceanover.github.io](https://oceanover.github.io)

![Skills](https://skillicons.dev/icons?i=ts,react,python,fastapi,nodejs,docker,git,github&perline=8)

![GitHub stats](https://github-readme-stats.vercel.app/api?username=OceanOver&show_icons=true&hide_border=true&theme=transparent)
```

**Step 2: 创建远端仓库并推送**

```bash
gh repo create OceanOver/OceanOver --public --description "GitHub profile" --source . --push
```

**Step 3: 更新 bio 与置顶仓库**

```bash
gh api -X PATCH /user -f bio="AI 应用开发者 · LangChain/RAG · 全栈 | Blog: oceanover.github.io"
gh api graphql -f query='mutation { updatePinnedItems(input:{login:"OceanOver", pinnedItems:[{repository:"Tomechat"},{repository:"OceanOver.github.io"}]}) { type } }'
```
（GraphQL 置顶接口如报错，改为网页操作：profile 页 → Customize your pins。）

**Step 4: 验证**

浏览器打开 `https://github.com/OceanOver`：README 渲染、bio、置顶仓库三项齐全。

---

## 验收标准（对应设计文档 §5）

1. `npm run build` 通过 ✓（Task 9–10）
2. push 后 Actions 绿、Pages 为新版 ✓（Task 11）
3. 13 篇旧文可见、图片正常 ✓（Task 5–6、12）
4. RSS/sitemap 可访问 ✓（Task 11）
5. Lighthouse 移动端 ≥ 90 ✓（Task 12）
6. 明暗/搜索/归档正常 ✓（Task 12）
7. Profile README 渲染 ✓（Task 13）
