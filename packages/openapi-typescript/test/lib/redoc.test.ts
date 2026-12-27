import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { createConfig } from "@redocly/openapi-core";
import openapiTS, { astToString } from "../../src/index.js";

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

describe("redirects", () => {
  test.each([
    ["https://api.corp.example/b.json", { "X-API-KEY": "key" }],
    ["https://other.example/b.json", {}],
  ])("headers sent after a redirect to %s", async (Location, headers) => {
    const { redocly, requests } = await mockFetch((url) =>
      url === Location ? Response.json({ type: "string" }) : new Response(null, { status: 302, headers: { Location } }),
    );
    await openapiTS(createSchema({ $ref: "https://api.corp.example/a.json" }), { redocly });
    expect(requests.at(-1)).toEqual({ url: Location, headers });
  });
});

describe("local $refs", () => {
  // parent/
  // ├── secret.yaml
  // └── project/  (refs in schemas without a file are resolved from here)
  //     ├── type.yaml
  //     └── cwd/openapi.yaml
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-ts-refs-"));
  const cwd = path.join(parent, "project", "cwd");

  beforeAll(() => {
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(parent, "secret.yaml"), "type: string\ndescription: file content");
    fs.writeFileSync(path.join(parent, "project", "type.yaml"), "type: string\ndescription: file content");
  });

  afterAll(() => {
    fs.rmSync(parent, { recursive: true, force: true });
  });

  test("a schema without a file can reference files in its folder", async () => {
    expect(astToString(await openapiTS(createSchema({ $ref: "./type.yaml" }), { cwd }))).toContain("file content");
  });

  test.each([
    ["absolute path", path.join(parent, "secret.yaml")],
    ["file URL", pathToFileURL(path.join(parent, "secret.yaml")).href],
    ["parent folder", "../secret.yaml"],
  ])("a schema without a file can’t reference: %s", async (_, $ref) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(openapiTS(createSchema({ $ref }), { cwd })).rejects.toThrow("isn’t allowed");
    await expect(openapiTS(JSON.stringify(createSchema({ $ref })), { cwd })).rejects.toThrow("isn’t allowed");
  });

  test.each([
    ["Readable", (url: string) => Readable.from([url])],
    ["Buffer", (url: string) => Buffer.from(url)],
  ])("a URL in a %s is not loaded", async (_, createSource) => {
    const root = pathToFileURL(path.join(parent, "openapi.json"));
    fs.writeFileSync(root, JSON.stringify(createSchema({ $ref: "./secret.yaml" })));
    await expect(openapiTS(createSource(root.href), { cwd })).rejects.toThrow("Unsupported schema format");
  });

  test("a local file can reference files in a parent folder", async () => {
    const root = pathToFileURL(path.join(cwd, "openapi.yaml"));
    fs.writeFileSync(root, JSON.stringify(createSchema({ $ref: "../../secret.yaml" })));
    expect(astToString(await openapiTS(root))).toContain("file content");
  });
});
