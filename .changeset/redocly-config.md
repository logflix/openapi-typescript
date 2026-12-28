---
"@logflix/openapi-typescript": patch
---

Follow more of the Redocly config:

- The CLI uses the settings of each API under `apis`, like `rules` and `decorators`. Before, only the settings at the top of the file applied.
- Problems listed in `.redocly.lint-ignore.yaml` no longer stop the generation.
