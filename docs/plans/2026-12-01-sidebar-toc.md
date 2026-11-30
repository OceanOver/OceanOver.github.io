# Sidebar TOC Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this task-by-task.

**Goal:** 给文章页加"桌面右缘 sticky + 滚动高亮、移动端折叠"的目录组件,替代 remark-toc 内联目录。

**Architecture:** 数据来自 `render(post).headings`(Astro content layer 自带),新组件 `TableOfContents.astro` 在 ≥xl 视口渲染 fixed 右缘导航(<xl 渲染折叠 details),IntersectionObserver 脚本做滚动高亮。设计文档:`docs/plans/2026-12-01-sidebar-toc-design.md`。

**Tech Stack:** Astro 5(content layer)· Tailwind v4(@tailwindcss/vite)· 原生 IntersectionObserver。仓库无测试框架,验证 = `astro build` + dist HTML 断言 + Playwright 截图。

---

### Task 1: TOC 组件

**Files:**
- Create: `src/components/TableOfContents.astro`

**Step 1: 确认主题 token 类名(写码前查证)**

Run: `grep -n "muted\|foreground\|accent" src/styles/global.css | head -10`
Expected: 确认 `text-muted-*` / `text-foreground` / `text-accent` 的真实类名,组件里照用。

**Step 2: 写组件**

完整代码(类名以 Step 1 查证为准):

```astro
---
type Heading = { depth: number; slug: string; text: string };

type Props = {
  headings: Heading[];
};

const { headings = [] } = Astro.props;
const tocItems = headings.filter(h => h.depth >= 2 && h.depth <= 3);
const hasToc = tocItems.length > 0;
---

{
  hasToc && (
    <nav
      aria-label="目录"
      data-pagefind-ignore
      class="fixed top-24 left-[calc(50%+25rem)] hidden w-56 max-h-[70vh] overflow-y-auto xl:block"
    >
      <p class="mb-2 text-sm font-semibold">目录</p>
      <ul class="space-y-1 text-sm">
        {tocItems.map(h => (
          <li>
            <a
              href={`#${h.slug}`}
              data-toc-link={h.slug}
              class:list={[
                "block truncate py-0.5 no-underline transition-colors hover:text-foreground",
                h.depth === 3 && "ps-4",
              ]}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

{
  hasToc && (
    <details class="mb-6 xl:hidden">
      <summary class="cursor-pointer font-semibold">目录</summary>
      <ul class="mt-2 space-y-1 text-sm">
        {tocItems.map(h => (
          <li>
            <a href={`#${h.slug}`} class="no-underline hover:underline">
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

<script>
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("[data-toc-link]")
  );
  if (links.length > 0) {
    const setActive = (slug: string) => {
      for (const link of links) {
        const active = link.dataset.tocLink === slug;
        link.classList.toggle("text-accent", active);
        link.classList.toggle("font-semibold", active);
      }
    };
    const headingEls = links
      .map(link => document.getElementById(link.dataset.tocLink ?? ""))
      .filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-80px 0px -70% 0px" }
    );
    headingEls.forEach(el => observer.observe(el));
  }
</script>
```

**Step 3: Commit**

```bash
git add src/components/TableOfContents.astro
git commit -m "feat: TableOfContents 组件(桌面右缘 sticky + 移动折叠 + scroll-spy)"
```

### Task 2: 接线文章页

**Files:**
- Modify: `src/pages/posts/[...slug]/index.astro:74`(取 headings)、meta 行后(挂组件)

**Step 1:** `const { Content } = await render(post);` → `const { Content, headings } = await render(post);`

**Step 2:** 在日期 meta 行的 `</div>` 之后、`<article` 之前插入:

```astro
<TableOfContents headings={headings} />
```

并在 frontmatter import 区加 `import TableOfContents from "@/components/TableOfContents.astro";`

**Step 3: 构建验证**

Run: `npx astro build 2>&1 | grep -ci error`
Expected: `0`

**Step 4: Commit**

```bash
git add src/pages/posts/\[...slug\]/index.astro
git commit -m "feat: 文章页挂载侧边目录组件"
```

### Task 3: 移除 remark-toc,删除文章内联目录

**Files:**
- Modify: `astro.config.ts`(删 import remarkToc + 插件行)
- Modify: `src/content/posts/tomecal-tech-stack.md`(删 `## 目录` 行及其后空行)

**Step 1: 改两处文件**(组件接管目录,避免桌面双目录)

**Step 2: 构建验证**

Run: `npx astro build 2>&1 | grep -ci error; grep -c "data-toc-link" dist/posts/tomecal-tech-stack/index.html; grep -c "<h2 id=" dist/posts/tomecal-tech-stack/index.html`
Expected: `0`;`18`(桌面 9 + 移动 9);`8`

**Step 3: Commit**(仅代码文件;文章 md 与图片属用户未提交的文章工作,一并纳入本次 commit 使状态自洽)

### Task 4: 平滑滚动与锚点偏移

**Files:**
- Modify: `src/styles/global.css`

**Step 1:** 检查已有 `scroll-behavior`;若无则加:

```css
html {
  scroll-behavior: smooth;
}
article :is(h2, h3, h4) {
  scroll-margin-top: 4rem;
}
```

**Step 2: 构建验证** 同 Task 3。

**Step 3: Commit**

```bash
git add src/styles/global.css astro.config.ts src/content/posts/tomecal-tech-stack.md
git commit -m "feat: 平滑滚动锚点偏移;目录职责移交侧边组件"
```

### Task 5: 视觉验证

**Step 1:** `npx astro preview --port 4321` 后台起服务

**Step 2:** Playwright:
- 1600×900 打开文章页 → 截图(右缘目录可见)
- 滚动到"四、AI Agent 层" → 截图(高亮跟随)
- 375×812 移动宽度 → 截图(顶部折叠目录)

**Step 3:** 清理:杀 preview 进程、删临时截图;向用户展示结果。

---

**已知取舍:** scroll-spy 用 IntersectionObserver(rootMargin -80px/-70%)近似,文末极短小节可能不触发高亮;移动端折叠目录默认收起。回滚:删组件与接线两处即可。
