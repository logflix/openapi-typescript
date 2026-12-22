---
"@logflix/openapi-typescript": major
---

Upgrade Redocly Core to 2.98.0. The CLI and Node.js API now require Node.js 22.13.0 or newer. CommonJS and ESM entry points remain available.

Callers passing `OpenAPITSOptions.redocly` must create or load their config with `@redocly/openapi-core` 2.98.0 or a newer 2.x version. For `createConfig`, put `extends` in the first argument alongside the other config settings. Review the [Redocly v2 migration guide](https://redocly.com/docs/cli/guides/migrate-to-v2) for changes to config, plugins, rules, and YAML parsing. The CLI continues to discover legacy Redocly config filenames.

Generated component keys can change when external references collide. Redocly v2 adds numeric suffixes such as `-2` to resolve these collisions.
