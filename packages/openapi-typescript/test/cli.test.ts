import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { root, runCLI } from "./run-cli.js";
import type { TestCase } from "./test-helpers.js";

const TIMEOUT = 90_000;

describe("CLI", () => {
  const tests: TestCase<any, any>[] = [
    [
      "snapshot > GitHub API",
      {
        given: ["./examples/github-api.yaml"],
        want: new URL("./examples/github-api.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > GitHub API (immutable)",
      {
        given: ["./examples/github-api.yaml", "--immutable"],
        want: new URL("./examples/github-api-immutable.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > GitHub API (types + immutable)",
      {
        given: ["./examples/github-api.yaml", "--immutable", "--export-type"],
        want: new URL("./examples/github-api-export-type-immutable.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > GitHub API (root types)",
      {
        given: ["./examples/github-api.yaml", "--root-types"],
        want: new URL("./examples/github-api-root-types.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > GitHub API (next)",
      {
        given: ["./examples/github-api-next.yaml"],
        want: new URL("./examples/github-api-next.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > Octokit GHES 3.6 Diff to API",
      {
        given: ["./examples/octokit-ghes-3.6-diff-to-api.json"],
        want: new URL("./examples/octokit-ghes-3.6-diff-to-api.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > Stripe API",
      {
        given: ["./examples/stripe-api.yaml"],
        want: new URL("./examples/stripe-api.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > DigitalOcean",
      {
        given: ["./examples/digital-ocean-api/DigitalOcean-public.v2.yaml"],
        want: new URL("./examples/digital-ocean-api.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
    [
      "snapshot > enum root types filtering",
      {
        given: ["./examples/enum-root-types.yaml", "--root-types", "--root-types-no-schema-prefix", "--enum"],
        want: new URL("./examples/enum-root-types.ts", root),
        ci: { timeout: TIMEOUT },
      },
    ],
  ];

  for (const [testName, { given, want, ci }] of tests) {
    test.skipIf(ci?.skipIf)(
      testName,
      async () => {
        const { stdout } = await runCLI(given);
        if (want instanceof URL) {
          await expect(stdout).toMatchFileSnapshot(fileURLToPath(want));
        } else {
          expect(stdout).toBe(`${want}\n`);
        }
      },
      ci?.timeout,
    );
  }

  test(
    "stdin",
    async () => {
      const input = fs.readFileSync(new URL("./examples/stripe-api.yaml", root));
      const { stdout } = await runCLI([], { input });
      await expect(stdout).toMatchFileSnapshot(fileURLToPath(new URL("./examples/stripe-api.ts", root)));
    },
    TIMEOUT,
  );

  describe("flags", () => {
    test("--help", async () => {
      const { stdout } = await runCLI(["--help"]);
      expect(stdout).toEqual(expect.stringMatching(/^Usage\n\s+\$ openapi-typescript \[input\] \[options\]/));
    });

    test("--version", async () => {
      const { stdout } = await runCLI(["--version"]);
      expect(stdout.trimEnd()).toEqual(expect.stringMatching(/^v[\d.]+(-.*)?$/));
    });

    test(
      "--properties-required-by-default",
      async () => {
        const { stdout } = await runCLI(["--properties-required-by-default=true", "./examples/github-api.yaml"]);
        await expect(stdout).toMatchFileSnapshot(fileURLToPath(new URL("./examples/github-api-required.ts", root)));
      },
      TIMEOUT,
    );
  });

  describe("flag parsing", () => {
    const schema = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Test", version: "1.0.0" },
      servers: [{ url: "https://example.com" }],
      paths: {},
      components: {
        schemas: { Color: { type: "string", enum: ["red"] }, Pet: { type: "object", properties: {} } },
      },
    });
    const generate = async (...args: string[]) => (await runCLI(args, { input: schema })).stdout;

    test.each([["--enum"], ["--enum=true"], ["--enum", "true"], ["--no-enum", "--enum"]])(
      "boolean flags on: %s %s",
      async (...args) => {
        expect(await generate(...args.filter(Boolean))).toContain("export enum");
      },
    );

    test.each([["--enum=false"], ["--enum", "false"], ["--no-enum"]])("boolean flags off: %s %s", async (...args) => {
      expect(await generate(...args.filter(Boolean))).not.toContain("export enum");
    });

    test("camelCase flags", async () => {
      expect(await generate("--exportType")).toContain("export type components");
    });

    test("short flags", async () => {
      expect(await generate("-t")).toContain("export type components");
      expect(await generate("-t=false")).toContain("export interface components");
    });

    test("flag before the input file", async () => {
      const { stdout } = await runCLI(["--root-types-no-schema-prefix", "./examples/simple-example.yaml"]);
      expect(stdout).toContain("export interface components");
    });

    test.each([[["-o", "types.ts"]], [["-o=types.ts"]], [["--output=types.ts"]], [["--output", "types.ts"]]])(
      "output: %j",
      async (args) => {
        const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-typescript-"));
        try {
          await runCLI(args, { cwd, input: schema });
          expect(fs.readFileSync(path.join(cwd, "types.ts"), "utf8")).toContain("export interface components");
        } finally {
          fs.rmSync(cwd, { recursive: true, force: true });
        }
      },
    );

    test("string flag followed by another flag", async () => {
      await expect(generate("--output", "--enum")).rejects.toThrow("--output expects a value");
    });
  });

  test("reuses compiled code between runs", async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-ts-cache-"));
    try {
      const run = () =>
        runCLI(["./examples/simple-example.yaml"], {
          env: { NODE_COMPILE_CACHE: cacheDir, NODE_DISABLE_COMPILE_CACHE: undefined },
        });
      const first = await run();
      expect(fs.readdirSync(cacheDir)).not.toHaveLength(0);
      expect((await run()).stdout).toBe(first.stdout);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  test("keeps compiled code out of the shared temp folder", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-ts-home-"));
    const temp = path.join(home, "temp");
    fs.mkdirSync(temp);
    try {
      await runCLI(["./examples/simple-example.yaml"], {
        env: {
          HOME: home,
          USERPROFILE: home,
          TMPDIR: temp,
          TEMP: temp,
          TMP: temp,
          XDG_CACHE_HOME: undefined,
          NODE_COMPILE_CACHE: undefined,
          NODE_DISABLE_COMPILE_CACHE: undefined,
        },
      });
      expect(fs.readdirSync(temp)).toHaveLength(0);
      expect(fs.readdirSync(path.join(home, ".cache", "openapi-typescript"))).not.toHaveLength(0);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  test("color output follows FORCE_COLOR and NO_COLOR", async () => {
    const run = (env: NodeJS.ProcessEnv) =>
      runCLI(["-o", "-"], { env: { FORCE_COLOR: undefined, NO_COLOR: undefined, ...env } }).catch((err) => err.stderr);
    const escape = String.fromCharCode(27);
    expect(await run({ FORCE_COLOR: "1" })).toContain(`${escape}[31m`);
    expect(await run({ NO_COLOR: "1" })).not.toContain(escape);
  });

  describe("Redocly config", () => {
    test.skipIf(os.platform() === "win32")("automatic config", async () => {
      const cwd = new URL("./fixtures/redocly/", import.meta.url);

      await runCLI([], { cwd });
      for (const schema of ["a", "b", "c"]) {
        await expect(fs.readFileSync(new URL(`./output/${schema}.ts`, cwd), "utf8")).toMatchFileSnapshot(
          fileURLToPath(new URL("../../../examples/simple-example.ts", cwd)),
        );
      }
    });

    test("discovers a legacy config filename", async () => {
      const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-typescript-"));
      try {
        const input = new URL("./examples/simple-example.yaml", root);
        fs.writeFileSync(
          path.join(fixture, ".redocly.yml"),
          `apis:
  example:
    root: ${JSON.stringify(input.href)}
    x-openapi-ts:
      output: ./types.ts
`,
        );

        await runCLI([], { cwd: fixture });

        expect(fs.readFileSync(path.join(fixture, "types.ts"), "utf8")).toBe(
          fs.readFileSync(new URL("./examples/simple-example.ts", root), "utf8"),
        );
      } finally {
        fs.rmSync(fixture, { recursive: true, force: true });
      }
    });

    test("doesn’t run a plugin file without a config", async () => {
      const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-typescript-"));
      try {
        fs.mkdirSync(path.join(cwd, "@theme"));
        fs.writeFileSync(path.join(cwd, "@theme", "plugin.js"), 'throw new Error("plugin was run")');
        await runCLI([fileURLToPath(new URL("./examples/simple-example.yaml", root))], { cwd });
      } finally {
        fs.rmSync(cwd, { recursive: true, force: true });
      }
    });

    test("--redocly config", async () => {
      await runCLI(["--redocly", "test/fixtures/redocly-flag/redocly.yaml"]);
      for (const schema of ["a", "b", "c"]) {
        await expect(
          fs.readFileSync(new URL(`./test/fixtures/redocly-flag/output/${schema}.ts`, root), "utf8"),
        ).toMatchFileSnapshot(fileURLToPath(new URL("./examples/simple-example.ts", root)));
      }
    });

    test("--redocly explicit config path", async () => {
      const altOutput = new URL("./test/fixtures/redocly-flag/output-alt/", root);
      fs.rmSync(altOutput, { recursive: true, force: true });

      await runCLI(["--redocly", "test/fixtures/redocly-flag/redocly.alt.yaml"]);

      for (const schema of ["a", "b", "c"]) {
        await expect(
          fs.readFileSync(new URL(`./test/fixtures/redocly-flag/output-alt/${schema}.ts`, root), "utf8"),
        ).toMatchFileSnapshot(fileURLToPath(new URL("./examples/simple-example.ts", root)));
      }
    });

    describe("per-API and ignored rules", () => {
      const operation = (operationId: string) => ({ operationId, responses: { 200: { description: "OK" } } });
      const schema = {
        openapi: "3.1.0",
        info: { title: "Test", version: "1.0.0" },
        paths: { "/pets": { get: operation("listPets"), post: operation("createPet") } },
      };
      const files = { root: "./api.json", "x-openapi-ts": { output: "./api.ts" } };

      let cwd: string;
      beforeEach(() => {
        cwd = fs.mkdtempSync(path.join(os.tmpdir(), "openapi-typescript-"));
        fs.writeFileSync(path.join(cwd, "api.json"), JSON.stringify(schema));
      });
      afterEach(() => {
        fs.rmSync(cwd, { recursive: true, force: true });
      });

      const generate = async (config: unknown) => {
        fs.writeFileSync(path.join(cwd, "redocly.yaml"), JSON.stringify(config));
        await runCLI([], { cwd });
        return fs.readFileSync(path.join(cwd, "api.ts"), "utf8");
      };

      test("decorators of an API", async () => {
        const decorators = { "filter-in": { property: "operationId", value: ["listPets"] } };
        const types = await generate({ apis: { pets: { ...files, decorators } } });
        expect(types).toContain("listPets");
        expect(types).not.toContain("createPet");
      });

      test("rules of an API", async () => {
        const rules = { "operation-summary": "error" };
        await expect(generate({ apis: { pets: { ...files, rules } } })).rejects.toThrow("summary");
        await expect(
          generate({ rules, apis: { pets: { ...files, rules: { "operation-summary": "off" } } } }),
        ).resolves.toContain("listPets");
      });

      test("problems in .redocly.lint-ignore.yaml", async () => {
        const config = { rules: { "operation-summary": "error" }, apis: { pets: files } };
        const ignore = (...pointers: string[]) =>
          fs.writeFileSync(
            path.join(cwd, ".redocly.lint-ignore.yaml"),
            JSON.stringify({ "api.json": { "operation-summary": pointers } }),
          );

        ignore("#/paths/~1pets/get/summary", "#/paths/~1pets/post/summary");
        expect(await generate(config)).toContain("listPets");

        ignore("#/paths/~1pets/get/summary");
        await expect(generate(config)).rejects.toThrow("#/paths/~1pets/post/summary");
      });
    });

    test.skipIf(os.platform() === "win32")("lint error", async () => {
      const cwd = new URL("./fixtures/redocly-lint-error", import.meta.url);

      try {
        await runCLI([], { cwd });
        throw new Error("Linting should have thrown an error");
      } catch (err) {
        expect(stripVTControlCharacters(String(err))).toMatch(/✘ {2}Servers must be present/);
      }
    });
  });
});
