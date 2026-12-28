---
"@logflix/openapi-typescript": patch
---

Fix wrong types of schemas with a discriminator:

- If a schema limits the values of the property with an `enum` or `const`, the name of the schema doesn't replace them.
- A `mapping` has priority over the name of a schema that is also in a `oneOf` without a mapping.
- `allOf` with a discriminated union, and `allOf` outside of a named schema, keep the property as it is.
- The discriminator of a parent is found through any number of `allOf` levels, and also if it isn't the first schema in `allOf`.
- `required` next to `allOf` applies to schemas that are used in a discriminated union.
- With `--enum`, the values use the enum of the property (like `PetType.Cat`) instead of a new one.
