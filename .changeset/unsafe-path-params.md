---
"@logflix/openapi-fetch": minor
---

Throw when a path parameter would send the request to another endpoint or host: when it makes a path segment `.` or `..`, or leaves the first segment empty so that the URL starts with `//`. Custom `pathSerializer` functions aren’t affected.
