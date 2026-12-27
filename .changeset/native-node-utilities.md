---
"@logflix/openapi-typescript": major
---

Replace `ansi-colors`, `change-case`, `supports-color`, `parse-json`, `scule`, and `yargs-parser` with Node.js built-ins and small internal helpers.

- The `c` color helper is no longer exported. Use `styleText` from `node:util` instead.
- Colors follow `NO_COLOR`, `NODE_DISABLE_COLORS`, and `FORCE_COLOR`. The undocumented `--color` and `--no-color` flags no longer have an effect.
- `--output` and `--redocly` now fail when followed by another flag instead of a value.
- Invalid JSON input reports the native `JSON.parse()` error, without a code frame.
- Fix the input file being ignored when it directly follows `--root-types-no-schema-prefix`.
