import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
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
}

/** Link-local addresses, which serve the metadata and credentials of cloud hosts */
const LINK_LOCAL = new BlockList();
/** Addresses that can’t be reached from the internet */
const INTERNAL = new BlockList();
for (const list of [LINK_LOCAL, INTERNAL]) {
  list.addSubnet("169.254.0.0", 16);
  list.addSubnet("fe80::", 10, "ipv6");
}
INTERNAL.addSubnet("0.0.0.0", 8);
INTERNAL.addSubnet("10.0.0.0", 8);
INTERNAL.addSubnet("100.64.0.0", 10);
INTERNAL.addSubnet("127.0.0.0", 8);
INTERNAL.addSubnet("172.16.0.0", 12);
INTERNAL.addSubnet("192.168.0.0", 16);
INTERNAL.addSubnet("::", 127, "ipv6"); // :: and ::1
INTERNAL.addSubnet("fc00::", 7, "ipv6");

async function isHostIn(list: BlockList, url: string): Promise<boolean> {
  const hostname = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(hostname, { all: true }).catch(() => []); // if unknown, let the request itself fail
  return addresses.some(({ address, family }) => list.check(address, family === 6 ? "ipv6" : "ipv4"));
}

/** What the $refs of a schema can load */
interface RefAccess {
  /** Folders whose files can be referenced, except for hidden files */
  dirs: string[];
  /** Can YAML and JSON files outside of `dirs` be referenced? */
  allowOutside: boolean;
  blockedHosts: BlockList;
}

class RefResolver extends BaseResolver {
  /** No limits if undefined, to load the schema itself */
  access?: RefAccess;

  constructor(config: RedoclyConfig["resolve"], access?: RefAccess) {
    super(config);
    this.access = access;
    const customFetch = config.http.customFetch ?? fetch;
    this.config = { ...config, http: { ...config.http, customFetch: this.#createFetch(customFetch) } };
  }

  override async loadExternalRef(absoluteRef: string): Promise<Source> {
    if (this.access && !/^(https?|data):/.test(absoluteRef)) {
      const file = absoluteRef.startsWith("file:") ? fileURLToPath(absoluteRef) : absoluteRef;
      const isInDirs = this.access.dirs.some((dir) => {
        const relative = path.relative(dir, file);
        return !path.isAbsolute(relative) && !/(^|[\\/])\./.test(relative); // starts with ".." if outside
      });
      const isText = !/\.(ya?ml|json)$/i.test(file); // copied into the output as is
      if (this.access.allowOutside ? isText && !isInDirs : isText || !isInDirs) {
        throw new ResolveError(new Error(`access to the local file ${absoluteRef} isn’t allowed`));
      }
    }
    return super.loadExternalRef(absoluteRef);
  }

  /** Follow redirects one by one, to check the host of each */
  #createFetch(customFetch: Function) {
    return async (url: string, init: RequestInit): Promise<Response> => {
      if (!this.access) {
        return customFetch(url, init);
      }
      for (let redirects = 0; redirects <= 20; redirects++) {
        if (/^https?:/.test(url) && (await isHostIn(this.access.blockedHosts, url))) {
          throw new Error(`access to the internal address ${url} isn’t allowed`);
        }
        const response: Response = await customFetch(url, { ...init, redirect: "manual" });
        const location = response.status >= 300 && response.status < 400 && response.headers.get("Location");
        if (!location) {
          return response;
        }
        const nextURL = new URL(location, url);
        if (nextURL.origin !== new URL(url).origin) {
          init = {}; // headers are only meant for the first host
        }
        url = nextURL.href;
      }
      throw new Error("too many redirects");
    };
  }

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
  // only a URL is loaded by the resolver, other sources have no location
  const isInline = resolver.getFiles().size === 0;
  const rootRef = document.source.absoluteRef;
  const isPublic = isInline || (/^https?:/.test(rootRef) && !(await isHostIn(INTERNAL, rootRef)));
  resolver.access = {
    dirs: isInline ? [path.dirname(rootRef)] : [path.dirname(rootRef), absoluteRef],
    allowOutside: !isInline,
    blockedHosts: isPublic ? INTERNAL : LINK_LOCAL,
  };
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
    externalRefResolver: new RefResolver(options.redoc.resolve, resolver.access),
  });
  _processProblems(bundled.problems, options);
  debug("Bundled schema", "bundle", performance.now() - redocBundleT);

  return bundled.bundle.parsed as OpenAPI3;
}
