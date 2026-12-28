import ts from "typescript";
import { addJSDocComment, NEVER, oapiRef, QUESTION_TOKEN, tsModifiers, tsPropertyIndex } from "../lib/ts.js";
import { createRef, getEntries } from "../lib/utils.js";
import type {
  OperationObject,
  ParameterObject,
  PathItemObject,
  ReferenceObject,
  TransformNodeOptions,
} from "../types.js";
import transformOperationObject, { injectOperationObject } from "./operation-object.js";
import { transformParametersArray } from "./parameters-array.js";

export type Method = "get" | "put" | "post" | "delete" | "options" | "head" | "patch" | "trace" | "query";

export const METHODS: Method[] = ["get", "put", "post", "delete", "options", "head", "patch", "trace", "query"];

/**
 * Transform PathItem nodes (4.8.9)
 * @see https://spec.openapis.org/oas/v3.1.0#path-item-object
 */
export default function transformPathItemObject(pathItem: PathItemObject, options: TransformNodeOptions): ts.TypeNode {
  const type: ts.TypeElement[] = [];

  // parameters
  type.push(
    ...transformParametersArray(pathItem.parameters ?? [], {
      ...options,
      path: createRef([options.path, "parameters"]),
    }),
  );

  // methods
  for (const method of METHODS) {
    // query was added in 3.2, so leave it out of the paths that don’t have it
    if (method === "query" && !pathItem.query) {
      continue;
    }
    type.push(transformOperation(method, pathItem[method], pathItem, createRef([options.path, method]), options));
  }

  // custom methods
  if (pathItem.additionalOperations) {
    type.push(
      ts.factory.createPropertySignature(
        /* modifiers     */ tsModifiers({ readonly: options.ctx.immutable }),
        /* name          */ tsPropertyIndex("additionalOperations"),
        /* questionToken */ undefined,
        /* type          */ ts.factory.createTypeLiteralNode(
          getEntries(pathItem.additionalOperations, options.ctx).map(([method, operationObject]) =>
            transformOperation(
              method,
              operationObject,
              pathItem,
              createRef([options.path, "additionalOperations", method]),
              options,
            ),
          ),
        ),
      ),
    );
  }

  return ts.factory.createTypeLiteralNode(type);
}

/** Transform one method of a PathItem */
function transformOperation(
  method: string,
  operationObject: OperationObject | ReferenceObject | undefined,
  pathItem: PathItemObject,
  path: string,
  options: TransformNodeOptions,
): ts.PropertySignature {
  if (
    !operationObject ||
    (options.ctx.excludeDeprecated &&
      ("$ref" in operationObject ? options.ctx.resolve<OperationObject>(operationObject.$ref) : operationObject)
        ?.deprecated)
  ) {
    return ts.factory.createPropertySignature(
      /* modifiers     */ tsModifiers({ readonly: options.ctx.immutable }),
      /* name          */ tsPropertyIndex(method),
      /* questionToken */ QUESTION_TOKEN,
      /* type          */ NEVER,
    );
  }

  // fold top-level PathItem parameters into method-level, with the latter overriding the former
  const keyedParameters: Record<string, ParameterObject | ReferenceObject> = {};
  if (!("$ref" in operationObject)) {
    // important: OperationObject parameters come last, and will override any conflicts with PathItem parameters
    for (const parameter of [...(pathItem.parameters ?? []), ...(operationObject.parameters ?? [])]) {
      // fix: #1798, use unique key
      const name =
        "$ref" in parameter
          ? `${options.ctx.resolve<ParameterObject>(parameter.$ref)?.in}-${options.ctx.resolve<ParameterObject>(parameter.$ref)?.name}`
          : `${parameter.in}-${parameter.name}`;
      if (name) {
        keyedParameters[name] = parameter;
      }
    }
  }

  let operationType: ts.TypeNode;
  if ("$ref" in operationObject) {
    operationType = oapiRef(operationObject.$ref);
  }
  // if operationId exists, move into an `operations` export and pass the reference in here
  else if (operationObject.operationId) {
    // workaround for issue caused by redocly ref parsing: https://github.com/openapi-ts/openapi-typescript/issues/1542
    const operationId = operationObject.operationId.replace(HASH_RE, "/");
    operationType = oapiRef(createRef(["operations", operationId]));
    injectOperationObject(
      operationId,
      { ...operationObject, parameters: Object.values(keyedParameters) },
      { ...options, path },
    );
  } else {
    operationType = ts.factory.createTypeLiteralNode(
      transformOperationObject(
        { ...operationObject, parameters: Object.values(keyedParameters) },
        { ...options, path },
      ),
    );
  }
  const property = ts.factory.createPropertySignature(
    /* modifiers     */ tsModifiers({ readonly: options.ctx.immutable }),
    /* name          */ tsPropertyIndex(method),
    /* questionToken */ undefined,
    /* type          */ operationType,
  );
  addJSDocComment(operationObject, property);
  return property;
}

const HASH_RE = /#/g;
