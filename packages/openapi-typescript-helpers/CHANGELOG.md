# openapi-typescript-helpers

## 0.4.0

### Minor Changes

- [#47](https://github.com/logflix/openapi-typescript/pull/47) [`271b4e7`](https://github.com/logflix/openapi-typescript/commit/271b4e770cd0710a330be00977b18b5d361f2585) Thanks [@ranisalt](https://github.com/ranisalt)! - Fix the types of some responses and options:
  
  - **Breaking:** `parseAs` is required if no successful response of an operation is JSON. Without it, parsing a type like `text/plain` as JSON threw an error.
  - If an operation has no 2XX response, the `default` response is the type of `data`, instead of `undefined`.
  - `createClient()` accepts the `fetch` and `Request` of undici, if they are passed together.

## 0.3.0

### Minor Changes

- [#33](https://github.com/logflix/openapi-typescript/pull/33) [`75e2307`](https://github.com/logflix/openapi-typescript/commit/75e230798ae5aa0657edb1d5a2ab1cffd2bf4184) Thanks [@ranisalt](https://github.com/ranisalt)! - Support the HTTP methods of OpenAPI 3.2: `query`, which also adds `client.QUERY()`, and the custom methods in `additionalOperations`, which you can call with `client.request("COPY", "/url")`. The types of paths that don’t use them are unchanged.

## 0.2.0

### Minor Changes

- [#2](https://github.com/logflix/openapi-typescript/pull/2) [`76b4613`](https://github.com/logflix/openapi-typescript/commit/76b461323ea3625f8af7057daedb88c801c8a2f3) Thanks [@ranisalt](https://github.com/ranisalt)! - **Breaking:** publish ES modules only.
  
  - `require()` still works in Node.js 20.19, 22.12, and later, because they can load ES modules with `require()`. Use the `default` property to get `createClient`.
  - CommonJS TypeScript projects need `module` set to `nodenext` or `node20`. The `node16` and `node18` settings report an error.
  - Jest needs extra configuration to load ES modules from `node_modules`. See the [migration guide](https://logflix.github.io/openapi-typescript/migration-guide).
  - The `dist/index.cjs`, `dist/index.d.cts` and `dist/index.d.ts` files are no longer published.

### Patch Changes

- [#1](https://github.com/logflix/openapi-typescript/pull/1) [`7fa0ce0`](https://github.com/logflix/openapi-typescript/commit/7fa0ce05898a679d239ec52fb315e4c8d44e03ca) Thanks [@ranisalt](https://github.com/ranisalt)! - Include JSDoc comments in the published type declarations, so editors show documentation and deprecation notices.

- [#20](https://github.com/logflix/openapi-typescript/pull/20) [`30c0676`](https://github.com/logflix/openapi-typescript/commit/30c0676476824249bcf2e4393f2b2027a44e894e) Thanks [@ranisalt](https://github.com/ranisalt)! - Fix `Readable` and `Writable`, which openapi-fetch uses for responses and request bodies, changing types that have no `readOnly` or `writeOnly` properties. Tuples, readonly arrays, branded primitives, properties that can only be `null`, and built-in objects such as `Date` and `Blob` keep their type.

- [#22](https://github.com/logflix/openapi-typescript/pull/22) [`024ec9e`](https://github.com/logflix/openapi-typescript/commit/024ec9e90b9de6d75791a1379ac5b827f5f51f62) Thanks [@ranisalt](https://github.com/ranisalt)! - Leave the changelog and contributing guide out of the npm packages. Both are still available on GitHub.

## 0.1.0

### Minor Changes

- [#2549](https://github.com/openapi-ts/openapi-typescript/pull/2549) [`a690e52`](https://github.com/openapi-ts/openapi-typescript/commit/a690e526b7693479bc2f2f002d71a020fa5e4e16) Thanks [@abumalick](https://github.com/abumalick)! - Add readOnly/writeOnly support via `--read-write-markers` flag. When enabled, readOnly properties are wrapped with `$Read<T>` and writeOnly properties with `$Write<T>`. openapi-fetch uses `Readable<T>` and `Writable<T>` helpers to exclude these properties from responses and request bodies respectively.

## 0.0.15

### Patch Changes

- [#1937](https://github.com/openapi-ts/openapi-typescript/pull/1937) [`06163a2`](https://github.com/openapi-ts/openapi-typescript/commit/06163a2030eaf8d0579f624d86481e1205aef396) Thanks [@DjordyKoert](https://github.com/DjordyKoert)! - client data & error now return a union of possible types

## 0.0.14

### Patch Changes

- [#1948](https://github.com/openapi-ts/openapi-typescript/pull/1948) [`abfad56`](https://github.com/openapi-ts/openapi-typescript/commit/abfad5659183f95f705598dc52ae2dfe7a18ec04) Thanks [@piousdeer](https://github.com/piousdeer)! - fix SuccessResponseJSON, ErrorResponseJSON and RequestBodyJSON helpers

## 0.0.13

### Patch Changes

- [#1871](https://github.com/openapi-ts/openapi-typescript/pull/1871) [`bd88568`](https://github.com/openapi-ts/openapi-typescript/commit/bd8856854eaaf213b96d04b9eb130db1695bb1f1) Thanks [@brunolca](https://github.com/brunolca)! - fix SuccessResponseJSON and ErrorResponseJSON helpers

## 0.0.12

### Patch Changes

- [#1833](https://github.com/openapi-ts/openapi-typescript/pull/1833) [`cec023d`](https://github.com/openapi-ts/openapi-typescript/commit/cec023d3461c79ca355a88366949d0f6382e4e2a) Thanks [@ngraef](https://github.com/ngraef)! - Fix identification of required properties when `strictNullChecks` is disabled

## 0.0.11

### Patch Changes

- [#1788](https://github.com/openapi-ts/openapi-typescript/pull/1788) [`bcc9222`](https://github.com/openapi-ts/openapi-typescript/commit/bcc92223c83ba074316e17534a173fee8da9cd41) Thanks [@yukukotani](https://github.com/yukukotani)! - keep index.d.cts in npm distribution

## 0.0.10

### Patch Changes

- [#1717](https://github.com/openapi-ts/openapi-typescript/pull/1717) [`335530c`](https://github.com/openapi-ts/openapi-typescript/commit/335530c4f8f966d0154f19504585c462f5f5a409) Thanks [@kerwanp](https://github.com/kerwanp)! - Ignore configuration files in published package

## 0.0.9

### Patch Changes

- Improved handling of `SuccessResponse<T>` and `ErrorResponse<T>`
- Changed handling of `ErrorResponse<T>` to produce one and only one error type (rather than an impossible union)

## 0.0.8

### Patch Changes

- [#1610](https://github.com/openapi-ts/openapi-typescript/pull/1610) [`cc8073b`](https://github.com/openapi-ts/openapi-typescript/commit/cc8073b3ee42e7aaa546a9c6a0553c300d8882de) Thanks [@illright](https://github.com/illright)! - Fix data/error discrimination when there are empty-body errors

- [#1559](https://github.com/openapi-ts/openapi-typescript/pull/1559) [`6fe2c85`](https://github.com/openapi-ts/openapi-typescript/commit/6fe2c856331e910b9c8376fc151d63028dcfba11) Thanks [@drwpow](https://github.com/drwpow)! - Simplify build

## 0.0.7

### Patch Changes

- [#1479](https://github.com/openapi-ts/openapi-typescript/pull/1479) [`c6d945b`](https://github.com/openapi-ts/openapi-typescript/commit/c6d945be717bb3999178fb3a77292e41e1b7ab80) Thanks [@darwish](https://github.com/darwish)! - Fixed build of openapi-typescript-helpers for CommonJS environments

## 0.0.6

### Patch Changes

- [#1458](https://github.com/openapi-ts/openapi-typescript/pull/1458) [`23517a2`](https://github.com/openapi-ts/openapi-typescript/commit/23517a2c2ab94d49085391130cd7d11f4da33cfb) Thanks [@drwpow](https://github.com/drwpow)! - Add RequestBodyJSON helper

## 0.0.5

### Patch Changes

- [#1456](https://github.com/openapi-ts/openapi-typescript/pull/1456) [`5be2082`](https://github.com/openapi-ts/openapi-typescript/commit/5be20827334c60e53222445561b9cfc526f4f6a9) Thanks [@drwpow](https://github.com/drwpow)! - Add SuccessResponseJSON, ErrorResponseJSON helpers

## 0.0.4

### Patch Changes

- [#1366](https://github.com/openapi-ts/openapi-typescript/pull/1366) [`04dbd6d`](https://github.com/openapi-ts/openapi-typescript/commit/04dbd6d84fffd1d88300421bae25e946f1c303da) Thanks [@drwpow](https://github.com/drwpow)! - Add HasRequiredKeys<T> helper

## 0.0.3

### Patch Changes

- [#1357](https://github.com/openapi-ts/openapi-typescript/pull/1357) [`996e51e`](https://github.com/openapi-ts/openapi-typescript/commit/996e51e9b475f4818af77301ed5c0ab458736cb9) Thanks [@muttonchop](https://github.com/muttonchop)! - adds 500-511 error status codes

## 0.0.2

### Patch Changes

- [#1326](https://github.com/openapi-ts/openapi-typescript/pull/1326) [`e63a345`](https://github.com/openapi-ts/openapi-typescript/commit/e63a34561c8137c4cfdef858a2272be32960ca4f) Thanks [@drwpow](https://github.com/drwpow)! - Fix type bug

## 0.0.0

Initial release
