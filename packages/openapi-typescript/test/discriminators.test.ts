import { fileURLToPath } from "node:url";
import openapiTS, { astToString, type OpenAPITSOptions } from "../src/index.js";
import { generate, getTypeErrors, type TestCase } from "./test-helpers.js";

describe("3.1 discriminators", () => {
  const tests: TestCase<any, OpenAPITSOptions>[] = [
    [
      "allOf > mapping",
      {
        given: {
          openapi: "3.1",
          info: { title: "test", version: "1.0" },
          components: {
            schemas: {
              Pet: {
                type: "object",
                required: ["petType"],
                properties: { petType: { type: "string" } },
                discriminator: {
                  propertyName: "petType",
                  mapping: {
                    dog: "#/components/schemas/Dog",
                    poodle: "#/components/schemas/Dog",
                  },
                },
              },
              Cat: {
                allOf: [{ $ref: "#/components/schemas/Pet" }],
              },
              Dog: {
                allOf: [
                  { $ref: "#/components/schemas/Pet" },
                  {
                    type: "object",
                    properties: { bark: { type: "string" } },
                  },
                ],
              },
              Lizard: {
                // mix of object + allOf
                type: "object",
                properties: {
                  lovesRocks: { type: "boolean" },
                },
                allOf: [{ $ref: "#/components/schemas/Pet" }],
              },
              LizardDog: {
                allOf: [{ $ref: "#/components/schemas/Dog" }, { $ref: "#/components/schemas/Lizard" }],
              },
              AnimalSighting: {
                oneOf: [
                  {
                    $ref: "#/components/schemas/Cat",
                  },
                  {
                    $ref: "#/components/schemas/Dog",
                  },
                  {
                    $ref: "#/components/schemas/Lizard",
                  },
                ],
              },
              Beast: {
                anyOf: [
                  {
                    $ref: "#/components/schemas/Cat",
                  },
                  {
                    $ref: "#/components/schemas/Dog",
                  },
                  {
                    $ref: "#/components/schemas/Lizard",
                  },
                ],
              },
            },
          },
        },
        want: `export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Pet: {
            petType: string;
        };
        Cat: {
            petType: "Cat";
        } & Omit<components["schemas"]["Pet"], "petType">;
        Dog: Omit<components["schemas"]["Pet"], "petType"> & {
            bark?: string;
        } & {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            petType: "dog" | "poodle";
        };
        Lizard: {
            petType: "Lizard";
            lovesRocks?: boolean;
        } & Omit<components["schemas"]["Pet"], "petType">;
        LizardDog: {
            petType: "LizardDog";
        } & (Omit<components["schemas"]["Dog"], "petType"> & Omit<components["schemas"]["Lizard"], "petType">);
        AnimalSighting: components["schemas"]["Cat"] | components["schemas"]["Dog"] | components["schemas"]["Lizard"];
        Beast: components["schemas"]["Cat"] | components["schemas"]["Dog"] | components["schemas"]["Lizard"];
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
        // options: DEFAULT_OPTIONS,
      },
    ],
    [
      "allOf > no mapping",
      {
        given: {
          openapi: "3.1",
          info: { title: "test", version: "1.0" },
          components: {
            schemas: {
              Pet: {
                type: "object",
                required: ["petType"],
                properties: { petType: { type: "string" } },
                discriminator: {
                  propertyName: "petType",
                },
              },
              Cat: {
                allOf: [{ $ref: "#/components/schemas/Pet" }],
              },
              Dog: {
                allOf: [
                  { $ref: "#/components/schemas/Pet" },
                  {
                    type: "object",
                    properties: { bark: { type: "string" } },
                  },
                ],
              },
              Lizard: {
                type: "object",
                properties: {
                  lovesRocks: { type: "boolean" },
                },
                allOf: [{ $ref: "#/components/schemas/Pet" }],
              },
            },
          },
        },
        want: `export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Pet: {
            petType: string;
        };
        Cat: {
            petType: "Cat";
        } & Omit<components["schemas"]["Pet"], "petType">;
        Dog: {
            petType: "Dog";
        } & (Omit<components["schemas"]["Pet"], "petType"> & {
            bark?: string;
        });
        Lizard: {
            petType: "Lizard";
            lovesRocks?: boolean;
        } & Omit<components["schemas"]["Pet"], "petType">;
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
        // options: DEFAULT_OPTIONS,
      },
    ],
    [
      "allOf > inline inheritance",
      {
        given: {
          openapi: "3.1",
          info: { title: "test", version: "1.0" },
          components: {
            schemas: {
              Cat: {
                allOf: [
                  {
                    type: "object",
                    required: ["name", "petType"],
                    properties: {
                      name: { type: "string" },
                      petType: { type: "string" },
                    },
                    discriminator: {
                      propertyName: "petType",
                    },
                  },
                ],
              },
            },
          },
        },
        want: `export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Cat: {
            petType: "Cat";
        } & Omit<{
            name: string;
            petType: string;
        }, "petType">;
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
        // options: DEFAULT_OPTIONS,
      },
    ],
    [
      "oneOf > implicit mapping",
      {
        given: {
          openapi: "3.1",
          info: { title: "test", version: "1.0" },
          components: {
            schemas: {
              Pet: {
                type: "object", // note: this is “wrong” but added because this should be ignored (fixes a bug)
                required: ["petType"],
                oneOf: [
                  { $ref: "#/components/schemas/Cat" },
                  { $ref: "#/components/schemas/Dog" },
                  { $ref: "#/components/schemas/Lizard" },
                ],
                discriminator: {
                  propertyName: "petType",
                  mapping: {
                    dog: "#/components/schemas/Dog",
                  },
                },
              } as any,
              Cat: {
                type: "object",
                properties: {
                  name: { type: "string" },
                },
                required: ["petType"],
              },
              Dog: {
                type: "object",
                properties: { bark: { type: "string" } },
                required: ["petType"],
              },
              Lizard: {
                type: "object",
                properties: {
                  lovesRocks: { type: "boolean" },
                },
                required: ["petType"],
              },
            },
          },
        },
        want: `export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Pet: components["schemas"]["Cat"] | components["schemas"]["Dog"] | components["schemas"]["Lizard"];
        Cat: {
            name?: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            petType: "Cat";
        };
        Dog: {
            bark?: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            petType: "dog";
        };
        Lizard: {
            lovesRocks?: boolean;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            petType: "Lizard";
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
        // options: DEFAULT_OPTIONS,
      },
    ],
    [
      "oneOf > explicit mapping > replace discriminator enum",
      {
        given: {
          openapi: "3.1.0",
          info: {
            title: "test",
            version: 1,
          },
          paths: {
            "/endpoint": {
              get: {
                responses: {
                  "200": {
                    description: "OK",
                    content: {
                      "application/json": {
                        schema: {
                          oneOf: [
                            {
                              $ref: "#/components/schemas/simpleObject",
                            },
                            {
                              $ref: "#/components/schemas/complexObject",
                            },
                          ],
                          discriminator: {
                            propertyName: "type",
                            mapping: {
                              simple: "#/components/schemas/simpleObject",
                              complex: "#/components/schemas/complexObject",
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          components: {
            schemas: {
              simpleObject: {
                type: "object",
                required: ["type"],
                properties: {
                  type: {
                    $ref: "#/components/schemas/type",
                  },
                  simple: {
                    type: "boolean",
                  },
                },
              },
              complexObject: {
                type: "object",
                required: ["type"],
                properties: {
                  type: {
                    $ref: "#/components/schemas/type",
                  },
                  complex: {
                    type: "boolean",
                  },
                },
              },
              type: {
                type: "string",
                enum: ["simple", "complex"],
              },
            },
          },
        },
        want: `export interface paths {
    "/endpoint": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["simpleObject"] | components["schemas"]["complexObject"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        simpleObject: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "simple";
            simple?: boolean;
        };
        complexObject: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "complex";
            complex?: boolean;
        };
        /** @enum {string} */
        type: "simple" | "complex";
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
      },
    ],
    [
      "oneOf > explicit mapping > append enum in allOf",
      {
        given: {
          openapi: "3.1.0",
          info: {
            title: "test",
            version: 1,
          },
          paths: {
            "/endpoint": {
              get: {
                responses: {
                  "200": {
                    description: "OK",
                    content: {
                      "application/json": {
                        schema: {
                          oneOf: [
                            {
                              $ref: "#/components/schemas/simpleObject",
                            },
                            {
                              $ref: "#/components/schemas/complexObject",
                            },
                          ],
                          discriminator: {
                            propertyName: "type",
                            mapping: {
                              simple: "#/components/schemas/simpleObject",
                              complex: "#/components/schemas/complexObject",
                              // special case for different enum value but using the same schema as 'complex'
                              tooComplex: "#/components/schemas/complexObject",
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          components: {
            schemas: {
              baseObject: {
                type: "object",
                required: ["type"],
                properties: {
                  type: {
                    $ref: "#/components/schemas/type",
                  },
                },
              },
              simpleObject: {
                allOf: [
                  {
                    $ref: "#/components/schemas/baseObject",
                  },
                  {
                    type: "object",
                    properties: {
                      simple: {
                        type: "boolean",
                      },
                    },
                  },
                ],
              },
              complexObject: {
                allOf: [
                  {
                    $ref: "#/components/schemas/baseObject",
                  },
                  {
                    type: "object",
                    properties: {
                      complex: {
                        type: "boolean",
                      },
                    },
                  },
                ],
              },
              type: {
                type: "string",
                enum: ["simple", "complex", "tooComplex"],
              },
            },
          },
        },
        want: `export interface paths {
    "/endpoint": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["simpleObject"] | components["schemas"]["complexObject"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        baseObject: {
            type: components["schemas"]["type"];
        };
        simpleObject: components["schemas"]["baseObject"] & {
            simple?: boolean;
        } & {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "simple";
        };
        complexObject: components["schemas"]["baseObject"] & {
            complex?: boolean;
        } & {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            type: "complex" | "tooComplex";
        };
        /** @enum {string} */
        type: "simple" | "complex" | "tooComplex";
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;`,
      },
    ],
  ];

  for (const [testName, { given, want, options, ci }] of tests) {
    test.skipIf(ci?.skipIf)(
      testName,
      async () => {
        const result = astToString(await openapiTS(given, options));
        if (want instanceof URL) {
          await expect(result).toMatchFileSnapshot(fileURLToPath(want));
        } else {
          expect(result).toBe(`${want}\n`);
        }
      },
      ci?.timeout,
    );
  }
});

describe("3.2 discriminators > defaultMapping", () => {
  async function generateSchemas(schemas: any) {
    const result = astToString(
      await openapiTS({ openapi: "3.2.0", info: { title: "test", version: "1.0" }, components: { schemas } }),
    );
    return result.slice(result.indexOf("    schemas: {"), result.indexOf("    responses: never;"));
  }

  const Cat = { type: "object", required: ["petType"], properties: { petType: { type: "string" } } };
  const OtherPet = { type: "object", properties: { petType: { type: "string" } } };

  test.each(["OtherPet", "#/components/schemas/OtherPet"])(
    "oneOf: keeps the property of %s",
    async (defaultMapping) => {
      const result = await generateSchemas({
        Pet: {
          oneOf: [{ $ref: "#/components/schemas/Cat" }, { $ref: "#/components/schemas/OtherPet" }],
          discriminator: { propertyName: "petType", defaultMapping },
        },
        Cat: structuredClone(Cat),
        OtherPet: structuredClone(OtherPet),
      });
      expect(result).toBe(`    schemas: {
        Pet: components["schemas"]["Cat"] | components["schemas"]["OtherPet"];
        Cat: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            petType: "Cat";
        };
        OtherPet: {
            petType?: string;
        };
    };
`);
    },
  );

  test("allOf: keeps the property of the parent", async () => {
    const allOf = [{ $ref: "#/components/schemas/Pet" }];
    const result = await generateSchemas({
      Pet: {
        ...structuredClone(OtherPet),
        discriminator: {
          propertyName: "petType",
          mapping: { other: "#/components/schemas/OtherPet" },
          defaultMapping: "OtherPet",
        },
      },
      Cat: { allOf: structuredClone(allOf) },
      OtherPet: { allOf: structuredClone(allOf) },
      Parrot: { allOf: [{ $ref: "#/components/schemas/OtherPet" }] },
    });
    expect(result).toBe(`    schemas: {
        Pet: {
            petType?: string;
        };
        Cat: {
            petType: "Cat";
        } & Omit<components["schemas"]["Pet"], "petType">;
        OtherPet: components["schemas"]["Pet"];
        Parrot: {
            petType: "Parrot";
        } & Omit<components["schemas"]["OtherPet"], "petType">;
    };
`);
  });
});

describe("discriminator values", () => {
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const object = (properties: Record<string, unknown>) => ({ type: "object", properties });
  const type = (...values: string[]) => ({ type: { type: "string", enum: values } });
  const string = { type: "string" };
  const discriminator = { propertyName: "type" };
  const mapping = { cat: ref("Cat").$ref, dog: ref("Dog").$ref };

  /** Check that the code (that uses `Schemas`) has no type errors with the types of these schemas */
  async function check(schemas: any, code: string, options?: OpenAPITSOptions, paths: any = {}) {
    const result = await generate({ paths, components: { schemas } }, options);
    expect(getTypeErrors(`${result}\ntype Schemas = components["schemas"];\n${code}`)).toEqual([]);
    return result;
  }

  test("oneOf: a mapping of a parent wins over the name of the schema", async () => {
    await check(
      {
        Pet: { ...object({ type: string }), discriminator: { ...discriminator, mapping } },
        Cat: { allOf: [ref("Pet"), object({ meow: string })] },
        Dog: { allOf: [ref("Pet"), object({ bark: string })] },
        AnyPet: { oneOf: [ref("Cat"), ref("Dog")], discriminator },
      },
      `
const cat: Schemas["Cat"] = { type: "cat", meow: "" };
const pet: Schemas["AnyPet"] = { type: "dog", bark: "" };`,
    );
  });

  test("oneOf: values of the schema win over its name", async () => {
    await check(
      {
        Text: { ...object(type("text")), required: ["type"] },
        Quote: { allOf: [object({ type: ref("QuoteType") }), object({ quote: string })] },
        Link: object({ type: { const: "link" } }),
        Post: object({
          comments: { type: "array", items: { oneOf: ["Text", "Quote", "Link"].map(ref), discriminator } },
        }),
        QuoteType: { type: "string", enum: ["quote"] },
      },
      `
const post: Schemas["Post"] = { comments: [{ type: "text" }, { type: "quote", quote: "" }, { type: "link" }] };`,
    );
  });

  test("oneOf: the name is used if it is one of the values of the schema", async () => {
    await check(
      {
        Type: { type: "string", enum: ["Cat", "Dog"] },
        Cat: object({ type: ref("Type"), meow: string }),
        Dog: object({ type: ref("Type"), bark: string }),
        Pet: { oneOf: [ref("Cat"), ref("Dog")], discriminator },
      },
      `
const speak = (pet: Schemas["Pet"]) => (pet.type === "Cat" ? pet.meow : pet.bark);`,
    );
  });

  test("allOf: values of the schema win over its name", async () => {
    await check(
      {
        Pet: { ...object({ type: string }), discriminator },
        Cat: { allOf: [ref("Pet"), object(type("cat"))] },
        Dog: { ...object(type("dog")), allOf: [ref("Pet")] },
      },
      `
const cat: Schemas["Cat"] = { type: "cat" };
const dog: Schemas["Dog"] = { type: "dog" };`,
    );
  });

  test("allOf with a discriminated union keeps the values of the union", async () => {
    await check(
      {
        Pet: { oneOf: [ref("Cat"), ref("Dog")], discriminator: { ...discriminator, mapping } },
        Cat: object({ meow: string }),
        Dog: object({ bark: string }),
        OwnedPet: { allOf: [ref("Pet"), object({ owner: string })] },
      },
      `
const pet: Schemas["OwnedPet"] = { type: "cat", meow: "", owner: "" };
// @ts-expect-error cats don’t bark
const wrong: Schemas["OwnedPet"] = { type: "cat", bark: "" };`,
    );
  });

  test("inline allOf keeps the property", async () => {
    const pet = { description: "A pet", allOf: [ref("Pet")] };
    await check(
      {
        Pet: { ...object(type("cat", "dog")), required: ["type"], discriminator },
        Owner: { ...object({ pet, pets: { type: "array", items: pet } }), required: ["pet", "pets"] },
      },
      `
type Json = paths["/pet"]["get"]["responses"][200]["content"]["application/json"];
type PetType = Schemas["Pet"]["type"];
const types = (owner: Schemas["Owner"], json: Json): PetType[] => [owner.pet.type, owner.pets[0]!.type, json.type];
const json: Json = { type: "dog" };`,
      {},
      {
        "/pet": { get: { responses: { 200: { description: "", content: { "application/json": { schema: pet } } } } } },
      },
    );
  });

  test("allOf with more than one level, in any order", async () => {
    await check(
      {
        Kitten: { allOf: [ref("Cat"), object({ small: string })] },
        Cat: { allOf: [ref("Named"), ref("Pet"), object({ meow: string })] },
        Named: object({ name: string }),
        Pet: {
          ...object({ type: string }),
          discriminator: { ...discriminator, mapping: { ...mapping, kitten: ref("Kitten").$ref } },
        },
        Puppy: { allOf: [ref("Dog")] },
        Dog: { allOf: [ref("Pet")] },
      },
      `
const kitten: Schemas["Kitten"] = { type: "kitten", name: "", meow: "", small: "" };
const cat: Schemas["Cat"] = { type: "cat", name: "", meow: "" };
const puppy: Schemas["Puppy"] = { type: "Puppy" };
const dog: Schemas["Dog"] = { type: "dog" };`,
    );
  });

  test("required next to allOf applies to members of a union", async () => {
    const result = await check(
      {
        CatProps: object({ kittens: string }),
        Cat: { required: ["kittens", "type"], allOf: [ref("CatProps")] },
        Update: { oneOf: [ref("CatProps")], discriminator },
      },
      "",
    );
    expect(result).toContain('Cat: WithRequired<components["schemas"]["CatProps"], "kittens">;');
  });

  describe("options > enum", () => {
    const Type = { type: "string", enum: ["cat", "dog", "big-dog"] };
    const bigDogMapping = { ...mapping, "big-dog": ref("Dog").$ref };

    test("uses the members of the enum of the parent", async () => {
      await check(
        {
          Cat: { allOf: [ref("Pet"), object({ meow: string })] },
          Dog: { allOf: [ref("Pet"), object({ bark: string })] },
          Pet: {
            ...object({ type: ref("Type") }),
            discriminator: { ...discriminator, mapping: bigDogMapping },
          },
          Type,
        },
        `
const cat: Schemas["Cat"] = { type: Type.cat, meow: "" };
const dogs: Schemas["Dog"][] = [{ type: Type.dog }, { type: Type.big_dog }];
const pet: Schemas["Pet"] = cat;
// @ts-expect-error
const wrong: Schemas["Cat"] = { type: Type.dog };`,
        { enum: true },
      );
    });

    test("uses the members of the enum of the property", async () => {
      await check(
        {
          Cat: object({ type: ref("Type"), meow: string }),
          Dog: object({ type: ref("Type"), bark: string }),
          Pet: { oneOf: [ref("Cat"), ref("Dog")], discriminator: { ...discriminator, mapping: bigDogMapping } },
          Type,
        },
        `
const pets: Schemas["Pet"][] = [{ type: Type.cat, meow: "" }, { type: Type.big_dog, bark: "" }];`,
        { enum: true, dedupeEnums: true },
      );
    });

    test("uses the members of the enum without a mapping", async () => {
      await check(
        {
          Pet: { ...object({ type: ref("Type") }), discriminator },
          Cat: { allOf: [ref("Pet"), object({ meow: string })] },
          Dog: { allOf: [ref("Pet")] },
          Type: { type: "string", enum: ["Cat", "Dog"] },
        },
        `
const cat: Schemas["Cat"] = { type: Type.Cat, meow: "" };`,
        { enum: true },
      );
    });

    test("uses the members of an inline enum, and custom names", async () => {
      await check(
        {
          Pet: {
            ...object({ type: { ...Type, "x-enum-varnames": ["CAT", "DOG", "BIG_DOG"] } }),
            discriminator: { ...discriminator, mapping },
          },
          Cat: { allOf: [ref("Pet"), object({ meow: string })] },
          Dog: { allOf: [ref("Pet")] },
        },
        `
const cat: Schemas["Cat"] = { type: PetType.CAT, meow: "" };`,
        { enum: true },
      );
    });
  });
});
