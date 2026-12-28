import { describe, expect, expectTypeOf, test } from "vitest";
import { createObservedClient } from "../helpers.js";
import type { paths } from "./schemas/querystring.js";

describe("params.querystring (OpenAPI 3.2)", () => {
  let search = "";
  const client = createObservedClient<paths>({}, async (req) => {
    search = new URL(req.url).search;
    return new Response(null, { status: 204 });
  });

  test("serializes objects like query params", async () => {
    await client.GET("/form", { params: { querystring: { tags: ["a b", "c"], page: 2 } } });
    expect(search).toBe("?tags=a%20b&tags=c&page=2");
  });

  test("uses the options of querySerializer", async () => {
    await client.GET("/form", {
      params: { querystring: { tags: ["a", "b"] } },
      querySerializer: { array: { style: "form", explode: false } },
    });
    expect(search).toBe("?tags=a,b");
  });

  test("escapes strings", async () => {
    await client.GET("/jsonpath", { params: { querystring: "$.a[?@.b == 'c&d']" } });
    expect(search).toBe(`?${encodeURIComponent("$.a[?@.b == 'c&d']").replaceAll("'", "%27")}`);
  });

  test("passes the value to a custom querySerializer", async () => {
    await client.GET("/json", {
      params: { querystring: { page: 2 } },
      querySerializer(querystring) {
        expectTypeOf(querystring).toEqualTypeOf<{ page?: number }>();
        return encodeURIComponent(JSON.stringify(querystring));
      },
    });
    expect(search).toBe(`?${encodeURIComponent('{"page":2}')}`);
  });

  test("checks the type", async () => {
    // @ts-expect-error the querystring is required
    await client.GET("/form");
    // @ts-expect-error `tags` is required
    await client.GET("/form", { params: { querystring: {} } });
    // the querystring is optional
    await client.GET("/json");
    expect(search).toBe("");
  });
});
