import { performance } from "node:perf_hooks";
import ts from "typescript";
import { addJSDocComment, oapiRef, stringToAST, tsIntersection, tsModifiers, tsPropertyIndex } from "../lib/ts.js";
import { createRef, debug, getEntries } from "../lib/utils.js";
import type { GlobalContext, OperationObject, ParameterObject, PathItemObject, PathsObject } from "../types.js";
import transformPathItemObject, { METHODS } from "./path-item-object.js";

const PATH_PARAM_RE = /\{[^}]+\}/g;

/** Key in the type of the paths, either an exact path or a template literal like `/user/${string}` */
interface PathKey {
  /** Matches everything that the key accepts */
  pattern: RegExp;
  /** Something that only matches the keys that accept everything that this key does */
  sample: string;
}

/** The pattern and sample for each type of param. U+FFFF is a string that is neither a number, a boolean, nor a part of a path */
const PARAM_KEYS = {
  string: { pattern: ".*", sample: "\uFFFF" },
  number: { pattern: "-?[\\d.]+", sample: "1" },
  boolean: { pattern: "(?:true|false)", sample: "true" },
};

/**
 * Transform the PathsObject node (4.8.8)
 * @see https://spec.openapis.org/oas/v3.1.0#operation-object
 */
export default function transformPathsObject(pathsObject: PathsObject, ctx: GlobalContext): ts.TypeNode {
  const type: { key: PathKey; element: ts.TypeElement }[] = [];
  for (const [url, pathItemObject] of getEntries(pathsObject, ctx)) {
    if (!pathItemObject || typeof pathItemObject !== "object") {
      continue;
    }

    const pathT = performance.now();

    // handle $ref
    if ("$ref" in pathItemObject) {
      const property = ts.factory.createPropertySignature(
        /* modifiers     */ tsModifiers({ readonly: ctx.immutable }),
        /* name          */ tsPropertyIndex(url),
        /* questionToken */ undefined,
        /* type          */ oapiRef(pathItemObject.$ref),
      );
      addJSDocComment(pathItemObject, property);
      type.push({ key: createPathKey(url), element: property });
    } else {
      const pathItemType = transformPathItemObject(pathItemObject, {
        path: createRef(["paths", url]),
        ctx,
      });

      // pathParamsAsTypes
      if (ctx.pathParamsAsTypes && url.includes("{")) {
        const pathParams = extractPathParams(pathItemObject, ctx);
        const matches = url.match(PATH_PARAM_RE);
        const paramTypes: (keyof typeof PARAM_KEYS)[] = [];
        // escape everything outside of the params, which are replaced below
        let rawPath = `\`${url.replace(/(\{[^}]+\})|[\\`]|\$(?=\{)/g, (char, param) => param ?? `\\${char}`)}\``;
        if (matches) {
          for (const match of matches) {
            const paramName = match.slice(1, -1);
            const param = pathParams[paramName];
            switch (param?.schema?.type) {
              case "number":
              case "integer":
                paramTypes.push("number");
                break;
              case "boolean":
                paramTypes.push("boolean");
                break;
              default:
                paramTypes.push("string");
                break;
            }
            rawPath = rawPath.replace(match, `\${${paramTypes.at(-1)}}`);
          }
          // TypeScript turns a template literal with only booleans into exact strings, which can’t be an index signature
          if (paramTypes.every((paramType) => paramType === "boolean")) {
            let exactUrls = [url];
            for (const match of matches) {
              exactUrls = exactUrls.flatMap((exactUrl) =>
                ["true", "false"].map((value) => exactUrl.replace(match, value)),
              );
            }
            for (const exactUrl of exactUrls) {
              type.push({
                key: createPathKey(exactUrl),
                element: ts.factory.createPropertySignature(
                  /* modifiers     */ tsModifiers({ readonly: ctx.immutable }),
                  /* name          */ tsPropertyIndex(exactUrl),
                  /* questionToken */ undefined,
                  /* type          */ pathItemType,
                ),
              });
            }
            continue;
          }
          // note: creating a string template literal’s AST manually is hard!
          // just pass an arbitrary string to TS
          const pathType = (stringToAST(rawPath)[0] as any)?.expression;
          if (pathType) {
            type.push({
              key: createPathKey(url, paramTypes),
              element: ts.factory.createIndexSignature(
                /* modifiers     */ tsModifiers({ readonly: ctx.immutable }),
                /* parameters    */ [
                  ts.factory.createParameterDeclaration(
                    /* modifiers      */ undefined,
                    /* dotDotDotToken */ undefined,
                    /* name           */ "path",
                    /* questionToken  */ undefined,
                    /* type           */ pathType,
                    /* initializer    */ undefined,
                  ),
                ],
                /* type          */ pathItemType,
              ),
            });
            continue;
          }
        }
      }

      type.push({
        key: createPathKey(url),
        element: ts.factory.createPropertySignature(
          /* modifiers     */ tsModifiers({ readonly: ctx.immutable }),
          /* name          */ tsPropertyIndex(url),
          /* questionToken */ undefined,
          /* type          */ pathItemType,
        ),
      });

      debug(`Transformed path "${url}"`, "ts", performance.now() - pathT);
    }
  }

  if (!ctx.pathParamsAsTypes) {
    return ts.factory.createTypeLiteralNode(type.map(({ element }) => element));
  }

  // If a path matches another one (e.g. `/user/me` and `/user/${string}`), TypeScript requires its type to be
  // assignable to the type of the other one. An intersection of types without such paths doesn’t have that limit.
  const layers: (typeof type)[] = [];
  for (const entry of type) {
    const layer = layers.find((entries) => !entries.some(({ key }) => isConflict(key, entry.key)));
    if (layer) {
      layer.push(entry);
    } else {
      layers.push([entry]);
    }
  }
  return layers.length > 1
    ? tsIntersection(layers.map((entries) => ts.factory.createTypeLiteralNode(entries.map(({ element }) => element))))
    : ts.factory.createTypeLiteralNode(type.map(({ element }) => element));
}

function createPathKey(url: string, paramTypes?: (keyof typeof PARAM_KEYS)[]): PathKey {
  const parts = paramTypes ? url.split(PATH_PARAM_RE) : [url];
  let pattern = "";
  let sample = "";
  for (const [i, part] of parts.entries()) {
    pattern += part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    sample += part;
    if (paramTypes?.[i]) {
      pattern += PARAM_KEYS[paramTypes[i]].pattern;
      sample += PARAM_KEYS[paramTypes[i]].sample;
    }
  }
  return { pattern: new RegExp(`^${pattern}$`), sample };
}

function isConflict(a: PathKey, b: PathKey): boolean {
  return a.pattern.test(b.sample) || b.pattern.test(a.sample);
}

function extractPathParams(pathItemObject: PathItemObject, ctx: GlobalContext) {
  const params: Record<string, ParameterObject> = {};
  for (const p of pathItemObject.parameters ?? []) {
    const resolved = "$ref" in p && p.$ref ? ctx.resolve<ParameterObject>(p.$ref) : (p as ParameterObject);
    if (resolved && resolved.in === "path") {
      params[resolved.name] = resolved;
    }
  }
  const operations = [
    ...METHODS.map((method) => pathItemObject[method]),
    ...Object.values(pathItemObject.additionalOperations ?? {}),
  ];
  for (const operation of operations) {
    const resolvedMethod = operation && "$ref" in operation ? ctx.resolve<OperationObject>(operation.$ref) : operation;
    if (resolvedMethod?.parameters) {
      for (const p of resolvedMethod.parameters) {
        const resolvedParam = "$ref" in p && p.$ref ? ctx.resolve<ParameterObject>(p.$ref) : (p as ParameterObject);
        if (resolvedParam && resolvedParam.in === "path") {
          params[resolvedParam.name] = resolvedParam;
        }
      }
    }
  }
  return params;
}
