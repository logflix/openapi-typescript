---
"@logflix/openapi-fetch": minor
---

Encode query parameter names and object keys when they contain characters that change the structure of a URL, such as `&`, `=`, `#`, `/`, and `?`. Before, a key could add or remove other parameters, or change the path. If you encoded names yourself, pass them unencoded now.
