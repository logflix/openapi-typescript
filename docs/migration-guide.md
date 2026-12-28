---
title: Migrating from openapi-typescript
description: Switch from the original openapi-typescript packages to this fork
---

# Migrating from openapi-typescript

This guide is for projects that use the original `openapi-typescript` 7.x or `openapi-fetch` 0.17.x. On an older version, first follow the [original migration guide](https://openapi-ts.dev/migration-guide) to update to those.

## Replace the packages

| Original                     | This fork                             |
| :--------------------------- | :------------------------------------ |
| `openapi-typescript`         | `@logflix/openapi-typescript`         |
| `openapi-fetch`              | `@logflix/openapi-fetch`              |
| `openapi-typescript-helpers` | `@logflix/openapi-typescript-helpers` |

Uninstall the original packages that you use, and install their replacements:

```bash
npm uninstall openapi-typescript openapi-fetch
npm i @logflix/openapi-fetch
npm i -D @logflix/openapi-typescript
```

Then update your imports:

```diff
- import createClient from "openapi-fetch";
+ import createClient from "@logflix/openapi-fetch";
```

The command is still `openapi-typescript`, so your scripts don’t need changes. Run it again to update your generated types.

::: warning

`npx openapi-typescript` only runs this fork if it is installed in your project. Otherwise, npx downloads the original package. To run the fork without installing it, use `npx @logflix/openapi-typescript`.

:::

`openapi-react-query` and `swr-openapi` aren’t part of this fork, and depend on the original `openapi-fetch`. If you use them, keep it installed for them.

## Node.js and ES modules

`@logflix/openapi-typescript` requires Node.js 26 or later. This only applies where you generate types, not where your app runs.

All packages are ESM-only. `require()` still works in Node.js 20.19, 22.12 and later, but you need the `default` property to get the main function:

```diff
- const createClient = require("openapi-fetch");
+ const { default: createClient } = require("@logflix/openapi-fetch");
```

In a CommonJS TypeScript project, set `module` to `nodenext` or `node20`. The `node16` and `node18` settings report an error. Deep imports of `dist/*.cjs` files no longer work; use the `.mjs` files instead.

Jest doesn’t load ES modules from `node_modules` by default, and fails with “Must use import to load ES Module”. Either run it with `NODE_OPTIONS=--experimental-vm-modules`, or let Babel transform the packages:

```js
// jest.config.js
module.exports = {
  transform: { "\\.m?js$": "babel-jest" },
  transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm|@logflix)/)"],
};
```

## openapi-fetch

### Responses and errors

Since `@logflix/openapi-fetch` 0.19.0, methods return the data directly. If the response is not `2xx`, they throw a `ResponseError` instead of returning an `error`:

```diff
- const { data, error } = await client.GET("/url");
- if (error) {
-   showError(error);
- }
+ try {
+   const data = await client.GET("/url");
+ } catch (error) {
+   if (!(error instanceof ResponseError)) throw error;
+   showError(error.body as MethodError<typeof client, "get", "/url">);
+ }
```

Import `ResponseError` and the `MethodError` type from `@logflix/openapi-fetch`. See [Response](/openapi-fetch/#response) for the properties of the error, and for how to read the headers of a successful response.

The `FetchResponse` type is replaced with `ResponseData`, and `MaybeOptionalInit` is removed.

### Request options and params

- Unknown request options, path params and query params are type errors since 0.19.0. To pass custom properties to the `Request`, [declare them](/openapi-fetch/api#fetch-options).
- A missing, `undefined` or `null` path param throws since 0.19.0, instead of sending the request to a URL such as `/users/{id}`. A custom `pathSerializer` also runs for requests without path params, and gets `{}`.
- A path param that would send the request to another endpoint or host, such as `..`, throws. This doesn’t apply to a custom `pathSerializer`.
- Names of query params are encoded. If you encoded them yourself, pass them unencoded.

## openapi-typescript

### Generated types

Properties that an `allOf` member lists as `required` are now required, even if another member defines them. This can make properties required that were optional by mistake.

When external references collide, generated component keys can get a numeric suffix such as `-2`.

### Redocly config

The generator uses Redocly 2, which reads YAML 1.2 and changes some config options, plugins, and rules. For example, use the `struct` rule for structural validation. See the [Redocly v2 migration guide](https://redocly.com/docs/cli/guides/migrate-to-v2).

`@theme/plugin.js` in the working directory only runs if there is a Redocly config. To keep using it, add a `redocly.yaml` next to it.

### CLI

- `--output` and `--redocly` fail if a flag follows them instead of a value.
- A URL sent through stdin is no longer loaded. Pass it as the argument instead.
- A schema sent through stdin can only reference local files in the parent folder of the working directory or below.
- The `--color` and `--no-color` flags no longer have an effect. Set `FORCE_COLOR` or `NO_COLOR` instead.

### Node.js API

- If you create or change AST nodes, such as in `transform()`, import `ts` from `@logflix/openapi-typescript`. Nodes from another TypeScript version may not work.

  ```diff
  - import ts from "typescript";
  + import { ts } from "@logflix/openapi-typescript";
  ```

- If you pass the `redocly` option, create or load the config with `@redocly/openapi-core` 2.98.0 or a newer 2.x version. With `createConfig()`, put `extends` in the first argument. See the [example](./node#redoc-config).
- Schemas passed as a string, object, `Buffer` or stream can only reference local files in the parent folder of `cwd` or below. A URL in a `Buffer` or stream is no longer loaded.
- The `c` color helper is no longer exported. Use `styleText()` from `node:util` instead.

---

For all changes, see the changelogs of [openapi-typescript](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-typescript/CHANGELOG.md) and [openapi-fetch](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-fetch/CHANGELOG.md). If something is missing from this guide, [open an issue](https://github.com/logflix/openapi-typescript/issues).
