---
"@logflix/openapi-typescript": patch
"@logflix/openapi-fetch": patch
"@logflix/openapi-typescript-helpers": patch
---

Fix `Readable` and `Writable`, which openapi-fetch uses for responses and request bodies, changing types that have no `readOnly` or `writeOnly` properties. Tuples, readonly arrays, branded primitives, properties that can only be `null`, and built-in objects such as `Date` and `Blob` keep their type.
