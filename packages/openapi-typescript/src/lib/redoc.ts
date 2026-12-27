import { performance } from "node:perf_hooks";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import {
  BaseResolver,
  bundle,
  type Document,
  lintDocument,
  makeDocumentFromString,
  type NormalizedProblem,
  type Config as RedoclyConfig,
  ResolveError,
  Source,
  YamlParseError,
} from "@redocly/openapi-core";
import type { OpenAPI3 } from "../types.js";
import { debug, error, warn } from "./utils.js";

export interface ValidateAndBundleOptions {
  redoc: RedoclyConfig;
  silent: boolean;
  cwd?: URL;
}

interface ParseSchemaOptions {
  absoluteRef: string;
  resolver: BaseResolver;
}

class RefResolver extends BaseResolver {
  /** Normalize URLs, because `resolve.http.headers` patterns are matched against the text of the URL */
  override resolveExternalRef(base: string | null, ref: string): string {
    const absoluteRef = super.resolveExternalRef(base, ref);
    return /^https?:/.test(absoluteRef) && URL.canParse(absoluteRef) ? new URL(absoluteRef).href : absoluteRef;
  }
}

export async function parseSchema(schema: unknown, { absoluteRef, resolver }: ParseSchemaOptions): Promise<Document> {
  if (!schema) {
    throw new Error("Can’t parse empty schema");
  }
  if (schema instanceof URL) {
    const ref = schema.protocol === "file:" ? fileURLToPath(schema) : schema.href;
    try {
      const result = await resolver.resolveDocument(null, ref, true);
      if (result instanceof Error) {
        throw result;
      }
      return result;
    } catch (error) {
      throw error instanceof ResolveError || error instanceof YamlParseError ? error.originalError : error;
    }
  }
  if (schema instanceof Readable) {
    return parseSchema((await text(schema)).trim(), { absoluteRef, resolver });
  }
  if (schema instanceof Buffer) {
    return parseSchema(schema.toString("utf8"), { absoluteRef, resolver });
  }
  if (typeof schema === "string") {
    // URL
    if (schema.startsWith("http://") || schema.startsWith("https://") || schema.startsWith("file://")) {
      return parseSchema(new URL(schema), { absoluteRef, resolver });
    }
    // JSON
    if (schema[0] === "{") {
      return {
        source: new Source(absoluteRef, schema, "application/json"),
        parsed: JSON.parse(schema),
      };
    }
    // YAML
    return makeDocumentFromString(schema, absoluteRef);
  }
  if (typeof schema === "object" && !Array.isArray(schema)) {
    return {
      source: new Source(absoluteRef, JSON.stringify(schema), "application/json"),
      parsed: schema,
    };
  }
  throw new Error(`Expected string, object, or Buffer. Got ${Array.isArray(schema) ? "Array" : typeof schema}`);
}

function _processProblems(problems: NormalizedProblem[], options: { silent: boolean }) {
  if (problems.length) {
    let errorMessage: string | undefined;
    for (const problem of problems) {
      const problemLocation = problem.location?.[0].pointer;
      const problemMessage = problemLocation ? `${problem.message} at ${problemLocation}` : problem.message;
      if (problem.severity === "error") {
        errorMessage = problemMessage;
        error(problemMessage);
      } else {
        warn(problemMessage, options.silent);
      }
    }
    if (errorMessage) {
      throw new Error(errorMessage);
    }
  }
}

/**
 * Validate an OpenAPI schema and flatten into a single schema using Redocly CLI
 */
export async function validateAndBundle(
  source: string | URL | OpenAPI3 | Readable | Buffer,
  options: ValidateAndBundleOptions,
): Promise<OpenAPI3> {
  const redocParseT = performance.now();
  const absoluteRef = fileURLToPath(options.cwd ?? new URL(`file://${process.cwd()}/`));
  const resolver = new RefResolver(options.redoc.resolve);
  let document = await parseSchema(source, {
    absoluteRef,
    resolver,
  });
  debug("Parsed schema", "redoc", performance.now() - redocParseT);

  // 1. check for OpenAPI 3 or greater
  const { openapi, swagger } = (document.parsed ?? {}) as { openapi?: string; swagger?: unknown };
  if (swagger) {
    throw new Error("Unsupported Swagger version: 2.x. Use OpenAPI 3.x instead.");
  }
  if (!openapi) {
    throw new Error("Unsupported schema format, expected `openapi: 3.x`");
  }
  const openapiVersion = Number.parseFloat(openapi);
  if (Number.isNaN(openapiVersion) || openapiVersion < 3 || openapiVersion >= 4) {
    throw new Error(`Unsupported OpenAPI version: ${openapi}`);
  }

  // Redocly 2 requires a patch version. Keep accepting the shorthand supported by the generator.
  if (/^3\.[012]$/.test(openapi)) {
    document = { ...document, parsed: { ...(document.parsed as OpenAPI3), openapi: `${openapi}.0` } };
  }

  // 2. lint
  const redocLintT = performance.now();
  const problems = await lintDocument({
    document,
    config: options.redoc,
    externalRefResolver: resolver,
  });
  _processProblems(problems, options);
  debug("Linted schema", "lint", performance.now() - redocLintT);

  // 3. bundle
  const redocBundleT = performance.now();
  const bundled = await bundle({
    config: options.redoc,
    dereference: false,
    doc: document,
    externalRefResolver: new RefResolver(options.redoc.resolve),
  });
  _processProblems(bundled.problems, options);
  debug("Bundled schema", "bundle", performance.now() - redocBundleT);

  return bundled.bundle.parsed as OpenAPI3;
}
