---
"@logflix/openapi-typescript": patch
---

Escape paths in `--path-params-as-types` output, so a path that contains a backtick, a backslash, or `${` stays inside the template literal type.
