---
"@logflix/openapi-typescript": patch
---

Fix schemas that gave invalid TypeScript:

- With `--path-params-as-types`, paths can match other paths, like `/users/me` or `/users/{id}/pets` and `/users/{id}`. For those schemas, `paths` is a type instead of an interface.
- With `--path-params-as-types`, paths can have only boolean params. `/active/{active}` is now `/active/true` and `/active/false`.
- A schema in the `oneOf` or `anyOf` of another schema can have that schema in its `allOf`.
