import { describe, expect, expectTypeOf, test } from "vitest";
import { wrapAsPathBasedClient } from "../../src/index.js";
import { createObservedClient } from "../helpers.js";
import type { paths } from "./schemas/query.js";

describe("QUERY()", () => {
  test("sends the method, path, body and Content-Type, and returns the data", async () => {
    let request: Request | undefined;
    const client = createObservedClient<paths>({}, async (req) => {
      request = req.clone();
      return Response.json({ status: "ok" });
    });

    const data = await client.QUERY("/resources/{id}", { params: { path: { id: 123 } }, body: { ids: [1, 2] } });

    expect(request?.method).toBe("QUERY");
    expect(new URL(request!.url).pathname).toBe("/resources/123");
    expect(request?.headers.get("Content-Type")).toBe("application/json");
    expect(await request?.json()).toEqual({ ids: [1, 2] });
    expect(data).toEqual({ status: "ok" });
    expectTypeOf(data).toEqualTypeOf<{ status: string }>();
  });

  test("checks the type of the body", async () => {
    const client = createObservedClient<paths>();

    // @ts-expect-error the body is required
    await client.QUERY("/resources/{id}", { params: { path: { id: 1 } } });
    // @ts-expect-error `ids` is required
    await client.QUERY("/resources/{id}", { params: { path: { id: 1 } }, body: {} });
    // the body is optional
    await client.QUERY("/resources-optional");
  });

  test("works with request() and the path based client", async () => {
    const methods: string[] = [];
    const client = createObservedClient<paths>({}, async (req) => {
      methods.push(req.method);
      return Response.json({});
    });

    await client.request("query", "/resources-optional");
    await wrapAsPathBasedClient<paths>(client)["/resources-optional"].QUERY();

    expect(methods).toEqual(["QUERY", "QUERY"]);
  });
});

describe("request() with additionalOperations", () => {
  test("sends the method, path and body, and returns the data", async () => {
    let request: Request | undefined;
    const client = createObservedClient<paths>({}, async (req) => {
      request = req.clone();
      return Response.json({ id: 456 }, { status: 201 });
    });

    const data = await client.request("COPY", "/resources/{id}", {
      params: { path: { id: 123 } },
      body: { destination: "/new" },
    });

    expect(request?.method).toBe("COPY");
    expect(new URL(request!.url).pathname).toBe("/resources/123");
    expect(await request?.json()).toEqual({ destination: "/new" });
    expect(data).toEqual({ id: 456 });
    expectTypeOf(data).toEqualTypeOf<{ id: number }>();
  });

  test("keeps the capitalization of the method", async () => {
    let method = "";
    const client = createObservedClient<paths>({}, async (req) => {
      method = req.method;
      return new Response(null, { status: 204 });
    });

    await client.request("purge", "/resources-optional");

    expect(method).toBe("purge");
  });

  test("checks the types of the method, path and body", async () => {
    const client = createObservedClient<paths>();
    const params = { path: { id: 1 } };

    // @ts-expect-error unknown method
    await client.request("MOVE", "/resources/{id}", { params });
    // @ts-expect-error the path doesn’t have this method
    await client.request("COPY", "/resources-optional");
    // @ts-expect-error the body is required
    await client.request("COPY", "/resources/{id}", { params });
    // @ts-expect-error `destination` is required
    await client.request("COPY", "/resources/{id}", { params, body: {} });
    // @ts-expect-error the path based client only has the standard methods
    void wrapAsPathBasedClient<paths>(client)["/resources/{id}"].ADDITIONALOPERATIONS;
  });
});
