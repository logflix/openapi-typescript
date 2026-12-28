import openapiTS, { astToString, type OpenAPI3, type OpenAPITSOptions } from "../src/index.js";
import { getTypeErrors } from "./type-errors.js";

async function generate(schema: Partial<OpenAPI3>, options?: OpenAPITSOptions) {
  return astToString(
    await openapiTS(
      { openapi: "3.1.0", info: { title: "Test", version: "1.0" }, ...schema },
      { silent: true, ...options },
    ),
  );
}

describe("names from the schema give valid TypeScript", () => {
  test("percent signs in property names", async () => {
    const result = await generate(
      {
        components: {
          schemas: {
            Discount: {
              type: "object",
              properties: {
                "25%": { type: "object", properties: { color: { type: "string" } } },
                "a%20b": { type: "string", enum: ["x"] },
              },
            },
            "100%": {
              type: "object",
              properties: { nested: { type: "object", properties: { a: { type: "string" } } } },
            },
            User: {
              type: "object",
              properties: { full: { $ref: "#/components/schemas/100%25" } },
            },
          },
        },
      },
      { enumValues: true },
    );
    expect(result).toContain('"25%"?: {');
    expect(result).toContain('full?: components["schemas"]["100%"];');
    expect(result).toContain('["Discount"]["a%20b"]');
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > enum: empty string", async () => {
    const result = await generate(
      { components: { schemas: { Type: { type: "string", enum: ["", "foo"] } } } },
      { enum: true },
    );
    expect(result).toContain(`export enum Type {
    "" = "",
    foo = "foo"
}`);
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > enum: values that only differ in special characters", async () => {
    const result = await generate(
      { components: { schemas: { Type: { type: "string", enum: ["a b", "a-b", "a_b_2", "a.b", "c", "c"] } } } },
      { enum: true },
    );
    expect(result).toContain(`export enum Type {
    a_b = "a b",
    a_b_3 = "a-b",
    a_b_2 = "a_b_2",
    a_b_4 = "a.b",
    c = "c"
}`);
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > enum: repeated x-enum-varnames without valid characters", async () => {
    const result = await generate(
      { components: { schemas: { Type: { type: "string", enum: ["a", "b"], "x-enum-varnames": ["", ""] } } } },
      { enum: true },
    );
    expect(result).toContain(`export enum Type {
    "" = "a",
    Value_2 = "b"
}`);
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > makePathsEnum: paths that only differ in params", async () => {
    const result = await generate(
      {
        paths: {
          "/block/{blockId}": { get: {} },
          "/block": { get: {} },
          "/{a}/x": { get: {} },
          "/{b-c}/x": { get: {} },
          "/user/{id}": { get: {} },
          "/a-b": { get: {} },
          "/ab": { get: {} },
        },
      },
      { makePathsEnum: true },
    );
    expect(result).toContain(`export enum ApiPaths {
    GetBlockBlockId = "/block/{blockId}",
    GetBlock = "/block",
    GetAX = "/{a}/x",
    GetBcX = "/{b-c}/x",
    GetUser = "/user/{id}",
    GetAb = "/a-b",
    GetAb_2 = "/ab"
}`);
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > rootTypesNoSchemaPrefix: names that start with a number", async () => {
    const result = await generate(
      {
        components: {
          schemas: { "200-content": { type: "string" }, "3D": { type: "object" }, "-": { type: "string" } },
        },
      },
      { rootTypes: true, rootTypesNoSchemaPrefix: true },
    );
    expect(result).toContain("export type Value200Content = components['schemas']['200-content'];");
    expect(result).toContain("export type Value3D = components['schemas']['3D'];");
    expect(result).toContain("export type Value = components['schemas']['-'];");
    expect(getTypeErrors(result)).toEqual([]);
  });

  test("options > enumValues + immutable: enums inside of arrays", async () => {
    const status = { type: "string" as const, enum: ["a", "b"] };
    const result = await generate(
      {
        components: {
          schemas: {
            Metadata: {
              type: "object",
              properties: {
                fields: { type: "array", items: { type: "object", properties: { name: status } } },
                list: { type: "array", items: status },
              },
            },
            List: { type: "array", items: status },
          },
        },
      },
      { enumValues: true, immutable: true },
    );
    expect(
      getTypeErrors(`${result}
const names: readonly ("a" | "b")[] = metadataFieldsNameValues;
const list: readonly ("a" | "b")[] = metadataListValues;
const topLevel: readonly ("a" | "b")[] = listValues;`),
    ).toEqual([]);
  });
});
