---
"@logflix/openapi-typescript": major
---

**Breaking:** limit the files and URLs that a `$ref` can load, because their content can end up in the output. Relative and remote `$ref`s to YAML and JSON still work.

- Schemas passed as a string, object, `Buffer`, or stream (including stdin) can only reference YAML and JSON files that aren’t hidden, in the parent folder of `cwd` or below.
- Those schemas, and schemas loaded from a public URL, can’t reference loopback or private network addresses.
- Schemas loaded from a local file can only reference text files (anything but YAML and JSON) that aren’t hidden, in the folder of the schema or in `cwd`, or below.
- No `$ref` can reach link-local addresses, which serve the credentials of cloud hosts.
- `resolve.http.headers` are no longer sent along when a `$ref` redirects to another origin.
