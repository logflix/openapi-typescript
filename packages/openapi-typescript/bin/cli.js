#!/usr/bin/env node

import fs from "node:fs";
import { enableCompileCache } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { parseArgs, styleText } from "node:util";

const HELP = `Usage
  $ openapi-typescript [input] [options]

Options
  --help                     Display this
  --version                  Display the version
  --redocly [path], -c       Specify path to Redocly config (default: redocly.yaml)
  --output, -o               Specify output file (if not specified in redocly.yaml)
  --enum                     Export true TS enums instead of unions
  --enum-values              Export enum values as arrays
  --conditional-enums        Only generate true TS enums when enum metadata is available (default: false)
  --dedupe-enums             Dedupe enum types when \`--enum=true\` is set
  --check                    Check that the generated types are up-to-date. (default: false)
  --export-type, -t          Export top-level \`type\` instead of \`interface\`
  --immutable                Generate readonly types
  --additional-properties    Treat schema objects as if \`additionalProperties: true\` is set
  --empty-objects-unknown    Generate \`unknown\` instead of \`Record<string, never>\` for empty objects
  --default-non-nullable     Set to \`false\` to ignore default values when generating non-nullable types
  --properties-required-by-default
                             Treat schema objects as if \`required\` is set to all properties by default
  --array-length             Generate tuples using array minItems / maxItems
  --path-params-as-types     Convert paths to template literal types
  --alphabetize              Sort object keys alphabetically
  --exclude-deprecated       Exclude deprecated types
  --root-types               Export schemas types at root level
  --root-types-no-schema-prefix
                             Do not add "Schema" prefix to types at the root level (should only be used with --root-types)
  --root-types-keep-casing   Keep casing of root types (should only be used with --root-types)
  --make-paths-enum          Generate ApiPaths enum for all paths
  --read-write-markers       Generate $Read/$Write markers for readOnly/writeOnly properties
`;

const OUTPUT_FILE = "FILE";
const OUTPUT_STDOUT = "STDOUT";
const CWD = new URL(`file://${process.cwd()}/`);
const REDOC_CONFIG_KEY = "x-openapi-ts";

const timeStart = performance.now();

const [, , ...args] = process.argv;
if (args.includes("-ap")) {
  errorAndExit(`The -ap alias has been deprecated. Use "--additional-properties" instead.`);
}
if (args.includes("--immutable-types")) {
  errorAndExit(`The --immutable-types flag has been renamed to "--immutable".`);
}
if (args.includes("--support-array-length")) {
  errorAndExit(`The --support-array-length flag has been renamed to "--array-length".`);
}
if (args.includes("-it")) {
  errorAndExit(`The -it alias has been deprecated. Use "--immutable-types" instead.`);
}
if (args.includes("--redoc")) {
  errorAndExit(`The --redoc config flag has been renamed to "--redocly" (or -c as shorthand).`);
}
if (args.includes("--root-types-no-schema-prefix") && !args.includes("--root-types")) {
  console.warn("--root-types-no-schema-prefix has no effect without --root-types flag");
}
if (args.includes("--root-types-keep-casing") && !args.includes("--root-types")) {
  console.warn("--root-types-keep-casing has no effect without --root-types flag");
}

const BOOLEAN_FLAGS = [
  "additionalProperties",
  "alphabetize",
  "arrayLength",
  "check",
  "conditionalEnums",
  "contentNever",
  "dedupeEnums",
  "defaultNonNullable",
  "emptyObjectsUnknown",
  "enum",
  "enumValues",
  "excludeDeprecated",
  "exportType",
  "generatePathParams",
  "help",
  "immutable",
  "makePathsEnum",
  "pathParamsAsTypes",
  "propertiesRequiredByDefault",
  "readWriteMarkers",
  "rootTypes",
  "rootTypesKeepCasing",
  "rootTypesNoSchemaPrefix",
];

const STRING_FLAGS = ["output", "redocly"];

const { flags, input } = parseFlags(args);

const packageJSON = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));

if ("help" in flags) {
  console.info(HELP);
  process.exit(0);
}
if ("version" in flags) {
  console.info(`v${packageJSON.version}`);
  process.exit(0);
}

// TypeScript and Redocly are slow to load, so only load them once there is something to generate, and let
// Node.js reuse their compiled code in later runs. This must be enabled before they are imported.
// The default folder is shared between users (in the system temp folder), so another user could write to it.
enableCompileCache(path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "openapi-typescript"));
const { createConfig, loadConfig } = await import("@redocly/openapi-core");
const { default: openapiTS, astToString, COMMENT_HEADER, formatTime, warn } = await import("../dist/index.mjs");

function camelCase(name) {
  return name.replace(/-+([a-z])/g, (_, letter) => letter.toUpperCase());
}

function kebabCase(name) {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * Parse CLI arguments. On top of util.parseArgs(), booleans accept an explicit value (`--enum=false`,
 * `--enum false`) or a `--no-` prefix, and flags may be written in kebab-case or camelCase.
 * @param {string[]} args
 * @returns {{ flags: Record<string, string | boolean>, input: string | undefined }}
 */
function parseFlags(args) {
  const { tokens } = parseArgs({
    // parseArgs() doesn’t support `=` after short flags
    args: args.flatMap((arg) => (/^-[a-z]=/.test(arg) ? [arg.slice(0, 2), arg.slice(3)] : arg)),
    options: {
      "export-type": { type: "boolean", short: "t" },
      output: { type: "string", short: "o" },
      redocly: { type: "string", short: "c" },
    },
    allowPositionals: true,
    strict: false,
    tokens: true,
  });

  const flags = {};
  const positionals = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind === "positional") {
      positionals.push(token.value);
    }
    if (token.kind !== "option") {
      continue;
    }

    const name = camelCase(token.name);
    if (STRING_FLAGS.includes(name)) {
      if (!token.inlineValue && token.value?.startsWith("-")) {
        errorAndExit(`${token.rawName} expects a value, but got the flag "${token.value}".`);
      }
      flags[name] = token.value ?? "";
      continue;
    }

    let value = token.value;
    const next = tokens[i + 1];
    if (
      value === undefined &&
      BOOLEAN_FLAGS.includes(name) &&
      next?.kind === "positional" &&
      (next.value === "true" || next.value === "false")
    ) {
      value = next.value;
      i++;
    }
    if (token.name.startsWith("no-")) {
      flags[camelCase(token.name.slice("no-".length))] = false;
    } else {
      flags[name] = value === undefined || value === "true" ? true : value === "false" ? false : value;
    }
  }

  return { flags, input: positionals[0] };
}

/**
 * Normalize the output path into a file URL.
 * @param {string} output - The output path to be transformed.
 * @returns {URL} The transformed file URL.
 */
function normalizeOutput(output) {
  if (path.isAbsolute(output)) {
    return new URL(`file://${output}`);
  }
  return new URL(output, CWD);
}

/**
 * Check if the generated types are up-to-date.
 * @param {string} current - The current generated types.
 * @param {URL} outputPath - The path to the output file.
 */
function checkStaleOutput(current, outputPath) {
  if (flags.check) {
    const previous = fs.readFileSync(outputPath, "utf8");
    if (current === previous) {
      process.exit(0);
    } else {
      error("Generated types are not up-to-date!");
      process.exit(1);
    }
  }
}

/**
 * @param {string | URL} schema
 * @param {@type import('@redocly/openapi-core').Config} config
 */
async function generateSchema(schema, config) {
  return `${COMMENT_HEADER}${astToString(await openapiTS(schema, config))}`;
}

/** Print error message (not imported from the generator, so that flags can be checked before loading it) */
function error(message) {
  console.error(styleText("red", ` ✘  ${message}`, { stream: process.stderr }));
}

/** pretty-format error message but also throw */
function errorAndExit(message) {
  error(message);
  throw new Error(message);
}

function done(input, output, time) {
  // final console output

  const message = styleText("green", `${input} → ${styleText("bold", output)}`);
  console.log(`🚀 ${message} ${styleText("dim", `[${formatTime(time)}]`)}`);
}

function findRedocConfigPath() {
  const configPath = path.resolve(flags.redocly || ".");
  if (!fs.existsSync(configPath)) {
    return undefined;
  }
  if (!fs.statSync(configPath).isDirectory()) {
    return configPath;
  }

  // Keep the configuration filenames auto-discovered by previous releases.
  const configs = ["redocly.yaml", "redocly.yml", ".redocly.yaml", ".redocly.yml"]
    .map((name) => path.join(configPath, name))
    .filter((file) => fs.existsSync(file));
  if (configs.length > 1) {
    errorAndExit(
      `Multiple configuration files are not allowed. Found: ${configs.join(", ")}. Please use 'redocly.yaml' instead.`,
    );
  }
  return configs[0];
}

async function main() {
  const outputType = flags.output ? OUTPUT_FILE : OUTPUT_STDOUT; // FILE or STDOU
  if (outputType !== OUTPUT_STDOUT) {
    console.info(`✨ ${styleText("bold", `openapi-typescript ${packageJSON.version}`)}`);
  }

  const redocConfigPath = findRedocConfigPath();
  if (flags.redocly && !redocConfigPath) {
    errorAndExit(`Redocly config not found at: ${flags.redocly}`);
  }
  const redocly = redocConfigPath
    ? await loadConfig({ configPath: redocConfigPath })
    : // Redocly runs `@theme/plugin.js` from the config’s folder, so don’t let that default to the working directory
      await createConfig(undefined, { configPath: import.meta.filename });

  // handle Redoc APIs
  const apis = Object.entries(redocly.resolvedConfig.apis ?? {});
  if (apis.length) {
    if (input) {
      warn("APIs are specified both in Redocly Config and CLI argument. Only using Redocly config.");
    }
    const configRoot = redocConfigPath ? pathToFileURL(redocConfigPath) : CWD;
    await Promise.all(
      apis.map(async ([name, api]) => {
        // forAlias() adds the API’s own settings, like `rules` and `decorators`
        const config = { ...flags, redocly: redocly.forAlias(name) };
        if (!api[REDOC_CONFIG_KEY]?.output) {
          errorAndExit(
            `API ${name} is missing an \`${REDOC_CONFIG_KEY}.output\` key. See https://logflix.github.io/openapi-typescript/cli#multiple-schemas.`,
          );
        }

        if (api[REDOC_CONFIG_KEY]) {
          for (const name of BOOLEAN_FLAGS) {
            if (typeof api[REDOC_CONFIG_KEY][name] === "boolean") {
              config[name] = api[REDOC_CONFIG_KEY][name];
            } else if (typeof api[REDOC_CONFIG_KEY][kebabCase(name)] === "boolean") {
              config[name] = api[REDOC_CONFIG_KEY][kebabCase(name)];
            }
          }
        }
        const result = await generateSchema(
          path.isAbsolute(api.root) ? pathToFileURL(api.root) : new URL(api.root, configRoot),
          config,
        );

        const outFile = new URL(api[REDOC_CONFIG_KEY].output, configRoot);
        checkStaleOutput(result, outFile);
        fs.mkdirSync(new URL(".", outFile), { recursive: true });
        fs.writeFileSync(outFile, result, "utf8");
        done(name, api[REDOC_CONFIG_KEY].output, performance.now() - timeStart);
      }),
    );
  }

  // handle stdin
  else if (!input) {
    const result = await generateSchema(process.stdin, {
      ...flags,
      redocly,
      silent: outputType === OUTPUT_STDOUT,
    });
    if (outputType === OUTPUT_STDOUT) {
      // if stdout, (still) don’t log anything to console!
      process.stdout.write(result);
    } else {
      const outFile = normalizeOutput(flags.output);
      checkStaleOutput(result, outFile);
      fs.mkdirSync(new URL(".", outFile), { recursive: true });
      fs.writeFileSync(outFile, result, "utf8");
      done("stdin", flags.output, performance.now() - timeStart);
    }
  }

  // handle single file
  else {
    // throw error on glob
    if (input.includes("*")) {
      errorAndExit(
        "Globbing has been deprecated in favor of redocly.yaml’s `apis` keys. See https://logflix.github.io/openapi-typescript/cli#multiple-schemas",
      );
    }
    const result = await generateSchema(new URL(input, CWD), {
      ...flags,
      redocly,
      silent: outputType === OUTPUT_STDOUT,
    });
    if (outputType === OUTPUT_STDOUT) {
      // if stdout, (still) don’t log anything to console!
      process.stdout.write(result);
    } else {
      const outFile = normalizeOutput(flags.output);
      checkStaleOutput(result, outFile);
      fs.mkdirSync(new URL(".", outFile), { recursive: true });
      fs.writeFileSync(outFile, result, "utf8");
      done(input, flags.output, performance.now() - timeStart);
    }
  }
}

main();
