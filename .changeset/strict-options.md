---
"@logflix/openapi-fetch": minor
---

**Breaking:** make unknown request options, path params and query params type errors. To pass custom properties to the `Request`, declare them in the global `RequestInit` interface. Also add the missing type of the `Request` option.
