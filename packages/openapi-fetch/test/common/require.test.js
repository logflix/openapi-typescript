import { createRequire } from "node:module";
import { expect, test } from "vitest";

// The package is ESM-only, but CommonJS callers can still load it
test("require() from CommonJS", async () => {
  const { default: createClient } = createRequire(import.meta.url)("@logflix/openapi-fetch");
  const client = createClient({ baseUrl: "https://example.com", fetch: async () => Response.json({ id: 1 }) });
  const { data } = await client.GET("/pets");
  expect(data).toEqual({ id: 1 });
});
