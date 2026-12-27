---
"@logflix/openapi-typescript": major
---

**Breaking:** `@theme/plugin.js` (or `.mjs`, `.cjs`) in the working directory is no longer run when there is no Redocly config. To keep using it, add a `redocly.yaml` next to it, or pass the `redocly` option in the Node.js API.
