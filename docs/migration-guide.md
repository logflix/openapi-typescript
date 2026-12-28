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

In a CommonJS TypeScript project, set `module` to `nodenext` or `node20`. The `node16` and `node18` settings report an error.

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
- `parseAs` is required since 0.20.0 if no successful response of an operation is JSON, such as when it only returns `text/plain`. Pass the format to read, such as [`parseAs: "text"`](/openapi-fetch/api#parseas).
- A missing, `undefined` or `null` path param throws since 0.19.0, instead of sending the request to a URL such as `/users/{id}`.
- A path param that would send the request to another endpoint or host, such as `..`, throws.
- Names of query params are encoded. If you encoded them yourself, pass them unencoded.

## openapi-typescript

### Generated types

Properties that an `allOf` member lists as `required` are now required, even if another member defines them. When external references collide, component keys can get a numeric suffix such as `-2`.

### Redocly config

The generator uses Redocly 2, which changes some config options, plugins, and rules. See the [Redocly v2 migration guide](https://redocly.com/docs/cli/guides/migrate-to-v2).

`@theme/plugin.js` only runs if there is a Redocly config. To keep using it, add a `redocly.yaml` next to it.

### Schemas from stdin or memory

These changes apply to the CLI with stdin, and to the Node.js API with anything other than a `URL`:

- Schemas can only reference local files in the parent folder of the working directory (`cwd`) or below.
- If stdin, a `Buffer` or a stream contains a URL, it is no longer loaded. Pass the URL itself instead.

### Node.js API

If you create or change AST nodes, such as in `transform()`, import `ts` from this package. Nodes from another TypeScript version may not work.

```diff
- import ts from "typescript";
+ import { ts } from "@logflix/openapi-typescript";
```

If you pass the `redocly` option, create or load the config with `@redocly/openapi-core` 2.98.0 or a newer 2.x version ([example](./node#redoc-config)).

---

For fixes and new features, see [Changes from the original](/changes). For the changes in each version, see the changelogs of [openapi-typescript](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-typescript/CHANGELOG.md) and [openapi-fetch](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-fetch/CHANGELOG.md). If something is missing from this guide, [open an issue](https://github.com/logflix/openapi-typescript/issues).
