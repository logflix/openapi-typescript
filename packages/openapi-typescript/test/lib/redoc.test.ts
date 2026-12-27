import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

describe("local $refs", () => {
  // parent/
  // ├── secret.yaml
  // └── project/  (refs in schemas without a file are resolved from here)
  //     ├── .env, notes.txt, type.yaml
  //     └── cwd/openapi.yaml
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-ts-refs-"));
  const cwd = path.join(parent, "project", "cwd");
  const root = pathToFileURL(path.join(cwd, "openapi.yaml"));

  beforeAll(() => {
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(parent, "secret.yaml"), "type: string\ndescription: file content");
    fs.writeFileSync(path.join(parent, "secret.txt"), "file content");
    fs.writeFileSync(path.join(parent, "project", ".env"), "file content");
    fs.writeFileSync(path.join(parent, "project", "notes.txt"), "file content");
    fs.writeFileSync(path.join(parent, "project", "type.yaml"), "type: string\ndescription: file content");
    fs.writeFileSync(path.join(cwd, "notes.md"), "file content");
    fs.writeFileSync(path.join(cwd, ".env"), "file content");
  });

  afterAll(() => {
    fs.rmSync(parent, { recursive: true, force: true });
  });

  const text = ($ref: string) => ({ type: "string", description: { $ref } });

  test("a schema without a file can reference YAML and JSON", async () => {
    expect(astToString(await openapiTS(createSchema({ $ref: "./type.yaml" }), { cwd }))).toContain("file content");
  });

  test.each([
    ["absolute path", { $ref: path.join(parent, "secret.yaml") }],
    ["file URL", { $ref: pathToFileURL(path.join(parent, "secret.yaml")).href }],
    ["parent folder", { $ref: "../secret.yaml" }],
    ["text file", text("./notes.txt")],
    ["hidden file", text("./.env")],
  ])("a schema without a file can’t reference: %s", async (_, schema) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(openapiTS(createSchema(schema), { cwd })).rejects.toThrow("isn’t allowed");
    await expect(openapiTS(JSON.stringify(createSchema(schema)), { cwd })).rejects.toThrow("isn’t allowed");
  });

  test.each([
    ["YAML in a parent folder", { $ref: "../../secret.yaml" }],
    ["text next to it", text("./notes.md")],
  ])("a local file can reference: %s", async (_, schema) => {
    fs.writeFileSync(root, JSON.stringify(createSchema(schema)));
    expect(astToString(await openapiTS(root))).toContain("file content");
  });

  test.each([
    ["text in a parent folder", text("../../secret.txt")],
    ["hidden text file", text("./.env")],
  ])("a local file can’t reference: %s", async (_, schema) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fs.writeFileSync(root, JSON.stringify(createSchema(schema)));
    await expect(openapiTS(root)).rejects.toThrow("isn’t allowed");
  });
});

describe("remote $refs", () => {
  const internal = ["http://127.0.0.1/a.json", "http://[::ffff:10.0.0.1]/a.json", "http://169.254.169.254/a.json"];

  test.each(internal)("a schema without a file can’t reference %s", async ($ref) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { redocly, requests } = await mockFetch();
    await expect(openapiTS(createSchema({ $ref }), { redocly })).rejects.toThrow("isn’t allowed");
    expect(requests).toEqual([]);
  });

  test("a public schema can’t reference or redirect to an internal address", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { redocly, requests } = await mockFetch((url) =>
      url.endsWith("root.json")
        ? Response.json(createSchema({ $ref: "/redirect.json" }))
        : new Response(null, { status: 302, headers: { Location: internal[0] } }),
    );
    await expect(openapiTS(new URL("https://192.0.2.1/root.json"), { redocly })).rejects.toThrow("isn’t allowed");
    expect(requests.map(({ url }) => url)).not.toContain(internal[0]);
  });

  test("an internal schema and a local file can reference internal addresses", async () => {
    const { redocly } = await mockFetch((url) =>
      Response.json(url.endsWith("root.json") ? createSchema({ $ref: "http://10.0.0.1/a.json" }) : { type: "string" }),
    );
    expect(astToString(await openapiTS(new URL("http://127.0.0.1/root.json"), { redocly }))).toContain("a: string");

    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "openapi-ts-refs-")), "openapi.json");
    try {
      fs.writeFileSync(file, JSON.stringify(createSchema({ $ref: internal[0] })));
      expect(astToString(await openapiTS(pathToFileURL(file), { redocly }))).toContain("a: string");
      fs.writeFileSync(file, JSON.stringify(createSchema({ $ref: internal[2] })));
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(openapiTS(pathToFileURL(file), { redocly })).rejects.toThrow("isn’t allowed");
    } finally {
      fs.rmSync(path.dirname(file), { recursive: true, force: true });
    }
  });
});
