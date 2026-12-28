import { astToString } from "../../src/lib/ts.js";
import transformParameterObject from "../../src/transform/parameter-object.js";
import { transformParametersArray } from "../../src/transform/parameters-array.js";
import type { ParameterObject } from "../../src/types.js";
import { DEFAULT_CTX } from "../test-helpers.js";

describe("in: querystring (3.2)", () => {
  const path = "#/paths/~1search/get";
  const parameter: ParameterObject = {
    name: "filters",
    in: "querystring",
    description: "Filters",
    content: {
      "application/x-www-form-urlencoded": {
        schema: { type: "object", properties: { tag: { type: "string" } } },
      },
    },
  };

  test("is the type of its content", () => {
    expect(astToString(transformParametersArray([parameter], { path, ctx: DEFAULT_CTX }))).toBe(`parameters: {
    query?: never;
    header?: never;
    path?: never;
    cookie?: never;
    /** @description Filters */
    querystring?: {
        tag?: string;
    };
};
`);
  });

  test("required, $ref and immutable", () => {
    const ctx = { ...DEFAULT_CTX, immutable: true, resolve: () => ({ ...parameter, required: true }) as any };
    const result = astToString(transformParametersArray([{ $ref: "#/components/parameters/Filters" }], { path, ctx }));
    expect(result).toContain('    readonly querystring: components["parameters"]["Filters"];\n');
  });

  test("options > excludeDeprecated: true", () => {
    const ctx = { ...DEFAULT_CTX, excludeDeprecated: true };
    const result = astToString(transformParametersArray([{ ...parameter, deprecated: true }], { path, ctx }));
    expect(result).not.toContain("querystring");
  });

  test("the content of other params is still a string", () => {
    const type = transformParameterObject({ ...parameter, in: "query" }, { path, ctx: DEFAULT_CTX });
    expect(astToString(type).trim()).toBe("string");
  });
});
