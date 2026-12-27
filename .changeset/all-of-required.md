---
"@logflix/openapi-typescript": patch
---

Apply the `required` of an `allOf` member to the properties of the other members. Members that only have `required` no longer add `Record<string, never>` or `unknown` to the type. Properties that were optional by mistake can now be required.
