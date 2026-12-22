import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "zh-Hans",
  description: "在 TypeScript 中使用 OpenAPI 3.0 和 3.1 的模式。",
  themeConfig: {
    nav: [
      {
        text: "版本",
        items: [
          { text: "当前版本", link: "/zh/introduction" },
          { text: "6.x", link: "/6.x/introduction" },
        ],
      },
    ],
    sidebar: {
      "/zh/": [
        {
          text: "openapi-typescript",
          items: [
            { text: "介绍", link: "/zh/introduction" },
            { text: "命令行（CLI）", link: "/zh/cli" },
            { text: "Node.js API", link: "/zh/node" },
            { text: "示例", link: "/zh/examples" },
            { text: "高级功能", link: "/zh/advanced" },
          ],
        },
        {
          text: "openapi-fetch",
          items: [
            { text: "快速上手", link: "/zh/openapi-fetch/" },
            {
              text: "中间件 & 身份认证",
              link: "/zh/openapi-fetch/middleware-auth",
            },
            { text: "测试", link: "/zh/openapi-fetch/testing" },
            { text: "API", link: "/zh/openapi-fetch/api" },
          ],
        },
      ],
    },

    docFooter: {
      prev: "上一页",
      next: "下一页",
    },

    outline: {
      label: "页面导航",
    },

    footer: {
      message:
        '基于 <a href="https://github.com/logflix/openapi-typescript/blob/main/LICENSE">MIT</a> 许可发布',
    },
  },
});
