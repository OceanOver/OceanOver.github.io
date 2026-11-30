# 侧边栏目录(Sidebar TOC)设计

日期:2026-12-01
状态:已确认(用户选定方案 A)

## 背景

博客主题(astro-paper fork)的目录是正文内平铺式(remark-toc 生成),长文阅读时缺乏全局位置感。用户要求"侧边栏目录,滚动跟随体验更好"。

文章布局为 `max-w-3xl`(768px)居中,≥1280px 视口右侧留白充足,可放置悬浮目录而不动排版。

## 方案(已选定 A)

新建 `src/components/TableOfContents.astro`,单一数据源 `render(post).headings`(Astro content layer 自带,含 depth/slug/text):

- **桌面 ≥xl(1280px)**:`fixed` 悬浮于文章右缘 `left-[calc(50%+25rem)] top-24`,宽 w-56,`max-h-[70vh] overflow-y-auto`;标题层级 h2 一级、h3 缩进一级;当前章节用 `text-accent` 高亮(IntersectionObserver scroll-spy)。
- **移动/中屏(<xl)**:同一组件降级为文章顶部的 `<details>` 折叠目录(默认收起),与桌面块互斥显示(`xl:hidden` / `hidden xl:block`)。
- **无 JS 降级**:目录静态可点(锚点跳转),高亮仅为增强。
- **数据过滤**:depth ≤ 3;headings 为空不渲染。
- **Pagefind**:aside 加 `data-pagefind-ignore`,避免目录文字进搜索索引。

### 接线改动

| 文件 | 改动 |
|---|---|
| `src/components/TableOfContents.astro` | 新增组件(含 scroll-spy `<script>`) |
| `src/pages/posts/[...slug]/index.astro` | `render(post)` 取 `headings`;meta 行之后、article 之前挂组件 |
| `astro.config.ts` | 移除 remark-toc(目录职责移交组件,避免双目录) |
| `tomecal-tech-stack.md` | 删除 `## 目录` 行 |
| `src/styles/global.css` | `html{scroll-behavior:smooth}`(若无)+ 标题 `scroll-margin-top` |

### 决策记录

- 目录放**右缘**而非左缘:阅读动线顺手,与 Fuwari 等主流主题一致。
- 高亮色用主题现有 `accent`,不引入新颜色。
- 不加 feature flag(YAGNI),组件随 headings 自动出现/消失。
- 已知限制:scroll-spy 用 IntersectionObserver rootMargin 近似,页面末尾极短的小节可能不触发高亮;可接受。

### 回滚

删除组件与 post 页两行接线即恢复现状,无数据迁移。

## 验证

`astro build` 通过;dist HTML 中目录链接与标题 id 一一对应;preview + Playwright 截图:桌面宽屏(高亮可见)、移动宽度(折叠块)。
