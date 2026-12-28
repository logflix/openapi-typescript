---
"@logflix/openapi-typescript": patch
---

Fix schemas that gave wrong types:

- `properties` next to `anyOf` apply to all variants, instead of being another variant.
- A list of types next to `anyOf` or `oneOf`, like `["object", "null"]`, doesn't make the variants unusable.
- Empty objects in `allOf` don't forbid the properties of the other schemas.
- With `--array-length`, tuples have between `minItems` and `maxItems` items.
- `prefixItems` with `items` gives a tuple that allows more items.
- `$defs` in a schema are optional. References to them use `NonNullable`.
- With `--enum`, enums can have `null` values.
- `readOnly` and `writeOnly` of a referenced schema apply to the property.
