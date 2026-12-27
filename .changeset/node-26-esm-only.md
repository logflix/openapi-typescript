---
"@logflix/openapi-typescript": major
---

Require Node.js 26 or newer, and publish ES modules only. On older Node.js versions, stay on 7.x.

- `require("@logflix/openapi-typescript")` still works, because Node.js can load ES modules with `require()`. Use the `default` property to get the main function.
- CommonJS TypeScript projects need `module` set to `nodenext` or `node20`. The `node16` and `node18` settings report an error.
- The `dist/*.cjs`, `dist/*.d.cts` and `dist/index.d.ts` files are no longer published.
