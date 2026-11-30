# OceanOver

个人主页 + 博客，基于 [Astro](https://astro.build) 与 [AstroPaper](https://github.com/satnaing/astro-paper) 主题构建，部署在 GitHub Pages。

## 写作

文章放在 `src/content/posts/`，为 Markdown 文件（`.md`）。常用 frontmatter 字段：

| 字段 | 说明 |
| --- | --- |
| `title` | 文章标题（必填） |
| `description` | 文章摘要（必填） |
| `pubDatetime` | 发布时间，ISO 格式如 `2026-11-30T09:00:00+08:00`（必填） |
| `tags` | 标签数组，如 `["iOS", "内存管理"]` |
| `draft` | 设为 `true` 则不发布 |

「关于」页面在 `src/content/pages/about.md`。

## 本地开发

```sh
npm install     # 安装依赖
npm run dev     # 启动开发服务器 http://localhost:4321
npm run build   # 构建到 dist/
```

## 部署

推送到 `main` 分支后，GitHub Actions（`.github/workflows/deploy.yml`）会自动构建并部署到 GitHub Pages。

> 首次部署前需设置一次：仓库 Settings → Pages → Source 选择 "GitHub Actions"。
