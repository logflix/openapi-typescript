import { createRef, debug, error, getEntries, scanDiscriminators, warn } from "../../src/lib/utils.js";

describe("getEntries", () => {
  test("operates like Object.entries()", () => {
    expect(getEntries({ z: "z", a: "a" })).toEqual([
      ["z", "z"],
      ["a", "a"],
    ]);
  });

  describe("options", () => {
    test("alphabetize: true", () => {
      expect(getEntries({ z: "z", 0: 0, a: "a" }, { alphabetize: true })).toEqual([
        ["0", 0],
        ["a", "a"],
        ["z", "z"],
      ]);
    });

    test("excludeDeprecated: true", () => {
      expect(
        getEntries(
          {
            z: "z",
            a: "a",
            deprecated: {
              deprecated: true,
            },
          },
          { excludeDeprecated: true },
        ),
      ).toEqual([
        ["z", "z"],
        ["a", "a"],
      ]);
    });
  });
});

describe("createRef", () => {
  test("basic", () => {
    expect(createRef(["components", "schemas", "SchemaObject"])).toBe("#/components/schemas/SchemaObject");
  });

  test("escapes", () => {
    expect(createRef(["paths", "/foo/{bar}", "get", "parameters"])).toBe("#/paths/~1foo~1{bar}/get/parameters");
    expect(createRef(["components", "schemas", "~SchemaObject"])).toBe("#/components/schemas/~0SchemaObject");
  });

  test("handles partial paths", () => {
    expect(createRef(["#/paths/~1foo~1{bar}", "parameters", "query", "page"])).toBe(
      "#/paths/~1foo~1{bar}/parameters/query/page",
    );
  });
});

describe("scanDiscriminators", () => {
  test("a $ref can’t change the prototype of objects", () => {
    const oneOf = [{ $ref: "__proto__" }];
    try {
      const { objects } = scanDiscriminators(
        {
          openapi: "3.1",
          info: { title: "Test", version: "1.0" },
          example: { discriminator: { propertyName: "type" }, oneOf },
          other: { allOf: oneOf },
        } as any,
        { silent: true },
      );
      expect("inferred" in {}).toBe(false);
      expect(Object.keys(objects)).toEqual(["#/example"]);
    } finally {
      delete (Object.prototype as any).inferred;
    }
  });
});

describe("terminal output", () => {
  test("control characters are escaped", () => {
    const message = "a\u001b]0;title\u0007\r\n::error::b\u009b2J é";
    const escaped = "a\\x1b]0;title\\x07\\x0d\\x0a::error::b\\x9b2J é";
    vi.stubEnv("DEBUG", "*");
    try {
      for (const [method, print] of [
        ["error", error],
        ["warn", warn],
        ["debug", debug],
      ] as const) {
        const spy = vi.spyOn(console, method).mockImplementation(() => {});
        print(message);
        expect(spy).toHaveBeenCalledWith(expect.stringContaining(escaped));
        spy.mockRestore();
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
