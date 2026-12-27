---
"@logflix/openapi-typescript": patch
---

Escape component names in `--root-types` aliases, so a schema can’t add code to the output. With `--root-types-keep-casing`, characters that aren’t allowed in a type name are replaced with `_`.
