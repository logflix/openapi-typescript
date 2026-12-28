import { describe, test } from "vitest";
import { wrapAsPathBasedClient } from "../../src/index.js";
import { createObservedClient } from "../helpers.js";
import type { paths } from "./schemas/common.js";

const client = createObservedClient<paths>();

describe("unknown options are type errors", () => {
  test("query param next to a valid one", async () => {
    // @ts-expect-error
    await client.GET("/query-params", { params: { query: { string: "a", unknown: 1 } } });
  });

  test("path param next to a valid one", async () => {
    // @ts-expect-error
    await client.GET("/resources/{id}", { params: { path: { id: 1, unknown: 1 } } });
  });

  test("query outside params", async () => {
    // @ts-expect-error
    await client.GET("/query-params", { query: { string: "a" } });
    // @ts-expect-error
    await client.GET("/resources/{id}", { params: { path: { id: 1 } }, query: { string: "a" } });
  });

  test("misspelled params", async () => {
    // @ts-expect-error
    await client.GET("/query-params", { parms: { query: { string: "a" } } });
  });

  test("path without params", async () => {
    // @ts-expect-error
    await client.GET("/resources", { unknown: 1 });
  });

  test("with parseAs", async () => {
    // @ts-expect-error
    await client.GET("/resources", { parseAs: "text", unknown: 1 });
  });

  test("request()", async () => {
    // @ts-expect-error
    await client.request("get", "/query-params", { params: { query: { string: "a", unknown: 1 } } });
  });

  test("path-based client", async () => {
    // @ts-expect-error
    await wrapAsPathBasedClient(client)["/query-params"].GET({ params: { query: { string: "a", unknown: 1 } } });
  });
});
