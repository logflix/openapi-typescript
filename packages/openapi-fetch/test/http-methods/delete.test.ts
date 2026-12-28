import { assertType, describe, expect, test } from "vitest";
import { ResponseError } from "../../src/index.js";
import { createObservedClient } from "../helpers.js";
import type { paths } from "./schemas/delete.js";

describe("DELETE", () => {
  test("returns empty object on 204", async () => {
    const client = createObservedClient<paths>({}, async () => new Response(null, { status: 204 }));
    const data = await client.DELETE("/tags/{name}", {
      params: { path: { name: "New Tag" } },
    });

    // assert correct data was returned
    assertType<undefined>(data);
    expect(data).toEqual(undefined);
  });

  test("sends the correct method", async () => {
    let method = "";
    const client = createObservedClient<paths>({}, async (req) => {
      method = req.method;
      return new Response(null, { status: 204 });
    });
    await client.DELETE("/tags/{name}", { params: { path: { name: "Tag" } } });
    expect(method).toBe("DELETE");
  });

  test("returns undefined on Content-Length: 0", async () => {
    const client = createObservedClient<paths>(
      {},
      async () => new Response(null, { status: 200, headers: { "Content-Length": "0" } }),
    );
    const data = await client.DELETE("/tags/{name}", {
      params: {
        path: { name: "Tag" },
      },
    });

    // assert correct data was returned
    assertType<undefined>(data);
    expect(data).toEqual(undefined);
  });

  test("handles error response with empty body when Content-Length header is stripped by proxy", async () => {
    // Simulate proxy stripping Content-Length header from an empty error response
    const client = createObservedClient<paths>(
      {},
      async () => new Response(null, { status: 500 }), // No Content-Length header
    );

    // assert body is undefined (consistent with 204 and Content-Length: 0 handling)
    const error = await client.DELETE("/tags/{name}", { params: { path: { name: "Tag" } } }).catch((error) => error);
    expect(error).toBeInstanceOf(ResponseError);
    expect(error).toMatchObject({ status: 500, body: undefined });
  });

  test("handles success response with empty body when Content-Length header is stripped by proxy", async () => {
    // Simulate proxy stripping Content-Length header from an empty success response
    const client = createObservedClient<paths>(
      {},
      async () => new Response(null, { status: 200 }), // No Content-Length header
    );
    const data = await client.DELETE("/tags/{name}", {
      params: {
        path: { name: "Tag" },
      },
    });

    // assert data is undefined for empty body
    expect(data).toBeUndefined();
  });
});
