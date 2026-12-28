---
"@logflix/openapi-fetch": minor
---

**Breaking:** return the data directly, and throw a `ResponseError` if the response is not 2xx.

```diff
- const { data, error, response } = await client.GET("/url");
+ const data = await client.GET("/url");
```

The error has the `status`, `body`, `response` and `schemaPath`. The new `MethodError` type gives the type of its `body`. To read the headers of a successful response, use an `onResponse()` middleware.

`FetchResponse` is replaced with `ResponseData`, and `MaybeOptionalInit` is removed.
