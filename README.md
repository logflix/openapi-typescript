# openapi-typescript

Logflix’s maintained fork of [openapi-typescript](https://github.com/openapi-ts/openapi-typescript),
published under the `@logflix` npm scope. Upstream entered maintenance mode in November 2026;
this fork carries the packages Logflix uses forward.

The original work is MIT-licensed © Drew Powers and contributors. See [LICENSE](./LICENSE).

## 📦 Packages

| Package                                                                        | Description                                      |
| :----------------------------------------------------------------------------- | :----------------------------------------------- |
| [`@logflix/openapi-typescript`](./packages/openapi-typescript)                 | Generate TypeScript types from OpenAPI 3 schemas |
| [`@logflix/openapi-fetch`](./packages/openapi-fetch)                           | Type-safe fetch client for those generated types |
| [`@logflix/openapi-typescript-helpers`](./packages/openapi-typescript-helpers) | Types consumed by the generated output           |

The `openapi-typescript` CLI keeps its original binary name.

## 🛠 Development

```sh
pnpm i
pnpm run build
pnpm test
```

Tests run against the production build, so build before testing. See [CONTRIBUTING.md](./CONTRIBUTING.md).
