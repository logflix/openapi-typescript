import { defineConfig } from "vitepress";

export default defineConfig({
  description: "Consume OpenAPI 3.0, 3.1 & 3.2 schemas in TypeScript",
  themeConfig: {
    sidebar: {
      "/": [
        {
          text: "openapi-typescript",
          items: [
            { text: "Introduction", link: "/introduction" },
            { text: "CLI", link: "/cli" },
            { text: "Node.js API", link: "/node" },
            { text: "Examples", link: "/examples" },
            { text: "Migrating from openapi-typescript", link: "/migration-guide" },
            { text: "Changes from the original", link: "/changes" },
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
