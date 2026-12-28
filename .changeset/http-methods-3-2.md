---
"@logflix/openapi-typescript": minor
"@logflix/openapi-typescript-helpers": minor
"@logflix/openapi-fetch": minor
---

Support the HTTP methods of OpenAPI 3.2: `query`, which also adds `client.QUERY()`, and the custom methods in `additionalOperations`, which you can call with `client.request("COPY", "/url")`. The types of paths that don’t use them are unchanged.
