# OceanOver 博客 · 项目记忆

## Git 提交约束(重要)

- **任何改动默认不自动提交**:写文件、改配置、画图完成后只做构建验证,把改动清单给用户过目,**用户明确确认后才执行 `git commit`**。
- 例外:用户当次消息里明确说"提交/commit"时才可以提交。

## 博客写作约定

- 文章放 `src/content/posts/`,frontmatter 遵循 astro-paper schema(title/description/pubDatetime/tags/draft)。
- `pubDatetime` 必须是**已经过去的时间**:生产构建会把未到点的文章当"定时发布"过滤(见 `src/utils/postFilter.ts`),只有 OG 图会生成、页面不生成。
- 文章图片放 `public/assets/posts/<slug>/`,正文用 `<img src="/assets/posts/<slug>/xxx.png" width height align=center />`。
- 图示用 drawio 绘制,源文件存 `docs/` 或 `.doc/assets/`,导出 png 进 `public/assets/posts/<slug>/`。
- 中文写作,口吻:开发者第一人称复盘,克制、不营销腔。
