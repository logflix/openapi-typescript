---
"@logflix/openapi-typescript": patch
---

Fix schemas that crashed the generator or gave invalid TypeScript:

- Property and schema names can contain a percent sign, like `25%`.
- With `--enum`, values can be an empty string, and values with the same name after removing special characters get a counter, like `a_b_2`.
- With `--make-paths-enum`, paths with the same name keep the names of their params, like `GetBlockBlockId`.
- With `--root-types-no-schema-prefix`, names that start with a number get the prefix `Value`.
- `--enum-values` works with `--immutable` for enums inside of arrays.
