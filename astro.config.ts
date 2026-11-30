import {
  defineConfig,
  envField,
  fontProviders,
  svgoOptimizer,
} from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { unified } from "@astrojs/markdown-remark";
import remarkToc from "remark-toc";
import remarkCollapse from "remark-collapse";
import rehypeCallouts from "rehype-callouts";
import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import { transformerFileName } from "./src/utils/transformers/fileName";
import config from "./astro-paper.config";

export default defineConfig({
  site: config.site.url,
  integrations: [
    mdx(),
    sitemap({
      filter: page =>
        config.features?.showArchives !== false || !page.endsWith("/archives/"),
    }),
  ],
  i18n: {
    locales: ["zh-CN"],
    defaultLocale: "zh-CN",
    routing: {
      prefixDefaultLocale: false,
    },
  },
  markdown: {
    processor: unified({
      remarkPlugins: [
        remarkToc,
        [remarkCollapse, { test: "Table of contents" }],
      ],
      rehypePlugins: [rehypeCallouts],
    }),
    shikiConfig: {
      themes: { light: "min-light", dark: "night-owl" },
      defaultColor: false,
      wrap: false,
      transformers: [
        transformerFileName({ style: "v2", hideDot: false }),
        transformerNotationHighlight(),
        transformerNotationWordHighlight(),
        transformerNotationDiff({ matchAlgorithm: "v3" }),
      ],
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  fonts: [
    {
      name: "Geist Mono",
      cssVariable: "--font-geist-mono",
      provider: fontProviders.local(),
      fallbacks: ["monospace"],
      options: {
        variants: [
          { weight: 300, style: "normal", src: ["./src/assets/fonts/geist-mono/GeistMono-Light.ttf"] },
          { weight: 400, style: "normal", src: ["./src/assets/fonts/geist-mono/GeistMono-Regular.ttf"] },
          { weight: 500, style: "normal", src: ["./src/assets/fonts/geist-mono/GeistMono-Medium.ttf"] },
          { weight: 600, style: "normal", src: ["./src/assets/fonts/geist-mono/GeistMono-SemiBold.ttf"] },
          { weight: 700, style: "normal", src: ["./src/assets/fonts/geist-mono/GeistMono-Bold.ttf"] },
          { weight: 300, style: "italic", src: ["./src/assets/fonts/geist-mono/GeistMono-LightItalic.ttf"] },
          { weight: 400, style: "italic", src: ["./src/assets/fonts/geist-mono/GeistMono-Italic.ttf"] },
          { weight: 500, style: "italic", src: ["./src/assets/fonts/geist-mono/GeistMono-MediumItalic.ttf"] },
          { weight: 600, style: "italic", src: ["./src/assets/fonts/geist-mono/GeistMono-SemiBoldItalic.ttf"] },
          { weight: 700, style: "italic", src: ["./src/assets/fonts/geist-mono/GeistMono-BoldItalic.ttf"] },
        ],
      },
    },
  ],
  env: {
    schema: {
      PUBLIC_GOOGLE_SITE_VERIFICATION: envField.string({
        access: "public",
        context: "client",
        optional: true,
      }),
    },
  },
  experimental: {
    svgOptimizer: svgoOptimizer(),
  },
});
