import { performance } from "node:perf_hooks";
import ts from "typescript";
import { addJSDocComment, oapiRef, stringToAST, tsIntersection, tsModifiers, tsPropertyIndex } from "../lib/ts.js";
import { createRef, debug, getEntries } from "../lib/utils.js";
import type { GlobalContext, OperationObject, ParameterObject, PathItemObject, PathsObject } from "../types.js";
import transformPathItemObject, { METHODS } from "./path-item-object.js";

const PATH_PARAM_RE = /\{[^}]+\}/g;

interface PathEntry {
  element: ts.TypeElement;
  /** Matches all paths of the element */
  pattern: RegExp;
  /** One of its paths, that only matches the pattern of another entry if (nearly) all of them do */
  sample: string;
}

/** Pattern and sample of each type in a template literal. U+FFFF is a string that isn’t a number, a boolean or a part of a path */
const TEMPLATE_TYPES: Record<string, [pattern: string, sample: string]> = {
  "${string}": [".*", "\uFFFF"],
  "${number}": ["-?[\\d.]+", "1"],
  "${boolean}": ["(?:true|false)", "true"],
};

/**
 * Transform the PathsObject node (4.8.8)
 * @see https://spec.openapis.org/oas/v3.1.0#operation-object
 */
export default function transformPathsObject(pathsObject: PathsObject, ctx: GlobalContext): ts.TypeNode {
  const entries: PathEntry[] = [];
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
      entries.push(createPathEntry(url, property));
    } else {
      const pathItemType = transformPathItemObject(pathItemObject, {
        path: createRef(["paths", url]),
        ctx,
      });

      let exactUrls = [url];

      // pathParamsAsTypes
      if (ctx.pathParamsAsTypes && url.includes("{")) {
        const pathParams = extractPathParams(pathItemObject, ctx);
        const matches = url.match(PATH_PARAM_RE);
        // escape everything outside of the params, which are replaced below
        let rawPath = `\`${url.replace(/(\{[^}]+\})|[\\`]|\$(?=\{)/g, (char, param) => param ?? `\\${char}`)}\``;
        if (matches) {
          for (const match of matches) {
            const paramName = match.slice(1, -1);
            const param = pathParams[paramName];
            switch (param?.schema?.type) {
              case "number":
              case "integer":
                rawPath = rawPath.replace(match, "${number}");
                break;
              case "boolean":
                rawPath = rawPath.replace(match, "${boolean}");
                break;
              default:
                rawPath = rawPath.replace(match, "${string}");
                break;
            }
          }
          // note: creating a string template literal’s AST manually is hard!
          // just pass an arbitrary string to TS
          const pathType = (stringToAST(rawPath)[0] as any)?.expression;
          if (/\$\{(?!boolean\})/.test(rawPath) && pathType) {
            const signature = ts.factory.createIndexSignature(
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
            );
            entries.push(createPathEntry(rawPath.slice(1, -1), signature));
            continue;
          }
          // only booleans are the same as a union of exact paths, which can’t be an index signature
          exactUrls = matches.reduce(
            (urls, match) => urls.flatMap((path) => [path.replace(match, "true"), path.replace(match, "false")]),
            exactUrls,
          );
        }
      }

      for (const exactUrl of exactUrls) {
        const property = ts.factory.createPropertySignature(
          /* modifiers     */ tsModifiers({ readonly: ctx.immutable }),
          /* name          */ tsPropertyIndex(exactUrl),
          /* questionToken */ undefined,
          /* type          */ pathItemType,
        );
        entries.push(createPathEntry(exactUrl, property));
      }

      debug(`Transformed path "${url}"`, "ts", performance.now() - pathT);
    }
  }

  // If a path matches another one (e.g. `/user/me` and `/user/${string}`), TypeScript requires its type to be
  // assignable to the type of the other one. An intersection of types without such paths doesn’t have that limit.
  const layers: PathEntry[][] = [[]];
  for (const entry of entries) {
    const layer = layers.find((others) => !ctx.pathParamsAsTypes || !others.some((other) => isConflict(entry, other)));
    if (layer) {
      layer.push(entry);
    } else {
      layers.push([entry]);
    }
  }
  return tsIntersection(layers.map((layer) => ts.factory.createTypeLiteralNode(layer.map(({ element }) => element))));
}

/** @param path Exact path, or the contents of a template literal */
function createPathEntry(path: string, element: ts.TypeElement): PathEntry {
  const parts = path.split(/(\$\{(?:string|number|boolean)\})/);
  return {
    element,
    pattern: new RegExp(`^${parts.map((part) => TEMPLATE_TYPES[part]?.[0] ?? RegExp.escape(part)).join("")}$`),
    sample: parts.map((part) => TEMPLATE_TYPES[part]?.[1] ?? part).join(""),
  };
}

function isConflict(a: PathEntry, b: PathEntry): boolean {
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
