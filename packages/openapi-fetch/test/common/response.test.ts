import { describe, expect, expectTypeOf, test } from "vitest";
import { type MethodError, type MethodResponse, ResponseError } from "../../src/index.js";
import { createObservedClient } from "../helpers.js";
import type { components, paths } from "./schemas/common.js";

type Resource = components["schemas"]["Resource"];
type Error = components["schemas"]["Error"];

describe("response", () => {
  describe("data", () => {
    const client = createObservedClient<paths>();

    test("valid path", async () => {
      expectTypeOf(await client.GET("/resources")).toEqualTypeOf<Resource[]>();
    });

    test("invalid path", async () => {
      // @ts-expect-error this should throw an error
      await client.GET("/not-a-real-path", {});
    });

    test("returns union for mismatched response", async () => {
      const data = await client.GET("/mismatched-response");
      expectTypeOf(data).toEqualTypeOf<Resource | Resource[]>();
      expectTypeOf(data).toEqualTypeOf<MethodResponse<typeof client, "get", "/mismatched-response">>();
    });

    describe("media union", () => {
      // ⚠️ Warning: DO NOT iterate over type tests! Deduplicating runtime tests
      // is good. But these do not test runtime.
      test("application/json", async () => {
        expectTypeOf(await client.GET("/media-json")).toEqualTypeOf<Resource[]>();
      });

      test("application/vnd.api+json", async () => {
        expectTypeOf(await client.GET("/media-vnd-json")).toEqualTypeOf<Resource[]>();
      });

      test("text/html", async () => {
        expectTypeOf(await client.GET("/media-text")).toEqualTypeOf<string>();
      });

      test("multiple", async () => {
        expectTypeOf(await client.GET("/media-multiple")).toEqualTypeOf<
          { foo: string } | { bar: string } | { baz: string } | string
        >();
      });
    });
  });

  describe("error", () => {
    test.each([404, 500] as const)("throws on %s", async (status) => {
      const response = Response.json({ code: status, message: "Oops" }, { status });
      const client = createObservedClient<paths>({}, async () => response);
      const error = await client.GET(`/error-${status}`).catch((error) => error);
      expect(error).toBeInstanceOf(ResponseError);
      expect(error).toMatchObject({
        name: "ResponseError",
        message: `/error-${status} responded with status ${status}`,
        schemaPath: `/error-${status}`,
        status,
        body: { code: status, message: "Oops" },
      });
      expect(error.response).toBe(response);
    });

    test("types", () => {
      type Client = ReturnType<typeof createObservedClient<paths>>;
      expectTypeOf<MethodError<Client, "get", "/error-default">>().toEqualTypeOf<Error>();
      expectTypeOf<MethodError<Client, "get", "/mismatched-errors">>().toEqualTypeOf<Error | undefined>();
      expectTypeOf<ResponseError["body"]>().toBeUnknown();
    });
  });

  describe("parseAs", () => {
    const client = createObservedClient<paths>({}, async () => Response.json({}));

    test("json with empty response", async () => {
      const client = createObservedClient<paths>({}, async () => new Response());
      const data = await client.GET("/empty-json", { parseAs: "json" });
      expectTypeOf(data).toBeUndefined();
      expect(data).toBe(undefined);
    });

    test("text", async () => {
      const data = await client.GET("/resources", { parseAs: "text" });
      expectTypeOf(data).toEqualTypeOf<string>();
      expect(data).toBe("{}");
    });

    test("arrayBuffer", async () => {
      const data = await client.GET("/resources", { parseAs: "arrayBuffer" });
      expectTypeOf(data).toEqualTypeOf<ArrayBuffer>();
      expect(data.byteLength).toBe("{}".length);
    });

    test("blob", async () => {
      const data = await client.GET("/resources", { parseAs: "blob" });
      expectTypeOf(data).toEqualTypeOf<Blob>();
      expect(data.constructor.name).toBe("Blob");
    });

    test("stream", async () => {
      const data = await client.GET("/resources", { parseAs: "stream" });
      expectTypeOf(data).toEqualTypeOf<Response["body"]>();
      expect(data).toBeInstanceOf(ReadableStream);
      const result = await data?.getReader().read();
      expect(result?.value?.length).toBe(2);
    });

    test("use the selected content", async () => {
      const client = createObservedClient<paths, "application/ld+json">({}, async () => Response.json({ bar: "bar" }));
      const data = await client.GET("/media-multiple", {
        headers: { Accept: "application/ld+json" },
      });
      expectTypeOf(data).toEqualTypeOf<{ bar: string }>();
    });
  });

  describe("chunked transfer with zero Content-Length", () => {
    test("does not treat chunked body with Content-Length: 0 as empty", async () => {
      const mock = [{ id: 1 }];
      const client = createObservedClient<paths>({}, async () =>
        Response.json(mock, {
          status: 200,
          headers: { "Content-Length": "0", "Transfer-Encoding": "chunked" },
        }),
      );

      await expect(client.GET("/resources")).resolves.toEqual(mock);
    });
  });
  describe("Content-Length: 0 without chunked", () => {
    test("treats as empty when not chunked", async () => {
      const client = createObservedClient<paths>({}, async () =>
        Response.json([{ id: 1 }], {
          status: 200,
          headers: { "Content-Length": "0" },
        }),
      );

      await expect(client.GET("/resources")).resolves.toBeUndefined();
    });
  });
});
