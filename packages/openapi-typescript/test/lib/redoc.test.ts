import { createConfig } from "@redocly/openapi-core";
import openapiTS from "../../src/index.js";

/** Create a schema with a single component */
function createSchema(schema: any) {
  return {
    openapi: "3.0.0",
    info: { title: "test", version: "1.0" },
    paths: {},
    components: { schemas: { A: schema } },
  };
}

/** Create a Redocly config that records requests rather than sending them */
async function mockFetch(respond: (url: string) => Response = () => Response.json({ type: "string" })) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const redocly = await createConfig({
    resolve: {
      http: {
        headers: [{ matches: "https://*.corp.example/**", name: "X-API-KEY", value: "key", envVariable: undefined }],
      },
    },
  });
  redocly.resolve.http.customFetch = async (url: string, { headers }: { headers: Record<string, string> }) => {
    requests.push({ url, headers });
    return respond(url);
  };
  return { redocly, requests };
}

describe("resolve.http.headers", () => {
  test("are sent to a matching host", async () => {
    const { redocly, requests } = await mockFetch();
    await openapiTS(createSchema({ $ref: "https://api.corp.example/a.json" }), { redocly });
    expect(requests.map(({ headers }) => headers)).toContainEqual({ "X-API-KEY": "key" });
  });

  test.each(["?", "#", "\\"])("are not sent when %j ends the host before the match", async (char) => {
    const { redocly, requests } = await mockFetch();
    await openapiTS(createSchema({ $ref: `https://other.example${char}.corp.example/a.json` }), {
      redocly,
      silent: true,
    }).catch(() => {});
    expect(requests).not.toHaveLength(0);
    for (const { url, headers } of requests) {
      expect(new URL(url).hostname).toBe("other.example");
      expect(headers).toEqual({});
    }
  });
});
