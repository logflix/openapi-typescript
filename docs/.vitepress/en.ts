import { defineConfig } from "vitepress";

export default defineConfig({
  description: "Consume OpenAPI 3.0 & 3.1 schemas in TypeScript",
  themeConfig: {
    nav: [
      {
        text: "Version",
        items: [
          { text: "Current", link: "/introduction" },
          { text: "6.x", link: "/6.x/introduction" },
        ],
      },
    ],
    sidebar: {
      // 6.x docs
      "/6.x/": [
        {
          text: "openapi-typescript (6.x)",
          items: [
            { text: "Introduction", link: "/6.x/introduction" },
            { text: "CLI", link: "/6.x/cli" },
            { text: "Node.js API", link: "/6.x/node" },
            { text: "Advanced", link: "/6.x/advanced" },
            { text: "About", link: "/6.x/about" },
          ],
        },
        {
          text: "openapi-fetch",
          items: [
            { text: "Getting Started", link: "/openapi-fetch/" },
            {
              text: "Middleware & Auth",
              link: "/openapi-fetch/middleware-auth",
            },
            { text: "Testing", link: "/openapi-fetch/testing" },
            { text: "API", link: "/openapi-fetch/api" },
          ],
        },
      ],
      // current docs
      "/": [
        {
          text: "openapi-typescript",
          items: [
            { text: "Introduction", link: "/introduction" },
            { text: "CLI", link: "/cli" },
            { text: "Node.js API", link: "/node" },
            { text: "Examples", link: "/examples" },
            { text: "Migrating from openapi-typescript", link: "/migration-guide" },
            { text: "Advanced", link: "/advanced" },
          ],
        },
        {
          text: "openapi-fetch",
          items: [
            { text: "Getting Started", link: "/openapi-fetch/" },
            {
              text: "Middleware & Auth",
              link: "/openapi-fetch/middleware-auth",
            },
            { text: "Testing", link: "/openapi-fetch/testing" },
            { text: "API", link: "/openapi-fetch/api" },
          ],
        },
        { text: "About", link: "/about" },
      ],
    },
    footer: {
      message:
        'Released under the <a href="https://github.com/logflix/openapi-typescript/blob/main/LICENSE">MIT License</a>.',
    },
  },
});
