import path from "node:path";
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
import { debug, error, escapeControlChars, warn } from "./utils.js";

export interface ValidateAndBundleOptions {
  redoc: RedoclyConfig;
  silent: boolean;
  cwd?: URL;
}

interface ParseSchemaOptions {
  absoluteRef: string;
  resolver: BaseResolver;
  /** Is this the content of a stream or Buffer? If so, don’t load it as a URL */
  isContent?: boolean;
}

class RefResolver extends BaseResolver {
  /** Folder that local files have to be in, if limited */
  dir?: string;

  constructor(config: RedoclyConfig["resolve"], dir?: string) {
    super({ ...config, http: { ...config.http, customFetch: createFetch(config.http.customFetch ?? fetch) } });
    this.dir = dir;
  }

  override async loadExternalRef(absoluteRef: string): Promise<Source> {
    if (this.dir && !/^(https?|data):/.test(absoluteRef)) {
      const file = absoluteRef.startsWith("file:") ? fileURLToPath(absoluteRef) : absoluteRef;
      const relative = path.relative(this.dir, file);
      if (path.isAbsolute(relative) || /^\.\.([\\/]|$)/.test(relative)) {
        throw new ResolveError(new Error(`access to the local file ${absoluteRef} isn’t allowed`));
      }
    }
    return super.loadExternalRef(absoluteRef);
  }

  /** Normalize URLs, because `resolve.http.headers` patterns are matched against the text of the URL */
  override resolveExternalRef(base: string | null, ref: string): string {
    const absoluteRef = super.resolveExternalRef(base, ref);
    return /^https?:/.test(absoluteRef) && URL.canParse(absoluteRef) ? new URL(absoluteRef).href : absoluteRef;
  }
}

/** Don’t send `resolve.http.headers` along when redirected to another origin */
function createFetch(customFetch: Function) {
  return async (url: string, init: RequestInit): Promise<Response> => {
    for (let redirects = 0; redirects <= 20; redirects++) {
      if (Object.keys(init.headers ?? {}).length === 0) {
        return customFetch(url, init);
      }
      const response: Response = await customFetch(url, { ...init, redirect: "manual" });
      const location = response.status >= 300 && response.status < 400 && response.headers.get("Location");
      if (!location) {
        return response;
      }
      const nextURL = new URL(location, url);
      if (nextURL.origin !== new URL(url).origin) {
        init = { ...init, headers: {} };
      }
      url = nextURL.href;
    }
    throw new Error("too many redirects");
  };
}

export async function parseSchema(
  schema: unknown,
  { absoluteRef, resolver, isContent }: ParseSchemaOptions,
): Promise<Document> {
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
    return parseSchema((await text(schema)).trim(), { absoluteRef, resolver, isContent: true });
  }
  if (schema instanceof Buffer) {
    return parseSchema(schema.toString("utf8"), { absoluteRef, resolver, isContent: true });
  }
  if (typeof schema === "string") {
    // URL
    if (!isContent && (schema.startsWith("http://") || schema.startsWith("https://") || schema.startsWith("file://"))) {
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

function _processProblems(allProblems: NormalizedProblem[], options: { silent: boolean }) {
  // problems listed in `.redocly.lint-ignore.yaml` are still returned, but marked as ignored
  const problems = allProblems.filter((problem) => !problem.ignored);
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
      throw new Error(escapeControlChars(errorMessage));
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
  // only a URL is loaded by the resolver. Other schemas have no location, so limit the files they can reference
  if (resolver.getFiles().size === 0) {
    resolver.dir = path.dirname(document.source.absoluteRef);
  }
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
    throw new Error(escapeControlChars(`Unsupported OpenAPI version: ${openapi}`));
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
    externalRefResolver: new RefResolver(options.redoc.resolve, resolver.dir),
  });
  _processProblems(bundled.problems, options);
  debug("Bundled schema", "bundle", performance.now() - redocBundleT);

  return bundled.bundle.parsed as OpenAPI3;
}
