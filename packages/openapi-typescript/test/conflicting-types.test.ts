import openapiTS, {
  astToString,
  type OpenAPI3,
  type OpenAPITSOptions,
  type PathsObject,
  type SchemaObject,
} from "../src/index.js";
import { getTypeErrors } from "./type-errors.js";

async function generate(schema: Partial<OpenAPI3>, options?: OpenAPITSOptions) {
  return astToString(
    await openapiTS(
      { openapi: "3.1.0", info: { title: "Test", version: "1.0" }, ...schema },
      { silent: true, ...options },
    ),
  );
}

/** Type that is only equal to itself */
const EQUAL = `
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;`;

describe("options > pathParamsAsTypes: paths that match other paths", () => {
  function paths(params: Record<string, string>): PathsObject {
    return Object.fromEntries(
      Object.entries(params).map(([url, type]) => [
        url,
        {
          parameters: Array.from(url.matchAll(/\{([^}]+)\}/g), ([, name]) => ({
            in: "path" as const,
            name,
            required: true,
            schema: { type: type as "string" },
          })),
          // different types, so that they conflict
          get: { responses: { 200: { description: url } }, operationId: `get ${url}` },
        },
      ]),
    );
  }

  test("nested paths", async () => {
    const result = await generate(
      { paths: paths({ "/users": "", "/users/{id}": "string", "/users/{id}/pets": "string", "/users/me": "" }) },
      { pathParamsAsTypes: true },
    );
    expect(result).toContain("export type paths = {");
    expect(
      getTypeErrors(`${result}${EQUAL}
type Get<T extends keyof paths> = paths[T]["get"];
const user: Equal<Get<"/users/1">, operations["get /users/{id}"]> = true;
const me: Equal<Get<"/users/me">, operations["get /users/me"]> = true;
const users: Equal<Get<"/users">, operations["get /users"]> = true;
const pets = {} as Get<"/users/1/pets"> satisfies operations["get /users/{id}/pets"];
const url = "/users/{id}" as \`/users/\${string}\` satisfies keyof paths;`),
    ).toEqual([]);
  });

  test("paths that only differ in the names of params", async () => {
    const result = await generate(
      { paths: paths({ "/users/{id}": "string", "/users/{name}": "string" }) },
      { pathParamsAsTypes: true },
    );
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("number params", async () => {
    const result = await generate(
      { paths: paths({ "/users/{id}": "integer", "/users/{name}": "string", "/users/{id}/{index}": "integer" }) },
      { pathParamsAsTypes: true },
    );
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("boolean params", async () => {
    const result = await generate(
      {
        paths: paths({
          "/active/{active}": "boolean",
          "/{a}/{b}": "boolean",
          "/active/true": "",
          "/{active}/{name}/x": "boolean",
        }),
      },
      { pathParamsAsTypes: true },
    );
    expect(
      getTypeErrors(`${result}${EQUAL}
const active: Equal<paths["/active/false"]["get"], operations["get /active/{active}"]> = true;
const both: Equal<paths["/true/false"]["get"], operations["get /{a}/{b}"]> = true;`),
    ).toEqual([]);
  });

  test("boolean params next to other params", async () => {
    const result = await generate(
      {
        paths: {
          "/{active}/{name}": {
            get: {
              parameters: [
                { in: "path", name: "active", required: true, schema: { type: "boolean" } },
                { in: "path", name: "name", required: true, schema: { type: "string" } },
              ],
              responses: { 200: { description: "OK" } },
            },
          },
        },
      },
      { pathParamsAsTypes: true },
    );
    expect(result).toContain("[path: `/${boolean}/${string}`]: {");
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("path items with $ref", async () => {
    const result = await generate(
      {
        paths: { ...paths({ "/users/{id}": "string" }), "/users/{id}/pets": { $ref: "#/components/pathItems/Pets" } },
        components: { pathItems: { Pets: { get: { responses: { 200: { description: "OK" } } } } } },
      },
      { pathParamsAsTypes: true },
    );
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("immutable", async () => {
    const result = await generate(
      { paths: paths({ "/users/{id}": "string", "/users/me": "" }) },
      { pathParamsAsTypes: true, immutable: true },
    );
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("paths without conflicts stay an interface", async () => {
    const result = await generate(
      { paths: paths({ "/users": "", "/users/{id}": "integer", "/users/me": "", "/users/{id}/pets": "integer" }) },
      { pathParamsAsTypes: true },
    );
    expect(result).toContain("export interface paths {");
    expect(getTypeErrors(result)).toEqual([]);
  });
});

describe("allOf with a parent that includes the schema in its own oneOf/anyOf", () => {
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const object = (properties: Record<string, SchemaObject>) => ({ type: "object" as const, properties });
  const string = { type: "string" as const };
  const discriminator = { propertyName: "type", mapping: { cat: ref("Cat").$ref, dog: ref("Dog").$ref } };
  const type = { type: "string" as const, enum: ["cat", "dog"] };
  const status = { type: "string" as const, enum: ["new", "old"] };

  test("with a discriminator", async () => {
    const result = await generate({
      components: {
        schemas: {
          Pet: { ...object({ type, name: string }), discriminator, oneOf: [ref("Cat"), ref("Dog")] },
          Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
          Dog: { type: "object", required: ["name"], allOf: [ref("Pet"), object({ bark: string })] },
        },
      },
    });
    expect(
      getTypeErrors(`${result}
type Schemas = components["schemas"];
const cat: Schemas["Cat"] = { type: "cat", name: "Tom", meow: "" };
const dog: Schemas["Dog"] = { type: "dog", name: "Rex", bark: "" };
function speak(pet: Schemas["Pet"]) { return pet.type === "cat" ? pet.meow : pet.bark; }
// @ts-expect-error name is required
const noName: Schemas["Dog"] = { type: "dog" };
// @ts-expect-error name is a string
const wrongName: Schemas["Cat"] = { type: "cat", name: 1 };`),
    ).toEqual([]);
  });

  test("without a discriminator", async () => {
    const result = await generate({
      components: {
        schemas: {
          Pet: { ...object({ name: string }), anyOf: [ref("Cat")] },
          Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
        },
      },
    });
    expect(result).toContain(`Cat: {
            name?: string;
        } & {
            meow?: string;
        };`);
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("through other schemas", async () => {
    const result = await generate({
      components: {
        schemas: {
          Animal: { ...object({ name: string }), oneOf: [ref("Pet"), { type: "object", allOf: [ref("Cat")] }] },
          Pet: { ...object({ owner: string }), allOf: [ref("Animal")], oneOf: [ref("Cat")] },
          Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
        },
      },
    });
    expect(
      getTypeErrors(`${result}
const cat: components["schemas"]["Cat"] = { name: "", owner: "", meow: "" };`),
    ).toEqual([]);
  });

  test("inline variants", async () => {
    const result = await generate({
      components: {
        schemas: {
          Pet: {
            ...object({ name: string }),
            oneOf: [{ type: "object", allOf: [ref("Pet"), object({ meow: string })] }],
          },
        },
      },
    });
    expect(getTypeErrors(result)).toEqual([]);
  });

  test.each<SchemaObject["type"]>(["object", ["object", "null"]])("parent without properties: %o", async (type) => {
    const result = await generate({
      components: {
        schemas: {
          Pet: { type, discriminator, oneOf: [ref("Cat"), ref("Dog")] } as SchemaObject,
          Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
          Dog: { type: "object", allOf: [ref("Pet"), object({ bark: string })] },
        },
      },
    });
    expect(
      getTypeErrors(`${result}
const cat: components["schemas"]["Cat"] = { type: "cat", meow: "" };`),
    ).toEqual([]);
  });

  test.each<OpenAPITSOptions>([{ enum: true }, { enumValues: true }, { enum: true, dedupeEnums: true }])(
    "enums of the parent are only declared once: %o",
    async (options) => {
      const result = await generate(
        {
          components: {
            schemas: {
              Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
              Pet: { ...object({ status }), oneOf: [ref("Cat")] },
            },
          },
        },
        options,
      );
      expect(result.match(/export (enum|const) /g)).toHaveLength(1);
      expect(getTypeErrors(result)).toEqual([]);
    },
  );

  test("the parent makes properties of its own parent required", async () => {
    const result = await generate({
      components: {
        schemas: {
          Cat: { type: "object", allOf: [ref("Pet"), object({ meow: string })] },
          Named: object({ name: string }),
          Pet: { type: "object", required: ["name"], allOf: [ref("Named")], oneOf: [ref("Cat")] },
        },
      },
    });
    expect(getTypeErrors(result)).toEqual([]);
  });
});
