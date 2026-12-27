---
"@logflix/openapi-typescript": patch
"@logflix/openapi-fetch": patch
---

Fix the CommonJS types to match the runtime: `require()` returns an object whose `default` property is the main function, not the function itself.

The redundant `dist/index.d.ts` file is no longer published. TypeScript already resolves `index.d.mts` or `index.d.cts`.
