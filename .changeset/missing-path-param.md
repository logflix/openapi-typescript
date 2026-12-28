---
"@logflix/openapi-fetch": minor
---

**Breaking:** throw when a path param is missing, `undefined` or `null`, instead of sending the request with its placeholder, such as `/users/{id}`. A custom `pathSerializer` now runs without path params too, and gets `{}`.
