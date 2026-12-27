---
"@logflix/openapi-typescript": major
---

Support projects that use TypeScript 7. TypeScript 6 is now a regular dependency of the generator instead of a peer dependency, so your project can use any version.

**Breaking:** if you create or change AST nodes, such as in `transform`, `postTransform`, or `transformProperty`, import `ts` from `@logflix/openapi-typescript` instead of `typescript`. Nodes from another TypeScript version may not work.
