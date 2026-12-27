import { once } from "node:events";
import { createServer } from "node:http";
import { Agent, fetch, Request } from "undici";
import { expect, test } from "vitest";
import createClient from "../../src/index.js";

test("requestInitExt", async () => {
  const server = createServer((_req, res) => res.end("bar"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  // the hostname only resolves through this dispatcher, so the request fails unless it’s passed to fetch
  const dispatcher = new Agent({
    connect: {
      lookup: (_hostname, { all }, callback) =>
        all ? callback(null, [{ address: "127.0.0.1", family: 4 }]) : callback(null, "127.0.0.1", 4),
    },
  });

  try {
    const client = createClient({
      baseUrl: `http://openapi-fetch.invalid:${server.address().port}`,
      // a dispatcher only works with the fetch of its own undici major, which may differ from the one bundled with Node.js
      fetch,
      Request,
      requestInitExt: { dispatcher },
    });
    const { data, response } = await client.GET("/v1/foo", { parseAs: "text" });
    expect(response.ok).toBe(true);
    expect(data).toBe("bar");
  } finally {
    await dispatcher.close();
    server.close();
  }
});
