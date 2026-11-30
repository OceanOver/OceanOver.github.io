/**
 * Migrate legacy Hexo posts (read-only source repo) into AstroPaper content.
 *
 * Source frontmatter quirks (verified against the 13 source files):
 *  - no opening "---" delimiter: files start directly with `title:` and the
 *    frontmatter block is terminated by the first line that is exactly "---"
 *  - `date: YYYY-MM-DD HH:mm:ss` in China local time (UTC+8)
 *  - tags are YAML list style (`tags:` followed by `- item` lines, some with
 *    trailing spaces); one file has a leading `layout: photo` key
 *
 * Output frontmatter matches AstroPaper v6.1.0's posts schema
 * (src/content.config.ts): title, description (required), pubDatetime
 * (z.date() — YAML timestamp), tags, draft. `slug` is honored by the glob
 * loader for the URL even though zod strips it from typed data.
 */
import fs from "node:fs"
import path from "node:path"

const SRC = "/Users/YT/MySpace/agent/OceanOver.github.io/source/_posts"
const DST = path.resolve("src/content/posts")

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

const IMG_EXT = /\.(png|jpe?g|gif|webp|svg)$/i
const q = value => JSON.stringify(value) // double-quoted YAML-safe scalar

fs.mkdirSync(DST, { recursive: true })

function splitFrontmatter(raw) {
  const lines = raw.split("\n")
  const start = lines[0].trim() === "---" ? 1 : 0 // tolerate standard delimiter
  for (let i = start; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      return { fmLines: lines.slice(start, i), body: lines.slice(i + 1).join("\n") }
    }
  }
  return null
}

function parseFrontmatter(fmLines) {
  const meta = { title: "", date: "", tags: [] }
  let inTags = false
  for (const line of fmLines) {
    if (/^title:/.test(line)) {
      meta.title = line.slice(6).trim().replace(/^['"]|['"]$/g, "")
      inTags = false
    } else if (/^date:/.test(line)) {
      meta.date = line.slice(5).trim()
      inTags = false
    } else if (/^tags:/.test(line)) {
      inTags = true // list-style tags in every source file
    } else if (inTags && /^-\s*/.test(line)) {
      const tag = line.replace(/^-\s*/, "").trim()
      if (tag && !meta.tags.includes(tag)) meta.tags.push(tag)
    } else if (/^\S/.test(line)) {
      inTags = false // e.g. `layout: photo`
    }
  }
  return meta
}

// Hexo dates are China local time; keep the instant unambiguous via +08:00
function toPubDatetime(dateStr) {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
  if (!m) throw new Error(`unparseable date: "${dateStr}"`)
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`
}

// Map relative/root-relative image references (markdown + HTML <img>) to
// /assets/posts/<slug>/…; leave absolute http(s) URLs untouched.
function rewriteImages(body, slug) {
  const base = `/assets/posts/${slug}/`
  const mapSrc = src => {
    if (/^(https?:)?\/\//i.test(src) || src.startsWith("#") || src.startsWith("data:")) return src
    let file = src.replace(/^\.\//, "").replace(/^\/+/, "")
    if (!IMG_EXT.test(file)) return src
    return base + file
  }
  body = body.replace(/(<img\s[^>]*?src=)(["'])([^"']+)\2/gi,
    (m, lead, quote, src) => `${lead}${quote}${mapSrc(src)}${quote}`)
  body = body.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g,
    (_m, alt, src) => `![${alt}](${mapSrc(src)})`)
  return body
}

// Schema requires `description`; derive a plain-text excerpt from the body
// (skip headings/tables, strip markdown, join paragraphs up to ~80 chars).
function deriveDescription(body, title) {
  const blocks = body
    .replace(/```[\s\S]*?```/g, "\n\n")
    .replace(/<!--[\s\S]*?-->/g, "\n\n")
    .split(/\n\s*\n/)
    .filter(block => {
      const t = block.trim()
      return t && !/^(#{1,6}\s|\||-{3,})/.test(t)
    })
    .map(block =>
      block
        .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/<[^>]+>/g, " ")
        .replace(/[#>*`_~]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean)
  let text = ""
  for (const block of blocks) {
    text = text ? `${text} ${block}` : block
    if (text.length >= 80) break
  }
  text = (text || title).trim()
  if (text.length > 110) text = text.slice(0, 110).replace(/\s+\S*$/, "") + "…"
  return text
}

let ok = 0, failed = 0
for (const file of fs.readdirSync(SRC)) {
  if (!file.endsWith(".md")) continue
  const raw = fs.readFileSync(path.join(SRC, file), "utf8")
  const split = splitFrontmatter(raw)
  if (!split) { console.error("NO FRONTMATTER:", file); failed++; continue }

  const meta = parseFrontmatter(split.fmLines)
  if (!meta.title) { console.error("NO TITLE:", file); failed++; continue }

  const oldName = file.replace(/\.md$/, "")
  const slug = SLUG_MAP[oldName]
  if (!slug) { console.error("NO SLUG MAP:", file); failed++; continue }

  let body = rewriteImages(split.body, slug)
  const description = deriveDescription(split.body, meta.title)
  const pubDatetime = toPubDatetime(meta.date)

  const fm = [
    "---",
    `title: ${q(meta.title)}`,
    `description: ${q(description)}`,
    `pubDatetime: ${pubDatetime}`,
    `slug: ${q(slug)}`,
    `tags: [ ${meta.tags.map(q).join(", ")} ]`,
    "draft: false",
    "---",
    "",
  ].join("\n")

  fs.writeFileSync(path.join(DST, `${slug}.md`), fm + body)
  console.log("OK:", file, "->", slug + ".md")
  ok++
}

console.log(`\nDone: ${ok} migrated, ${failed} failed`)
if (failed > 0) process.exitCode = 1
