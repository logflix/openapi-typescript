---
"@logflix/openapi-typescript": minor
---

Speed up the CLI. It now keeps compiled code in the system temp folder between runs, using the [Node.js compile cache](https://nodejs.org/api/module.html#module-compile-cache). Set `NODE_DISABLE_COMPILE_CACHE=1` to turn this off. `--help`, `--version`, and invalid flags respond without loading the generator.
