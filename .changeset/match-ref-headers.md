---
"@logflix/openapi-typescript": patch
---

Match `resolve.http.headers` patterns against the normalized URL of a `$ref`, so a crafted URL can’t receive headers meant for another host.
