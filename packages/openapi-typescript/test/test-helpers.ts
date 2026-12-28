import { createConfig } from "@redocly/openapi-core";
import ts from "typescript";
import openapiTS, { astToString, type OpenAPITSOptions } from "../src/index.js";
import { resolveRef } from "../src/lib/utils.js";
import type { GlobalContext, OpenAPI3, TransformNodeOptions } from "../src/types.js";

/** Default options for all transform* functions */
export const DEFAULT_CTX: GlobalContext = {
  additionalProperties: false,
  alphabetize: false,
  arrayLength: false,
  defaultNonNullable: true,
  discriminators: {
    objects: {},
    refsHandled: [],
  },
  emptyObjectsUnknown: false,
  enum: false,
  enumValues: false,
  conditionalEnums: false,
  dedupeEnums: false,
  excludeDeprecated: false,
  exportType: false,
  immutable: false,
  injectFooter: [],
  pathParamsAsTypes: false,
  postTransform: undefined,
  propertiesRequiredByDefault: false,
  rootTypes: false,
  rootTypesNoSchemaPrefix: false,
  rootTypesKeepCasing: false,
  redoc: await createConfig(),
  resolve($ref) {
    return resolveRef({}, $ref, { silent: false });
  },
  silent: true,
  transform: undefined,
  transformProperty: undefined,
  makePathsEnum: false,
  generatePathParams: false,
  readWriteMarkers: false,
};

/** Generic test case */
export type TestCase<T = any, O = TransformNodeOptions> = [
  string,
  {
    /**
     * The OpenAPI schema.  * Typing as `any` is good because it lets us test
     * any invalid or unexpected formats without fighting with TypeScript.
     */
    given: T;
    /**
     * The expected TypeScript output. Be mindful of indentation and
     * parentheses!
     */
    want: string | URL;
    /**
     * Transform options.
     */
    options?: O;
    /**
     * Options for Vitest
     */
    ci?: { timeout?: number; skipIf?: boolean };
  },
];

/** Generate TypeScript code from the given parts of a schema */
export async function generate(schema: Partial<OpenAPI3>, options?: OpenAPITSOptions): Promise<string> {
  const info = { title: "Test", version: "1.0" };
  return astToString(await openapiTS({ openapi: "3.1.0", info, ...schema }, { silent: true, ...options }));
}

/** Type check TypeScript code, and return the errors */
export function getTypeErrors(code: string): string[] {
  const fileName = "generated.ts";
  const options: ts.CompilerOptions = { noEmit: true, strict: true, target: ts.ScriptTarget.ESNext, types: [] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile } = host;
  host.getSourceFile = (name, ...args) =>
    name === fileName ? ts.createSourceFile(name, code, ts.ScriptTarget.ESNext) : getSourceFile(name, ...args);
  return ts
    .getPreEmitDiagnostics(ts.createProgram([fileName], options, host))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));
}
