import { astToString } from "../../src/lib/ts.js";
import transformMediaTypeObject from "../../src/transform/media-type-object.js";
import type { GlobalContext, MediaTypeObject, SchemaObject } from "../../src/types.js";
import { DEFAULT_CTX } from "../test-helpers.js";

function transform(mediaType: MediaTypeObject, ctx: Partial<GlobalContext> = {}) {
  return astToString(
    transformMediaTypeObject(mediaType, {
      path: "#/paths/~1events/get/responses/200/content/text~1event-stream",
      ctx: { ...DEFAULT_CTX, ...ctx },
    }),
  ).trim();
}

describe("transformMediaTypeObject", () => {
  test("no schema", () => {
    expect(transform({})).toBe("unknown");
  });

  describe("itemSchema (3.2)", () => {
    const itemSchema = {
      oneOf: [{ $ref: "#/components/schemas/Message" }, { $ref: "#/components/schemas/Done" }],
    } as SchemaObject;

    test("is an array of the items", () => {
      expect(transform({ itemSchema })).toBe(`(components["schemas"]["Message"] | components["schemas"]["Done"])[]`);
    });

    test("options > immutable: true", () => {
      expect(transform({ itemSchema: { type: "string" } }, { immutable: true })).toBe("readonly string[]");
    });

    test("schema has priority, because it describes the whole content", () => {
      expect(
        transform({
          schema: { type: "array", prefixItems: [{ type: "string" }, { type: "number" }] },
          itemSchema: { type: ["string", "number"] },
        }),
      ).toBe(`[
    string,
    number
]`);
    });
  });
});
