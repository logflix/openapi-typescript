import type { OpenAPITSOptions, SchemaObject } from "../src/index.js";
import { generate, getTypeErrors } from "./test-helpers.js";

/** Generate the types of these schemas, and check that the code below them (that uses `Schemas`) has no type errors */
async function check(schemas: Record<string, SchemaObject>, code: string, options?: OpenAPITSOptions) {
  const result = await generate({ components: { schemas } }, options);
  expect(getTypeErrors(`${result}\ntype Schemas = components["schemas"];\n${code}`)).toEqual([]);
  return result;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, unknown>) => ({ type: "object", properties }) as SchemaObject;
const string = { type: "string" } as SchemaObject;
const Email = { ...object({ address: string }), required: ["address"] } as SchemaObject;
const Phone = { ...object({ number: string }), required: ["number"] } as SchemaObject;
const Empty = { type: "object" } as SchemaObject;

describe("anyOf next to properties", () => {
  test("applies the properties to all variants", async () => {
    await check(
      {
        Email,
        Phone,
        Contact: { ...object({ name: string }), required: ["name"], anyOf: [ref("Email"), ref("Phone")] },
      },
      `
const contact: Schemas["Contact"] = { name: "", address: "" };
// @ts-expect-error name is required
const noName: Schemas["Contact"] = { address: "" };
// @ts-expect-error address or number is required
const onlyName: Schemas["Contact"] = { name: "" };`,
    );
  });

  test("accepts boolean schemas", async () => {
    await check(
      { Phone, Contact: { ...object({ name: string }), anyOf: [true, ref("Phone")] } as unknown as SchemaObject },
      `const contact: Schemas["Contact"] = { name: "" };`,
    );
  });

  test("keeps the properties if the variants only have required", async () => {
    await check(
      {
        Contact: {
          ...object({ email: string, phone: string }),
          anyOf: [{ required: ["email"] }, { type: "object", required: ["phone"] }],
        } as SchemaObject,
      },
      `
const contact: Schemas["Contact"] = { phone: "" };
// @ts-expect-error email is a string
const wrong: Schemas["Contact"] = { email: 1 };`,
    );
  });
});

test.each(["anyOf", "oneOf"])("%s next to a list of types", async (key) => {
  await check(
    {
      Email,
      Phone,
      Contact: { type: ["object", "null"], [key]: [ref("Email"), ref("Phone")] } as unknown as SchemaObject,
      Name: { type: ["object", "string", "null"], [key]: [ref("Email"), string] } as unknown as SchemaObject,
    },
    `
const contacts: Schemas["Contact"][] = [{ address: "" }, { number: "" }, null];
const names: Schemas["Name"][] = [{ address: "" }, "", null];
// @ts-expect-error address or number is required
const empty: Schemas["Contact"] = {};`,
  );
});

describe("allOf with an empty object", () => {
  test("ignores it", async () => {
    await check(
      {
        Empty,
        Closed: { type: "object", additionalProperties: false },
        Test: { allOf: [ref("Empty"), Empty, ref("Closed"), object({ foo: string })] } as SchemaObject,
        Next: { ...object({ foo: string }), allOf: [ref("Empty")] },
        Union: { allOf: [ref("Empty")], oneOf: [ref("Email"), ref("Phone")] } as unknown as SchemaObject,
        Email,
        Phone,
      },
      `
const test: Schemas["Test"] = { foo: "" };
const next: Schemas["Next"] = { foo: "" };
const union: Schemas["Union"] = { address: "" };`,
    );
  });

  test("keeps it if there is nothing else", async () => {
    const result = await check({ Empty, Test: { allOf: [ref("Empty")] } as SchemaObject }, "");
    expect(result).toContain('Test: components["schemas"]["Empty"];');
  });
});

describe("tuples", () => {
  test("options > arrayLength: has between minItems and maxItems items", async () => {
    const result = await check(
      {
        OneToTwo: { type: "array", items: string, minItems: 1, maxItems: 2 },
        TwoToThree: { type: "array", items: string, minItems: 2, maxItems: 3 },
      } as Record<string, SchemaObject>,
      `
const one: Schemas["OneToTwo"] = [""];
const three: Schemas["TwoToThree"] = ["", "", ""];
// @ts-expect-error too short
const zero: Schemas["OneToTwo"] = [];
// @ts-expect-error too short
const short: Schemas["TwoToThree"] = [""];`,
      { arrayLength: true },
    );
    expect(result).toContain(`OneToTwo: [
            string
        ] | [
            string,
            string
        ];`);
  });

  test.each([false, true])("prefixItems with items (arrayLength: %s)", async (arrayLength) => {
    const prefixItems = [string, { type: "number" }];
    await check(
      {
        Open: { type: "array", prefixItems, items: { type: "boolean" }, minItems: 2 },
        Any: { type: "array", prefixItems, items: true },
        Closed: { type: "array", prefixItems, items: false },
        Full: { type: "array", prefixItems, items: { type: "boolean" }, minItems: 2, maxItems: 2 },
        Unknown: { type: "array", prefixItems },
      } as unknown as Record<string, SchemaObject>,
      `
const open: Schemas["Open"] = ["", 1, true, false];
const any: Schemas["Any"] = ["", 1, {}];
const closed: Schemas["Closed"] = ["", 1] satisfies Schemas["Full"] satisfies Schemas["Unknown"];
const length: 2 = closed.length;
const fullLength: Schemas["Full"]["length"] = 2 satisfies Schemas["Unknown"]["length"];
// @ts-expect-error more items must be booleans
const wrong: Schemas["Open"] = ["", 1, ""];`,
      { arrayLength },
    );
  });
});

test("$defs aren’t required", async () => {
  await check(
    {
      User: {
        ...object({ name: ref("User/$defs/name") }),
        $defs: { name: string, nested: { type: "object", $defs: { id: string } } },
      },
      Id: object({ id: ref("User/$defs/nested/$defs/id") }),
    } as unknown as Record<string, SchemaObject>,
    `
const user: Schemas["User"] = { name: "" };
const id: Schemas["Id"] = { id: "" };
// @ts-expect-error name is a string
const wrongUser: Schemas["User"] = { name: 1 };
// @ts-expect-error id is a string
const wrongId: Schemas["Id"] = { id: 1 };`,
  );
});

describe("options > enum: null", () => {
  test.each([
    { type: ["string", "null"], enum: ["a", "b", null] },
    { type: "string", nullable: true, enum: ["a", "b", null] },
    { type: ["string", "null"], enum: ["a", "b"] },
    { type: "string", nullable: true, enum: ["a", "b"] },
  ])("%o", async (Status) => {
    const result = await check(
      { Status: Status as SchemaObject },
      `
const status: Schemas["Status"][] = [Status.a, null];`,
      { enum: true },
    );
    expect(result).toContain(`export enum Status {
    a = "a",
    b = "b"
}`);
  });

  test("only null", async () => {
    const result = await check({ Status: { type: "null", enum: [null] } as SchemaObject }, "", { enum: true });
    expect(result).toContain("Status: null;");
  });
});

describe("readOnly and writeOnly of a referenced schema", () => {
  const schemas = {
    Status: { ...string, readOnly: true },
    Password: { ...string, writeOnly: true },
    User: object({ status: ref("Status"), password: ref("Password") }),
  };

  test("are used for the property", async () => {
    expect(await check(schemas, "")).toContain('readonly status?: components["schemas"]["Status"];');
  });

  test("options > readWriteMarkers", async () => {
    const result = await check(schemas, "", { readWriteMarkers: true });
    expect(result).toContain('status?: $Read<components["schemas"]["Status"]>;');
    expect(result).toContain('password?: $Write<components["schemas"]["Password"]>;');
  });
});
