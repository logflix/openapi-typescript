---
"@logflix/openapi-fetch": minor
"@logflix/openapi-typescript-helpers": minor
---

Fix the types of some responses and options:

- **Breaking:** `parseAs` is required if no successful response of an operation is JSON. Without it, parsing a type like `text/plain` as JSON threw an error.
- If an operation has no 2XX response, the `default` response is the type of `data`, instead of `undefined`.
- `createClient()` accepts the `fetch` and `Request` of undici, if they are passed together.
