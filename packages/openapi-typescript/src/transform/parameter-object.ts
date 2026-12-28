import type ts from "typescript";
import { STRING } from "../lib/ts.js";
import type { MediaTypeObject, ParameterObject, TransformNodeOptions } from "../types.js";
import transformMediaTypeObject from "./media-type-object.js";
import transformSchemaObject from "./schema-object.js";

/**
 * Transform ParameterObject nodes (4.8.12)
 * @see https://spec.openapis.org/oas/v3.1.0#parameter-object
 */
export default function transformParameterObject(
  parameterObject: ParameterObject,
  options: TransformNodeOptions,
): ts.TypeNode {
  // the content describes the whole query string, which has a single media type
  if (parameterObject.in === "querystring") {
    const [mediaType] = Object.values(parameterObject.content ?? {});
    if (mediaType) {
      return transformMediaTypeObject(mediaType as MediaTypeObject, options);
    }
  }
  return parameterObject.schema ? transformSchemaObject(parameterObject.schema, options) : STRING; // assume a parameter is a string by default rather than "unknown"
}
