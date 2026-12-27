---
"@logflix/openapi-typescript": major
---

**Breaking:** the content of stdin, a stream, or a `Buffer` is only parsed as YAML or JSON. If it is a URL, it is no longer loaded. Pass the URL as the CLI argument, a `URL`, or a string instead.
