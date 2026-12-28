---
title: About openapi-typescript
description: Additional info about this project
---

<script setup>
  import { VPTeamMembers } from 'vitepress/theme';
  import Contributors from './.vitepress/theme/Contributors.vue'
  import data from './data/contributors.json';
</script>

# About openapi-typescript

## Project goals

### openapi-typescript

1. Support converting any valid OpenAPI schema to TypeScript types, no matter how complicated.
1. Generated types should be statically-analyzable and runtime-free (with minor exceptions like [enums](https://www.typescriptlang.org/docs/handbook/enums.html).
1. Generated types should match your original schema as closely as possible, preserving original capitalization, etc.
1. Typegen only needs Node.js to run (no Java, Python, etc.) and works in any environment.
1. Support fetching OpenAPI schemas from files as well as local and remote servers.

### openapi-fetch

1. Types should be strict and inferred automatically from OpenAPI schemas with the absolute minimum number of generics needed.
2. Respect the native Fetch API while reducing boilerplate (such as `await res.json()`).
3. Be as light and performant as possible.

## Maintainers

[Logflix](https://github.com/logflix) maintains this fork.

## Original project

This is a fork of [openapi-typescript](https://github.com/openapi-ts/openapi-typescript), created by Drew Powers. See [what this fork changes](/changes).

These people maintained the original project:

<VPTeamMembers size="small" :members="data.maintainers" />

## Contributors

And thanks to the 100+ contributors to the original project, without whom this fork wouldn’t be possible:

<Contributors :contributors="data.contributors" />
