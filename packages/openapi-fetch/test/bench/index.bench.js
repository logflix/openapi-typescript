// The clients share one process here, which skews the comparison. compare.js measures the published numbers.
import { once } from "node:events";
import { createServer } from "node:http";
import axios from "axios";
import { createApiFetchClient } from "feature-fetch";
import { Fetcher } from "openapi-typescript-fetch";
import superagent from "superagent";
import { afterAll, beforeAll, test } from "vitest";
import createClient, { createPathBasedClient } from "../../dist/index.mjs";

const server = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "application/json" });
  response.end("{}");
});
let baseUrl;

beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server.listening) {
    server.close();
    await once(server, "close");
  }
});

test("setup", async ({ bench }) => {
  await bench.compare(
    bench("openapi-fetch", async () => {
      createClient({ baseUrl });
    }),

    bench("openapi-fetch (path based)", async () => {
      createPathBasedClient({ baseUrl });
    }),

    bench("openapi-typescript-fetch", async () => {
      const fetcher = Fetcher.for();
      fetcher.configure({
        baseUrl,
      });
      fetcher.path("/pet/findByStatus").method("get").create();
    }),

    bench("axios", async () => {
      axios.create({
        baseURL: baseUrl,
      });
    }),

    bench("feature-fetch", async () => {
      createApiFetchClient({ baseUrl });
    }),
  );
  // superagent: N/A
});

test("get (only URL)", async ({ bench }) => {
  const openapiFetch = createClient({ baseUrl });
  const openapiFetchPath = createPathBasedClient({ baseUrl });
  const openapiTSFetch = Fetcher.for();
  openapiTSFetch.configure({
    baseUrl,
  });
  const openapiTSFetchGET = openapiTSFetch.path("/url").method("get").create();
  const axiosInstance = axios.create({
    baseURL: baseUrl,
    proxy: false,
  });
  const featureFetch = createApiFetchClient({ baseUrl });

  await bench.compare(
    bench("openapi-fetch", async () => {
      await openapiFetch.GET("/url");
    }),

    bench("openapi-fetch (path based)", async () => {
      await openapiFetchPath["/url"].GET();
    }),

    bench("openapi-typescript-fetch", async () => {
      await openapiTSFetchGET();
    }),

    bench("axios", async () => {
      await axiosInstance.get("/url");
    }),

    bench("superagent", async () => {
      await superagent.get(`${baseUrl}/url`);
    }),

    bench("feature-fetch", async () => {
      await featureFetch.get("/url");
    }),
  );
});

test("get (headers)", async ({ bench }) => {
  const openapiFetch = createClient({
    baseUrl,
    headers: { "x-base-header": 123 },
  });
  const openapiFetchPath = createPathBasedClient({
    baseUrl,
    headers: { "x-base-header": 123 },
  });
  const openapiTSFetch = Fetcher.for();
  openapiTSFetch.configure({
    baseUrl,
    init: { headers: { "x-base-header": 123 } },
  });
  const openapiTSFetchGET = openapiTSFetch.path("/url").method("get").create();
  const axiosInstance = axios.create({
    baseURL: baseUrl,
    proxy: false,
  });
  const featureFetch = createApiFetchClient({
    baseUrl,
    headers: { "x-base-header": "123" },
  });

  await bench.compare(
    bench("openapi-fetch", async () => {
      await openapiFetch.GET("/url", {
        headers: { "x-header-1": 123, "x-header-2": 456 },
      });
    }),

    bench("openapi-fetch (path based)", async () => {
      await openapiFetchPath["/url"].GET({
        headers: { "x-header-1": 123, "x-header-2": 456 },
      });
    }),

    bench("openapi-typescript-fetch", async () => {
      await openapiTSFetchGET(null, {
        headers: { "x-header-1": 123, "x-header-2": 456 },
      });
    }),

    bench("axios", async () => {
      await axiosInstance.get("/url", {
        headers: { "x-header-1": 123, "x-header-2": 456 },
      });
    }),

    bench("superagent", async () => {
      await superagent.get(`${baseUrl}/url`).set("x-header-1", 123).set("x-header-2", 456);
    }),

    bench("feature-fetch", async () => {
      await featureFetch.get("/url", {
        headers: { "x-header-1": "123", "x-header-2": "456" },
      });
    }),
  );
});
