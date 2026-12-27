---
"@logflix/openapi-fetch": minor
"@logflix/openapi-typescript-helpers": minor
---

**Breaking:** publish ES modules only.

- `require()` still works in Node.js 20.19, 22.12, and later, because they can load ES modules with `require()`. Use the `default` property to get `createClient`.
- CommonJS TypeScript projects need `module` set to `nodenext` or `node20`. The `node16` and `node18` settings report an error.
- Jest needs extra configuration to load ES modules from `node_modules`. See the [migration guide](https://openapi-ts.dev/migration-guide).
- The `dist/index.cjs`, `dist/index.d.cts` and `dist/index.d.ts` files are no longer published.
