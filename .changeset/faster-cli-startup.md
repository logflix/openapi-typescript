---
"@logflix/openapi-typescript": minor
---

Speed up the CLI. It now keeps compiled code in `~/.cache/openapi-typescript` (or `$XDG_CACHE_HOME/openapi-typescript`) between runs, using the [Node.js compile cache](https://nodejs.org/api/module.html#module-compile-cache). Set `NODE_COMPILE_CACHE` to use another folder, or `NODE_DISABLE_COMPILE_CACHE=1` to turn this off. `--help`, `--version`, and invalid flags respond without loading the generator.
