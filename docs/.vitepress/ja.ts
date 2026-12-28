import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "ja",
  description: "OpenAPI 3.0および3.1のスキーマをTypeScriptで使用する方法。",
  themeConfig: {
    nav: [
      {
        text: "バージョン",
        items: [
          { text: "現行版", link: "/ja/introduction" },
          { text: "6.x", link: "/6.x/introduction" },
        ],
      },
    ],
    sidebar: {
      "/ja/": [
        {
          text: "openapi-typescript",
          items: [
            { text: "イントロダクション", link: "/ja/introduction" },
            { text: "CLI", link: "/ja/cli" },
            { text: "Node.js API", link: "/ja/node" },
            { text: "使用例", link: "/ja/examples" },
            { text: "openapi-typescript からの移行", link: "/ja/migration-guide" },
            { text: "高度な機能", link: "/ja/advanced" },
          ],
        },
        {
          text: "openapi-fetch",
          items: [
            { text: "始める", link: "/ja/openapi-fetch/" },
            {
              text: "ミドルウェア & 認証",
              link: "/ja/openapi-fetch/middleware-auth",
            },
            { text: "テスト", link: "/ja/openapi-fetch/testing" },
            { text: "API", link: "/ja/openapi-fetch/api" },
          ],
        },
      ],
    },

    docFooter: {
      prev: "前のページ",
      next: "次のページ",
    },
    outline: {
      label: "目次",
    },
    sidebarMenuLabel: "メニュー",
    returnToTopLabel: "最上部に戻る",
    footer: {
      message:
        '<a href="https://github.com/logflix/openapi-typescript/blob/main/LICENSE">MITライセンス</a> に基づいて配布されています。',
    },
  },
});
