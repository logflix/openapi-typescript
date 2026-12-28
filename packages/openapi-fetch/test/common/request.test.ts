import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import * as undici from "undici";
import { describe, expect, test, vi } from "vitest";
import createClient, { type BodySerializer, type ClientOptions, type FetchOptions } from "../../src/index.js";
import { createObservedClient, headersToObj } from "../helpers.js";
import type { components, paths } from "./schemas/common.js";

type Resource = components["schemas"]["Resource"];

const resource1: Resource = { id: 123 };
const resource2: Resource = { id: 456 };
const resource3: Resource = { id: 789 };

// The way to allow custom properties, like the ones that some frameworks add to fetch()
declare global {
  interface RequestInit {
    customProperty?: string;
  }
}

describe("request", () => {
  describe("headers", () => {
    test("default headers are preserved", async () => {
      let headers = new Headers();
      const client = createObservedClient<paths>({ headers: { foo: "bar" } }, async (req) => {
        headers = req.headers;
        return Response.json([resource1, resource2, resource3]);
      });
      await client.GET("/resources");
      expect(headersToObj(headers)).toEqual({ foo: "bar" });
    });

    test("default headers can be overridden", async () => {
      let headers = new Headers();
      const client = createObservedClient<paths>(
        {
          headers: {
            foo: "bar",
            bar: "baz",
            baz: "bat",
            box: "cat",
          },
        },
        async (req) => {
          headers = req.headers;
          return Response.json([resource1, resource2, resource3]);
        },
      );
      await client.GET("/resources", {
        headers: {
          foo: "",
          bar: 0,
          baz: undefined, // keeps original
          box: false,
        },
      });
      expect(headersToObj(headers)).toEqual({ foo: "", bar: "0", baz: "bat", box: "false" });
    });

    test('default headers are unset with "null"', async () => {
      let headers = new Headers();
      const client = createObservedClient<paths>({ headers: { foo: "bar", bar: "baz" } }, async (req) => {
        headers = req.headers;
        return Response.json([resource1, resource2, resource3]);
      });
      await client.GET("/resources", { headers: { foo: null } });
      expect(headersToObj(headers)).toEqual({
        // "foo" removed!
        bar: "baz",
      });
    });

    test("arbitrary headers are allowed on any request", async () => {
      let headers = new Headers();
      const client = createObservedClient<paths>({}, async (req) => {
        headers = req.headers;
        return Response.json([resource1, resource2, resource3]);
      });
      await client.GET("/resources", {
        headers: {
          foo: "bar",
          bar: 123,
          baz: true,
        },
      });
      expect(headersToObj(headers)).toEqual({ foo: "bar", bar: "123", baz: "true" });
    });

    test("supports arrays", async () => {
      let headers = new Headers();
      const client = createObservedClient<paths>({}, async (req) => {
        headers = req.headers;
        return Response.json([resource1, resource2, resource3]);
      });

      const list = ["one", "two", "three"];

      await client.GET("/resources", { headers: { list } });

      expect(headers.get("list")).toEqual(list.join(", "));
    });
  });

  describe("request body", () => {
    const BODY_ACCEPTING_METHODS = [["PUT"], ["POST"], ["DELETE"], ["OPTIONS"], ["PATCH"]] as const;
    const ALL_METHODS = [...BODY_ACCEPTING_METHODS, ["GET"], ["HEAD"]] as const;

    async function fireRequestAndGetBodyInformation(options: {
      bodySerializer?: BodySerializer<unknown>;
      method: (typeof ALL_METHODS)[number][number];
      fetchOptions: FetchOptions<any>;
    }) {
      let actualRequest = new Request("https://fakeurl.example");
      const client = createObservedClient<any>({ bodySerializer: options.bodySerializer }, async (req) => {
        actualRequest = req.clone();
        return Response.json([]);
      });
      await client[options.method]("/blogposts-optional", options.fetchOptions as any);
      const bodyText = await actualRequest.text();
      return { bodyUsed: actualRequest.bodyUsed, bodyText };
    }

    test.each(ALL_METHODS)("missing body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {},
      });

      expect(bodyUsed).toBe(false);
      expect(bodyText).toBe("");
      expect(bodySerializer).not.toBeCalled();
    });

    test.each(ALL_METHODS)("missing body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({ method, fetchOptions: {} });

      expect(bodyUsed).toBe(false);
      expect(bodyText).toBe("");
    });

    test.each(ALL_METHODS)("`undefined` body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {
          body: undefined,
        },
      });

      expect(bodyUsed).toBe(false);
      expect(bodyText).toBe("");
      expect(bodySerializer).not.toBeCalled();
    });

    test.each(ALL_METHODS)("`undefined` body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method,
        fetchOptions: {
          body: undefined,
        },
      });

      expect(bodyUsed).toBe(false);
      expect(bodyText).toBe("");
    });

    test.each(BODY_ACCEPTING_METHODS)("`null` body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {
          body: null,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("Serialized: null");
      expect(bodySerializer).toBeCalled();
    });

    test.each(BODY_ACCEPTING_METHODS)("`null` body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method,
        fetchOptions: {
          body: null,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("null");
    });

    test.each(BODY_ACCEPTING_METHODS)("`false` body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {
          body: false,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("Serialized: false");
      expect(bodySerializer).toBeCalled();
    });

    test.each(BODY_ACCEPTING_METHODS)("`false` body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method,
        fetchOptions: {
          body: false,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("false");
    });

    test.each(BODY_ACCEPTING_METHODS)("`''` body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {
          body: "",
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe('Serialized: ""');
      expect(bodySerializer).toBeCalled();
    });

    test.each(BODY_ACCEPTING_METHODS)("`''` body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method,
        fetchOptions: {
          body: "",
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe('""');
    });

    test.each(BODY_ACCEPTING_METHODS)("`0` body (with body serializer) - %s", async (method) => {
      const bodySerializer = vi.fn((body) => `Serialized: ${JSON.stringify(body)}`);
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        bodySerializer,
        method,
        fetchOptions: {
          body: 0,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("Serialized: 0");
      expect(bodySerializer).toBeCalled();
    });

    test.each(BODY_ACCEPTING_METHODS)("`0` body (without body serializer) - %s", async (method) => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method,
        fetchOptions: {
          body: 0,
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("0");
    });

    test("`application/x-www-form-urlencoded` body", async () => {
      const { bodyUsed, bodyText } = await fireRequestAndGetBodyInformation({
        method: "POST",
        fetchOptions: {
          body: { key1: "value1", key2: "value2" },
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        },
      });

      expect(bodyUsed).toBe(true);
      expect(bodyText).toBe("key1=value1&key2=value2");
    });

    test.each([
      ["text/plain", "Hello"],
      ["text/plain;charset=UTF-8", "Hello"],
      ["application/xml", "Hello"],
      ["application/json", '"Hello"'],
      ["application/vnd.api+json", '"Hello"'],
      ["Application/JSON", '"Hello"'],
      [undefined, '"Hello"'],
    ])("string body with Content-Type %s", async (contentType, expected) => {
      const { bodyText } = await fireRequestAndGetBodyInformation({
        method: "POST",
        fetchOptions: { body: "Hello", headers: { "Content-Type": contentType } },
      });

      expect(bodyText).toBe(expected);
    });

    test("custom `bodySerializer` gets only the headers set by the user", async () => {
      const bodySerializer = vi.fn((_body: unknown, _headers?: any) => "body");
      let contentType: string | null = null;
      const client = createObservedClient<any>({ headers: { "x-base": "1" } }, async (req) => {
        contentType = req.headers.get("Content-Type");
        return Response.json({});
      });
      await client.POST("/resources", { body: {}, bodySerializer, headers: { "x-request": "2" } });

      expect([...bodySerializer.mock.calls[0]![1]]).toEqual([
        ["x-base", "1"],
        ["x-request", "2"],
      ]);
      expect(contentType).toBe("application/json");
    });

    test("`Content-Type` is not set if `bodySerializer` returns undefined", async () => {
      let contentType: string | null = "";
      const client = createObservedClient<any>({}, async (req) => {
        contentType = req.headers.get("Content-Type");
        return Response.json({});
      });
      await client.POST("/resources", { body: {}, bodySerializer: () => undefined });

      expect(contentType).toBeNull();
    });
  });

  test("cookie header is preserved", async () => {
    let headers = new Headers();
    const client = createObservedClient<paths>({}, async (req) => {
      headers = req.headers;
      return Response.json({});
    });
    await client.GET("/resources", {
      credentials: "include",
      headers: {
        Cookie: "session=1234",
      },
    });
    expect(headers.get("cookie")).toEqual("session=1234");
  });

  test("uses provided Request class", async () => {
    // sanity check to make sure the provided fetch function is actually called
    expect.assertions(1);

    class SpecialRequestImplementation extends Request {}

    const specialFetch = async (input: Request) => {
      // make sure that the request is actually an instance of the custom request we provided
      expect(input).instanceOf(SpecialRequestImplementation);
      return Promise.resolve(Response.json({ hello: "world" }));
    };

    const client = createClient<paths>({
      baseUrl: "https://fakeurl.example",
      fetch: specialFetch,
      Request: SpecialRequestImplementation,
    });

    await client.GET("/resources");
  });

  test("Can use custom Request class", async () => {
    // sanity check to make sure the provided fetch function is actually called
    expect.assertions(1);

    class SpecialRequestImplementation extends Request {}

    const customFetch = async (input: Request) => {
      // make sure that the request is actually an instance of the custom request we provided
      expect(input).instanceOf(SpecialRequestImplementation);
      return Promise.resolve(Response.json({ hello: "world" }));
    };

    const client = createClient<paths>({
      baseUrl: "https://fakeurl.example",
      fetch: customFetch,
    });

    await client.GET("/resources", { Request: SpecialRequestImplementation });
  });

  test("works with undici", async () => {
    const server = createServer((_req, res) => res.end(JSON.stringify([resource1]))).listen(0);
    await once(server, "listening");
    try {
      const baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
      const client = createClient<paths>({ baseUrl, fetch: undici.fetch, Request: undici.Request });
      await expect(client.GET("/resources")).resolves.toEqual([resource1]);
    } finally {
      server.close();
    }

    // @ts-expect-error the fetch of undici doesn’t accept the global Request
    createClient<paths>({ fetch: undici.fetch });
    // @ts-expect-error the global fetch doesn’t accept the Request of undici
    createClient<paths>({ Request: undici.Request });
    createClient<paths>({
      // @ts-expect-error inline functions still get the type of the global Request
      fetch: (request) => fetch(request.notAProperty),
    });
  });

  test("passes the schema path and params to a custom fetch", async () => {
    const customFetch = vi.fn<NonNullable<ClientOptions["fetch"]>>(async () => Response.json({}));
    const client = createClient<paths>({ baseUrl: "https://fakeurl.example", fetch: customFetch });
    const params = { path: { id: 1 } };

    await client.GET("/resources/{id}", { params });
    expect(customFetch).toHaveBeenLastCalledWith(expect.any(Request), undefined, {
      schemaPath: "/resources/{id}",
      params,
    });

    await client.GET("/resources");
    expect(customFetch).toHaveBeenLastCalledWith(expect.any(Request), undefined, {
      schemaPath: "/resources",
      params: {},
    });
  });

  test("can attach custom properties to request", async () => {
    function createCustomFetch(data: any) {
      const response = {
        clone: () => ({ ...response }),
        headers: new Headers(),
        json: async () => data,
        text: async () => JSON.stringify(data),
        status: 200,
        ok: true,
      } as Response;
      return async (input: Request) => {
        expect(input).toHaveProperty("customProperty", "value");
        return Promise.resolve(response);
      };
    }

    const customFetch = createCustomFetch({});
    const client = createClient<paths>({ baseUrl: "https://fakeurl.example", fetch: customFetch });
    await client.GET("/resources", {
      customProperty: "value",
    });
  });
});
