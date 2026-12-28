import type { UserConfig } from "vitepress";

// GitHub Pages serves the site from a subpath, which the docs workflow sets here
const base = process.env.DOCS_BASE ?? "/";

export default {
  title: "OpenAPI TypeScript",
  base,
  cleanUrls: true,
  srcExclude: ["**/CONTRIBUTING.md", "**/README.md"],
  head: [["link", { rel: "shortcut icon", href: `${base}favicon.svg`, type: "image/svg" }]],
  themeConfig: {
    siteTitle: false,
    logo: "/assets/openapi-ts.svg",
    outline: "deep",
    search: {
      provider: "local",
      options: {
        locales: {
          ja: {
            translations: {
              button: { buttonText: "検索", buttonAriaLabel: "検索" },
              modal: {
                resetButtonTitle: "クエリをクリア",
                backButtonTitle: "閉じる",
                noResultsText: "関連する結果が見つかりません",
                footer: { selectText: "選択", navigateText: "移動", closeText: "閉じる" },
              },
            },
          },
          zh: {
            translations: {
              button: { buttonText: "搜索文档", buttonAriaLabel: "搜索文档" },
              modal: {
                resetButtonTitle: "清除查询条件",
                backButtonTitle: "关闭",
                noResultsText: "无法找到相关结果",
                footer: { selectText: "选择", navigateText: "导航", closeText: "关闭" },
              },
            },
          },
        },
      },
    },
    socialLinks: [{ icon: "github", link: "https://github.com/logflix/openapi-typescript" }],
  },
} satisfies UserConfig;
