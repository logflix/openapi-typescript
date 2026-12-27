---
"@logflix/openapi-typescript": major
---

**Breaking:** schemas passed as a string, object, `Buffer`, or stream (including stdin) can only reference local files in the parent folder of `cwd` or below. Also, `resolve.http.headers` are no longer sent along when a `$ref` redirects to another origin.
