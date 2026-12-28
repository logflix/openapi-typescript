---
title: Changes from the original
description: What this fork changes, adds and fixes compared to the original openapi-typescript and openapi-fetch
---

# Changes from the original

This page lists what is different in this fork, compared to the last versions of the original packages: `openapi-typescript` 7.13.0, `openapi-fetch` 0.17.0 and `openapi-typescript-helpers` 0.1.0.

To switch from the original packages, follow the [migration guide](/migration-guide). Changes marked as **breaking** may require changes in your project.

::: tip

Fixes appear here when they are merged, which can be before their release. The changelogs of [openapi-typescript](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-typescript/CHANGELOG.md) and [openapi-fetch](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-fetch/CHANGELOG.md) list what is in each version.

:::

## Packages

- The packages are published as `@logflix/openapi-typescript`, `@logflix/openapi-fetch` and `@logflix/openapi-typescript-helpers`.
- **Breaking:** all packages are ESM-only.
- `openapi-react-query` and `swr-openapi` aren’t part of this fork.
- The type declarations include the documentation comments, so your editor shows them.

## OpenAPI 3.2

Both packages support the additions of OpenAPI 3.2 that affect types. The types of schemas that don’t use them stay the same.

- The `QUERY` method, with [`client.QUERY()`](/openapi-fetch/api#request-methods).
- Custom methods in `additionalOperations`, with [`client.request()`](/openapi-fetch/api#request).
- `in: querystring` parameters, with [`params.querystring`](/openapi-fetch/api#whole-query-string).
- [`itemSchema`](/advanced#streams) for streams. openapi-fetch doesn’t parse the items one by one.
- Shared media types in `components.mediaTypes`.
- `defaultMapping` in discriminators.

References that depend on `$self` aren’t supported.

## openapi-typescript

### Requirements and dependencies

- **Breaking:** Node.js 26 or later is required to generate types.
- Your project can use any version of TypeScript, including 7. The generator installs its own copy of TypeScript 6. **Breaking:** if you create AST nodes, import `ts` from `@logflix/openapi-typescript`.
- **Breaking:** the generator uses Redocly 2 instead of Redocly 1.
- The only dependencies are Redocly and TypeScript. Six smaller ones are replaced with Node.js built-ins and internal code.

### CLI and Node.js API

- The CLI starts faster, because it keeps its compiled code in `~/.cache/openapi-typescript`, or in `$XDG_CACHE_HOME` if you set it. To turn this off, set `NODE_DISABLE_COMPILE_CACHE=1`.
- You can set [CLI flags for each schema](/cli#multiple-schemas) in `redocly.yaml`.
- The settings of each API in `redocly.yaml`, such as `rules` and `decorators`, [apply to its types](/cli#redocly-config).
- Problems listed in `.redocly.lint-ignore.yaml` no longer stop the generation.
- `--output` and `--redocly` fail if their value is missing, instead of using the next flag as the value.
- The input file is no longer ignored if it comes right after `--root-types-no-schema-prefix`.
- **Breaking:** the `--color` and `--no-color` flags have no effect. Use the `FORCE_COLOR` and `NO_COLOR` environment variables.
- **Breaking:** the `c` color helper is no longer exported. Use `styleText` from `node:util`.

### Generated types

New:

- String enums with `additionalProperties: true` accept any string, and editors still suggest the known values.

Schemas that crashed the generator or gave invalid TypeScript now work:

- Property and schema names with a percent sign, such as `25%`.
- Schemas that are in the `oneOf` or `anyOf` of another schema, and have that schema in their `allOf`.
- `--enum` with empty strings, or with values that only differ in special characters.
- `--enum-values` with `--immutable`, for enums inside of arrays.
- `--make-paths-enum` with paths that would get the same name.
- `--path-params-as-types` with paths that match other paths, such as `/users/me` and `/users/{id}`, or that only have boolean params.
- `--root-types-no-schema-prefix` with names that start with a number.

Types that were wrong are now correct:

- **Breaking:** properties that an `allOf` member lists as `required` are required, even if another member defines them.
- `properties` next to `anyOf` apply to all variants, instead of being another variant.
- A list of types next to `anyOf` or `oneOf`, such as `["object", "null"]`, no longer makes the variants unusable.
- Empty objects in `allOf` no longer forbid the properties of the other schemas.
- `prefixItems` with `items` gives a tuple that allows more items.
- With `--array-length`, tuples have between `minItems` and `maxItems` items.
- `$defs` in a schema are optional.
- Enums can have `null` values with `--enum`.
- `--dedupe-enums` no longer reuses enums that have the same names but other values, or enums from another schema generated in the same process.
- With `--read-write-markers`, `readOnly` and `writeOnly` of a referenced schema apply to the property.
- `Readable` and `Writable` no longer change types without `readOnly` or `writeOnly` properties, such as tuples, `Date` and `Blob`.

Discriminators:

- If a schema limits the values of the property with `enum` or `const`, the name of the schema no longer replaces them.
- A `mapping` has priority over the name of a schema that is also in a `oneOf` without a mapping.
- The discriminator of a parent is found through any number of `allOf` levels, in any position.
- `allOf` with a discriminated union, and `allOf` outside of a named schema, keep the property as it is.
- `required` next to `allOf` applies to schemas that are used in a discriminated union.
- With `--enum`, the values use the enum of the property, such as `PetType.Cat`, instead of a new one.

### Security

These matter most if you generate types from schemas that you don’t control:

- Names, paths and descriptions are escaped, so a schema can’t add code to the generated file.
- Text from a schema can’t send control characters to your terminal.
- **Breaking:** schemas from stdin or memory can only reference local files in the parent folder of the working directory (`cwd`) or below.
- **Breaking:** if stdin, a `Buffer` or a stream contains a URL, it isn’t loaded.
- **Breaking:** `@theme/plugin.js` only runs if there is a Redocly config.
- The headers in `resolve.http.headers` are only sent to the hosts that they are for, also with unusual URLs and redirects.
- A `$ref` to `__proto__` can’t change the objects of the process.

## openapi-fetch

### Responses and errors

- **Breaking:** methods return the data directly, and throw a [`ResponseError`](/openapi-fetch/#response) if the response is not `2xx`.
- The new `MethodError` type gives the type of the error’s `body`.
- **Breaking:** [`parseAs`](/openapi-fetch/api#parseas) is required if no successful response of an operation is JSON. Without it, parsing a type such as `text/plain` as JSON threw an error.
- If an operation has no `2xx` response, the data has the type of the `default` response, instead of `undefined`.
- The body of an empty error response is `undefined`, even without a `Content-Length` header.

### Requests

- **Breaking:** unknown request options, path params and query params are type errors.
- **Breaking:** a path param that is missing, `undefined` or `null` throws, instead of sending the request to a URL such as `/users/{id}`.
- **Breaking:** a path param that would send the request to another endpoint or host, such as `..`, throws.
- **Breaking:** the names of query params are encoded, so they can’t change the rest of the URL.
- A string `body` is sent as it is, without JSON quotes, if you set a [`Content-Type`](/openapi-fetch/api#bodyserializer) that isn’t JSON, such as `text/plain`.
- You can pass the `fetch` and `Request` of [undici](/openapi-fetch/api#custom-fetch) to `createClient()`.
- A [custom `fetch`](/openapi-fetch/api#custom-fetch) also gets the OpenAPI path and the params, for example to trace requests.

### Size

- The client is smaller, even with the new features.
