---
"@logflix/openapi-typescript": patch
---

Quote property names in `--enum-values` output, and throw on a `$ref` whose first segment has characters other than letters, digits, `_`, `$`, `-`, and `.`, so a schema can’t add code to the output.
