import ts from "typescript";
import { parseRefPointer } from "../lib/ref.js";
import {
  addJSDocComment,
  BOOLEAN,
  NEVER,
  NULL,
  NUMBER,
  oapiRef,
  QUESTION_TOKEN,
  STRING,
  tsArrayLiteralExpression,
  tsEnum,
  tsIntersection,
  tsIsPrimitive,
  tsLiteral,
  tsModifiers,
  tsNullable,
  tsOmit,
  tsPropertyIndex,
  tsRecord,
  tsUnion,
  tsWithRequired,
  UNDEFINED,
  UNKNOWN,
} from "../lib/ts.js";
import {
  createDiscriminatorProperty,
  createRef,
  discriminatorSourceEnums,
  getEntries,
  isDefaultMapping,
} from "../lib/utils.js";
import type { ReferenceObject, SchemaObject, TransformNodeOptions } from "../types.js";

/**
 * Transform SchemaObject nodes (4.8.24)
 * @see https://spec.openapis.org/oas/v3.1.0#schema-object
 */
export default function transformSchemaObject(
  schemaObject: SchemaObject | ReferenceObject,
  options: TransformNodeOptions,
  fromAdditionalProperties = false,
): ts.TypeNode {
  const type = transformSchemaObjectWithComposition(schemaObject, options, fromAdditionalProperties);
  if (typeof options.ctx.postTransform === "function") {
    const postTransformResult = options.ctx.postTransform(type, options);
    if (postTransformResult) {
      return postTransformResult;
    }
  }
  return type;
}

/**
 * Transform SchemaObjects
 */
export function transformSchemaObjectWithComposition(
  schemaObject: SchemaObject | ReferenceObject,
  options: TransformNodeOptions,
  fromAdditionalProperties = false,
): ts.TypeNode {
  /**
   * Unexpected types & edge cases
   */

  // missing/falsy type returns `never`
  if (!schemaObject) {
    return NEVER;
  }
  // `true` returns `unknown` (this exists, but is untyped)
  if ((schemaObject as unknown) === true) {
    return UNKNOWN;
  }
  // for any other unexpected type, throw error
  if (Array.isArray(schemaObject) || typeof schemaObject !== "object") {
    throw new Error(
      `Expected SchemaObject, received ${Array.isArray(schemaObject) ? "Array" : typeof schemaObject} at ${options.path}`,
    );
  }

  /**
   * ReferenceObject
   */
  if ("$ref" in schemaObject) {
    return oapiRef(schemaObject.$ref);
  }

  /**
   * const (valid for any type)
   */
  if (schemaObject.const !== null && schemaObject.const !== undefined) {
    return tsLiteral(schemaObject.const);
  }

  /**
   * enum (non-objects)
   * note: enum is valid for any type, but for objects, handle in oneOf below
   */
  if (
    Array.isArray(schemaObject.enum) &&
    (!("type" in schemaObject) || schemaObject.type !== "object") &&
    !("properties" in schemaObject)
  ) {
    const hasAdditionalProperties = "additionalProperties" in schemaObject && !!schemaObject.additionalProperties;

    if (!hasAdditionalProperties || (schemaObject.type === "string" && hasAdditionalProperties)) {
      // hoist enum to top level if string/number enum and option is enabled
      if (shouldTransformToTsEnum(options, schemaObject)) {
        const sourceMembers = getSourceEnumMembers(schemaObject, options);
        if (sourceMembers) {
          return tsUnion(sourceMembers);
        }

        let enumName = parseRefPointer(options.path ?? "").join("/");
        // allow #/components/schemas to have simpler names
        enumName = enumName.replace("components/schemas", "");
        const metadata = schemaObject.enum.map((_, i) => ({
          name: schemaObject["x-enum-varnames"]?.[i] ?? schemaObject["x-enumNames"]?.[i],
          description: schemaObject["x-enum-descriptions"]?.[i] ?? schemaObject["x-enumDescriptions"]?.[i],
        }));

        // enums can contain null values, but dont want to output them
        let hasNull = isNullable(schemaObject);
        const validSchemaEnums = schemaObject.enum.filter((enumValue) => {
          if (enumValue === null) {
            hasNull = true;
            return false;
          }

          return true;
        });
        const enumType = tsEnum(enumName, validSchemaEnums as (string | number)[], metadata, {
          shouldCache: options.ctx.dedupeEnums,
          export: true,
          // readonly: TS enum do not support the readonly modifier
        });
        if (!options.ctx.injectFooter.includes(enumType)) {
          options.ctx.injectFooter.push(enumType);
        }
        const ref = ts.factory.createTypeReferenceNode(enumType.name);

        const finalType: ts.TypeNode = hasNull ? tsUnion([ref, NULL]) : ref;

        return applyAdditionalPropertiesToEnum(hasAdditionalProperties, finalType, schemaObject);
      }

      const enumType = schemaObject.enum.map(tsLiteral);
      if (isNullable(schemaObject)) {
        enumType.push(NULL);
      }

      const unionType = applyAdditionalPropertiesToEnum(hasAdditionalProperties, tsUnion(enumType), schemaObject);

      // hoist array with valid enum values to top level if string/number enum and option is enabled
      if (options.ctx.enumValues && schemaObject.enum.every((v) => typeof v === "string" || typeof v === "number")) {
        const pointer = parseRefPointer(options.path ?? "");
        let enumValuesVariableName = pointer.join("/");
        // allow #/components/schemas to have simpler names
        enumValuesVariableName = enumValuesVariableName.replace("components/schemas", "");
        enumValuesVariableName = `${enumValuesVariableName}Values`;

        // build a ref path for the type that ignores union indices (anyOf/oneOf) so
        // type references remain stable even when names include union positions
        const cleanedPointer: string[] = [];
        // Track ALL properties after a oneOf/anyOf that need Extract<> narrowing.
        // We apply Extract<> before EVERY property access after a union index because:
        // - When the property exists on ALL variants, Extract<> is a no-op (returns same type)
        // - When the property only exists on SOME variants, it correctly narrows the union
        // - When both variants have same property name but different inner schemas,
        //   we still narrow at each level to handle nested unions correctly
        // This robust approach handles both simple and complex union structures.
        const extractProperties: string[] = [];
        for (let i = 0; i < pointer.length; i++) {
          // Example: #/paths/analytics/data/get/responses/400/content/application/json/anyOf/0/message
          const segment = pointer[i];
          if ((segment === "anyOf" || segment === "oneOf") && i < pointer.length - 1) {
            const next = pointer[i + 1];
            if (/^\d+$/.test(next)) {
              // If we encounter something like "anyOf/0", we want to skip that part of the path
              i++;
              // Collect ALL remaining segments after the union index.
              // Each one will be wrapped with Extract<> to safely narrow the type
              // at each level, handling both top-level and nested union variants.
              const remainingSegments = pointer.slice(i + 1);
              for (const seg of remainingSegments) {
                // Skip union keywords and indices, only add actual property names
                if (seg !== "anyOf" && seg !== "oneOf" && !/^\d+$/.test(seg)) {
                  extractProperties.push(seg);
                }
              }
              continue;
            }
          }
          cleanedPointer.push(segment);
        }
        const cleanedRefPath = createRef(cleanedPointer);

        const enumValuesArray = tsArrayLiteralExpression(
          enumValuesVariableName,
          // If fromAdditionalProperties is true we are dealing with a record type and we should append [string] to the generated type
          fromAdditionalProperties
            ? ts.factory.createIndexedAccessTypeNode(
                oapiRef(cleanedRefPath, undefined, { deep: true, extractProperties }),
                ts.factory.createTypeReferenceNode(ts.factory.createIdentifier("string")),
              )
            : oapiRef(cleanedRefPath, undefined, { deep: true, extractProperties }),
          schemaObject.enum as (string | number)[],
          {
            export: true,
            readonly: true,
            injectFooter: options.ctx.injectFooter,
          },
        );

        options.ctx.injectFooter.push(enumValuesArray);
      }

      return unionType;
    }
  }

  /**
   * Object + composition (anyOf/allOf/oneOf) types
   */

  /** Collect oneOf/anyOf */
  function collectUnionCompositions(items: (SchemaObject | ReferenceObject)[], unionKey: "anyOf" | "oneOf") {
    const output: ts.TypeNode[] = [];
    for (const [index, item] of items.entries()) {
      // `Record<string, never>` would forbid the properties of the types that it’s combined with
      if (finalType && isEmptyObject(item, options)) {
        output.push(tsRecord(STRING, UNKNOWN));
        continue;
      }
      output.push(
        transformSchemaObject(item, {
          ...options,
          // include index in path so generated names from nested enums/enumValues are unique
          path: createRef([options.path, unionKey, String(index)]),
        }),
      );
    }

    return output;
  }

  /** Collect allOf with Omit<> for discriminators */
  function collectAllOfCompositions(items: (SchemaObject | ReferenceObject)[], required?: string[]): ts.TypeNode[] {
    const output: ts.TypeNode[] = [];
    for (const item of items) {
      // this only makes properties of the other types required, which `required` already includes
      if (isRequiredOnly("$ref" in item ? options.ctx.resolve<SchemaObject>(item.$ref) : item)) {
        continue;
      }

      let itemType: ts.TypeNode;
      let isUnion = false;
      // if this is a $ref, use WithRequired<X, Y> if parent specifies required properties
      // (but only for valid keys)
      if ("$ref" in item) {
        const resolved = options.ctx.resolve<SchemaObject>(item.$ref);
        isUnion = !!(resolved?.oneOf || resolved?.anyOf);

        if (resolved && isUnionMember(resolved, item.$ref, options)) {
          // the parent includes this schema in its own oneOf/anyOf, so a reference to it would be circular
          const { type: _type, oneOf: _oneOf, anyOf: _anyOf, ...parent } = resolved;
          itemType = transformInlineParent(parent as SchemaObject, item.$ref, options);
          isUnion = false;
          if (itemType === UNKNOWN) {
            continue; // nothing left
          }
        } else {
          itemType = transformSchemaObject(item, options);
        }

        // make keys required, if necessary
        if (resolved && typeof resolved === "object" && "properties" in resolved) {
          // add WithRequired<X, Y> if necessary
          const validRequired = (required ?? []).filter((key) => {
            const property = resolved.properties?.[key];
            // the discriminator property was already added as required
            if (options.ctx.discriminators.refsHandled.includes(item.$ref) && resolved.required?.includes(key)) {
              return false;
            }
            return !!property && !(options.ctx.excludeDeprecated && isDeprecated(property, options));
          });
          if (validRequired.length) {
            itemType = tsWithRequired(itemType, validRequired, options.ctx.injectFooter);
          }
        }
      }
      // otherwise, if this is a schema object, combine parent `required[]` with its own, if any
      else {
        const itemRequired = [...(required ?? [])];
        if (typeof item === "object" && Array.isArray(item.required)) {
          itemRequired.push(...item.required);
        }
        itemType = transformSchemaObject({ ...item, required: itemRequired }, options);
      }

      const { objects } = options.ctx.discriminators;
      const discriminator = ("$ref" in item && objects[item.$ref]) || (item as any).discriminator;
      // only replace the property if this schema has its own value for it
      const inherits = objects[options.path ?? ""]?.propertyName === discriminator?.propertyName && !isUnion;
      if (discriminator && inherits && !isDefaultMapping(discriminator, options.path ?? "")) {
        output.push(tsOmit(itemType, [discriminator.propertyName]));
      } else {
        output.push(itemType);
      }
    }
    return output;
  }

  // next to anyOf/oneOf, a list of types only repeats the types of the variants, except for null
  if (
    (schemaObject.anyOf || schemaObject.oneOf) &&
    Array.isArray(schemaObject.type) &&
    !hasKey(schemaObject, "properties")
  ) {
    const { type, ...variants } = schemaObject;
    const types = type.filter((t) => t !== "null");
    const variantsType = transformSchemaObjectWithComposition(
      (types.length === 1 ? { ...variants, type: types[0] } : variants) as SchemaObject,
      options,
    );
    return tsUnion([
      ...(types.length < type.length ? [NULL] : []),
      ...(ts.isUnionTypeNode(variantsType) ? variantsType.types : [variantsType]),
    ]);
  }

  // compile final type
  let finalType: ts.TypeNode | undefined;

  // core + allOf: intersect
  const required = collectRequired(schemaObject, options);
  const coreObjectType = transformSchemaObjectCore(
    // if `required` is missing, `propertiesRequiredByDefault` already makes everything required
    required === schemaObject.required || (!schemaObject.required && options.ctx.propertiesRequiredByDefault)
      ? schemaObject
      : { ...schemaObject, required },
    options,
  );
  // ignore empty objects, because `Record<string, never>` would forbid the properties of the other types
  const allOfItems = schemaObject.allOf?.filter((item) => !isEmptyObject(item, options)) ?? [];
  const hasOtherTypes = coreObjectType || allOfItems.length || schemaObject.anyOf || schemaObject.oneOf;
  const allOfType = collectAllOfCompositions((hasOtherTypes ? allOfItems : schemaObject.allOf) ?? [], required);
  if (coreObjectType || allOfType.length) {
    const allOf: ts.TypeNode | undefined = allOfType.length ? tsIntersection(allOfType) : undefined;
    finalType = tsIntersection([...(coreObjectType ? [coreObjectType] : []), ...(allOf ? [allOf] : [])]);
  }
  // anyOf + oneOf: union (within intersection with other types, if any)
  // (note: TypeScript’s unions are not true XORs, so they mimic behavior closer to anyOf than oneOf)
  const oneOf =
    schemaObject.oneOf ||
    ("type" in schemaObject &&
      schemaObject.type === "object" &&
      (schemaObject.enum as (SchemaObject | ReferenceObject)[])) ||
    [];
  for (const unionType of [
    collectUnionCompositions(schemaObject.anyOf ?? [], "anyOf"),
    collectUnionCompositions(oneOf, "oneOf"),
  ]) {
    if (!unionType.length) {
      continue;
    }
    if (unionType.every(tsIsPrimitive)) {
      finalType = tsUnion([...(finalType ? [finalType] : []), ...unionType]);
    } else {
      finalType = tsIntersection([...(finalType ? [finalType] : []), tsUnion(unionType)]);
    }
  }

  // When no final type can be generated, fall back to unknown type (or related variants)
  if (!finalType) {
    if ("type" in schemaObject) {
      finalType = tsRecord(STRING, options.ctx.emptyObjectsUnknown ? UNKNOWN : NEVER);
    } else {
      finalType = UNKNOWN;
    }
  }

  if (finalType !== UNKNOWN && schemaObject.nullable) {
    finalType = tsNullable([finalType]);
  }

  return finalType;
}

/** Is the schema at `options.path` a member of the oneOf/anyOf of this parent, directly or through other schemas? */
function isUnionMember(parent: SchemaObject, parentRef: string, options: TransformNodeOptions): boolean {
  const visited = new Set<string>();

  // note: this uses the same paths as transformSchemaObject(), where members of allOf have the path of their schema
  function isInUnion(schema: SchemaObject, path: string): boolean {
    return (["anyOf", "oneOf"] as const).some((key) =>
      schema[key]?.some((item, i) => isInSchema(item, createRef([path, key, String(i)]))),
    );
  }

  function isInSchema(schema: SchemaObject | ReferenceObject | undefined, path: string): boolean {
    if (path === options.path) {
      return true;
    }
    if (!schema || typeof schema !== "object") {
      return false;
    }
    if ("$ref" in schema) {
      const ref = createRef([schema.$ref]);
      if (visited.has(ref)) {
        return false;
      }
      visited.add(ref);
      return isInSchema(options.ctx.resolve<SchemaObject>(schema.$ref), ref);
    }
    return isInUnion(schema, path) || (schema.allOf ?? []).some((item) => isInSchema(item, path));
  }

  return isInUnion(parent, createRef([parentRef]));
}

/** Transform a parent in the place of a reference to it */
function transformInlineParent(parent: SchemaObject, $ref: string, options: TransformNodeOptions): ts.TypeNode {
  const { injectFooter } = options.ctx;
  const { length } = injectFooter;
  const type = transformSchemaObject(parent, { ...options, path: createRef([$ref]), schema: parent });
  // the parent declares its own enums, so only keep the helper types, like WithRequired
  injectFooter.push(...injectFooter.splice(length).filter(ts.isTypeAliasDeclaration));
  return type;
}

/** Keywords that don’t change the type of a schema that only has `required` */
const REQUIRED_ONLY_KEYWORDS = new Set([
  "$comment",
  "deprecated",
  "description",
  "example",
  "examples",
  "required",
  "title",
  "type",
]);

/** Does this schema only make properties required, without describing them? */
function isRequiredOnly(schemaObject: SchemaObject | undefined): boolean {
  return (
    !!schemaObject &&
    typeof schemaObject === "object" &&
    Array.isArray(schemaObject.required) &&
    schemaObject.required.length > 0 &&
    (schemaObject.type === undefined || schemaObject.type === "object") &&
    Object.keys(schemaObject).every((key) => REQUIRED_ONLY_KEYWORDS.has(key))
  );
}

/** Is this an object schema that doesn’t describe any properties? Its type is `Record<string, never>` by default. */
function isEmptyObject(item: SchemaObject | ReferenceObject, options: TransformNodeOptions): boolean {
  const schemaObject = hasKey(item, "$ref") ? options.ctx.resolve<SchemaObject>(item.$ref as string) : item;
  return (
    !options.ctx.emptyObjectsUnknown &&
    schemaObject?.type === "object" &&
    Object.entries(schemaObject).every(
      ([key, value]) =>
        REQUIRED_ONLY_KEYWORDS.has(key) ||
        key === "discriminator" ||
        (key === "additionalProperties" && value === false) ||
        (key === "properties" && !Object.keys(value).length),
    )
  );
}

function isNullable(schemaObject: SchemaObject): boolean {
  return !!schemaObject.nullable || (Array.isArray(schemaObject.type) && schemaObject.type.includes("null"));
}

/**
 * Combine `required` with the `required` of allOf members, for properties that the member doesn’t have itself.
 * They must be described by another member, or next to allOf.
 */
function collectRequired(schemaObject: SchemaObject, options: TransformNodeOptions): string[] | undefined {
  const required = new Set<string>(schemaObject.required);
  const initialSize = required.size;
  for (const item of schemaObject.allOf ?? []) {
    const resolved = "$ref" in item ? options.ctx.resolve<SchemaObject>(item.$ref) : item;
    if (!Array.isArray(resolved?.required)) {
      continue;
    }
    for (const key of resolved.required) {
      if (!hasKey(resolved, "properties") || !hasKey(resolved.properties, key)) {
        required.add(key);
      }
    }
  }
  return required.size === initialSize ? schemaObject.required : [...required];
}

function isDeprecated(schemaObject: SchemaObject | ReferenceObject, options: TransformNodeOptions): boolean {
  const resolved = "$ref" in schemaObject ? options.ctx.resolve<SchemaObject>(schemaObject.$ref) : schemaObject;
  return !!resolved?.deprecated;
}

/**
 * Get the members of the TS enum that the values of a discriminator are from, e.g. `PetType.cat`.
 * A new enum with the same values would be incompatible.
 */
function getSourceEnumMembers(schemaObject: SchemaObject, options: TransformNodeOptions): ts.TypeNode[] | undefined {
  const source = discriminatorSourceEnums.get(schemaObject);
  if (!source?.schema) {
    return undefined;
  }
  const sourceFooter: ts.Node[] = [];
  transformSchemaObject(source.schema, {
    ...options,
    path: source.path,
    schema: source.schema,
    ctx: { ...options.ctx, injectFooter: sourceFooter },
  });
  const enumType = sourceFooter.find(ts.isEnumDeclaration);
  const members = enumType?.members.filter(
    ({ initializer }) =>
      initializer && ts.isStringLiteral(initializer) && schemaObject.enum?.includes(initializer.text),
  );
  // names in quotes can’t be used as a type
  const names = members?.map(({ name }) => (name as ts.Identifier).text);
  if (!enumType || !names?.length || names.some((name) => name.startsWith('"'))) {
    return undefined;
  }
  // otherwise, the source is declared at its own path
  if (options.ctx.dedupeEnums && !options.ctx.injectFooter.includes(enumType)) {
    options.ctx.injectFooter.push(enumType);
  }
  return names.map((name) => ts.factory.createTypeReferenceNode(ts.factory.createQualifiedName(enumType.name, name)));
}

/**
 * Check if the given OAPI enum should be transformed to a TypeScript enum
 */
function shouldTransformToTsEnum(options: TransformNodeOptions, schemaObject: SchemaObject): boolean {
  // Enum conversion not enabled or no enum present
  if (!options.ctx.enum || !schemaObject.enum) {
    return false;
  }

  // Enum must have string or number values, and may also have null
  const values = schemaObject.enum.filter((v) => v !== null);
  if (!values.length || !values.every((v) => typeof v === "string" || typeof v === "number")) {
    return false;
  }

  // If conditionalEnums is enabled, only convert if x-enum-* metadata is present
  if (options.ctx.conditionalEnums) {
    const hasEnumMetadata =
      Array.isArray(schemaObject["x-enum-varnames"]) ||
      Array.isArray(schemaObject["x-enumNames"]) ||
      Array.isArray(schemaObject["x-enum-descriptions"]) ||
      Array.isArray(schemaObject["x-enumDescriptions"]);
    if (!hasEnumMetadata) {
      return false;
    }
  }

  return true;
}

/**
 * Handle SchemaObject minus composition (anyOf/allOf/oneOf)
 */
function transformSchemaObjectCore(schemaObject: SchemaObject, options: TransformNodeOptions): ts.TypeNode | undefined {
  if ("type" in schemaObject && schemaObject.type) {
    if (typeof options.ctx.transform === "function") {
      const result = options.ctx.transform(schemaObject, options);
      if (result && typeof result === "object") {
        if ("schema" in result) {
          if (result.questionToken) {
            return ts.factory.createUnionTypeNode([result.schema, UNDEFINED]);
          } else {
            return result.schema;
          }
        } else {
          return result;
        }
      }
    }

    // primitives
    // type: null
    if (schemaObject.type === "null") {
      return NULL;
    }
    // type: string
    if (schemaObject.type === "string") {
      return STRING;
    }
    // type: number / type: integer
    if (schemaObject.type === "number" || schemaObject.type === "integer") {
      return NUMBER;
    }
    // type: boolean
    if (schemaObject.type === "boolean") {
      return BOOLEAN;
    }

    // type: array (with support for tuples)
    if (schemaObject.type === "array") {
      // default to `unknown[]`
      let itemType: ts.TypeNode = UNKNOWN;
      // tuple type
      if (schemaObject.prefixItems || Array.isArray(schemaObject.items)) {
        const prefixItems = schemaObject.prefixItems ?? (schemaObject.items as (SchemaObject | ReferenceObject)[]);
        const tupleTypes = prefixItems.map((item) => transformSchemaObject(item, options));
        // more items are allowed if `items` describes them
        const { items, maxItems = Infinity } = schemaObject;
        if (items && !Array.isArray(items) && maxItems > prefixItems.length) {
          const restType = ts.factory.createArrayTypeNode(transformSchemaObject(items, options));
          tupleTypes.push(ts.factory.createRestTypeNode(restType));
        }
        itemType = ts.factory.createTupleTypeNode(tupleTypes);
      }
      // standard array type
      else if (schemaObject.items) {
        if (hasKey(schemaObject.items, "type") && schemaObject.items.type === "array") {
          itemType = ts.factory.createArrayTypeNode(transformSchemaObject(schemaObject.items, options));
        } else {
          itemType = transformSchemaObject(schemaObject.items, options);
        }
      }

      const min: number =
        typeof schemaObject.minItems === "number" && schemaObject.minItems >= 0 ? schemaObject.minItems : 0;
      const max: number | undefined =
        typeof schemaObject.maxItems === "number" && schemaObject.maxItems >= 0 && min <= schemaObject.maxItems
          ? schemaObject.maxItems
          : undefined;
      const estimateCodeSize = typeof max !== "number" ? min : (max * (max + 1) - min * (min - 1)) / 2;
      if (
        options.ctx.arrayLength &&
        !ts.isTupleTypeNode(itemType) &&
        (min !== 0 || max !== undefined) &&
        estimateCodeSize < 30 // "30" is an arbitrary number but roughly around when TS starts to struggle with tuple inference in practice
      ) {
        if (min === max) {
          const elements: ts.TypeNode[] = [];
          for (let i = 0; i < min; i++) {
            elements.push(itemType);
          }
          return tsUnion([ts.factory.createTupleTypeNode(elements)]);
        } else if ((schemaObject.maxItems as number) > 0) {
          // if maxItems is set, then return a union of all permutations of possible tuple types
          const members: ts.TypeNode[] = [];
          for (let i = 0; i <= (max ?? 0) - min; i++) {
            const elements: ts.TypeNode[] = [];
            for (let j = 0; j < i + min; j++) {
              elements.push(itemType);
            }
            members.push(ts.factory.createTupleTypeNode(elements));
          }
          return tsUnion(members);
        }
        // if maxItems not set, then return a simple tuple type the length of `min`
        else {
          const elements: ts.TypeNode[] = [];
          for (let i = 0; i < min; i++) {
            elements.push(itemType);
          }
          elements.push(ts.factory.createRestTypeNode(ts.factory.createArrayTypeNode(itemType)));
          return ts.factory.createTupleTypeNode(elements);
        }
      }

      const finalType =
        ts.isTupleTypeNode(itemType) || ts.isArrayTypeNode(itemType)
          ? itemType
          : ts.factory.createArrayTypeNode(itemType); // wrap itemType in array type, but only if not a tuple or array already

      return options.ctx.immutable
        ? ts.factory.createTypeOperatorNode(ts.SyntaxKind.ReadonlyKeyword, finalType)
        : finalType;
    }

    // polymorphic, or 3.1 nullable
    if (Array.isArray(schemaObject.type) && !Array.isArray(schemaObject)) {
      // skip any primitive types that appear in oneOf as well
      const uniqueTypes: ts.TypeNode[] = [];
      if (Array.isArray(schemaObject.oneOf)) {
        for (const t of schemaObject.type) {
          if (
            (t === "boolean" || t === "string" || t === "number" || t === "integer" || t === "null") &&
            schemaObject.oneOf.find((o) => typeof o === "object" && "type" in o && o.type === t)
          ) {
            continue;
          }
          uniqueTypes.push(
            t === "null" || t === null
              ? NULL
              : transformSchemaObject(
                  { ...schemaObject, type: t, anyOf: undefined, oneOf: undefined } as SchemaObject, // don’t stack anyOf/oneOf transforms
                  options,
                ),
          );
        }
      } else {
        for (const t of schemaObject.type) {
          if (t === "null" || t === null) {
            uniqueTypes.push(NULL);
          } else {
            uniqueTypes.push(
              transformSchemaObject({ ...schemaObject, type: t, anyOf: undefined } as SchemaObject, options),
            );
          }
        }
      }
      return tsUnion(uniqueTypes);
    }
  }

  // type: object
  const coreObjectType: ts.TypeElement[] = [];

  // discriminators: explicit mapping on schema object
  for (const k of ["allOf", "anyOf"] as const) {
    if (!schemaObject[k]) {
      continue;
    }
    // for all magic inheritance, we will have already gathered it into
    // ctx.discriminators. But stop objects from referencing their own
    // discriminator meant for children (!schemaObject.discriminator)
    // and don't add discriminator properties if we already added/patched
    // them (options.ctx.discriminators.refsHandled.includes(options.path!).
    const discriminator =
      !schemaObject.discriminator &&
      !options.ctx.discriminators.refsHandled.includes(options.path ?? "") &&
      options.ctx.discriminators.objects[options.path ?? ""];
    if (discriminator && !isDefaultMapping(discriminator, options.path ?? "")) {
      coreObjectType.unshift(
        createDiscriminatorProperty(discriminator, {
          path: options.path ?? "",
          readonly: options.ctx.immutable,
        }),
      );
      break;
    }
  }

  if (
    ("properties" in schemaObject && schemaObject.properties && Object.keys(schemaObject.properties).length) ||
    ("additionalProperties" in schemaObject && schemaObject.additionalProperties) ||
    ("patternProperties" in schemaObject && schemaObject.patternProperties) ||
    ("$defs" in schemaObject && schemaObject.$defs)
  ) {
    // properties
    if ("properties" in schemaObject && schemaObject.properties && Object.keys(schemaObject?.properties).length) {
      for (const [k, v] of getEntries(schemaObject.properties ?? {}, options.ctx)) {
        if ((typeof v !== "object" && typeof v !== "boolean") || Array.isArray(v)) {
          throw new Error(
            `${options.path}: invalid property ${k}. Expected Schema Object or boolean, got ${
              Array.isArray(v) ? "Array" : typeof v
            }`,
          );
        }

        const $ref = typeof v === "object" && "$ref" in v && v.$ref;
        const resolved = $ref ? options.ctx.resolve<SchemaObject>($ref) : (v as SchemaObject);
        const readOnly = (v as SchemaObject).readOnly || resolved?.readOnly;
        const writeOnly = (v as SchemaObject).writeOnly || resolved?.writeOnly;
        const hasDefault = (v as SchemaObject).default !== undefined;

        // handle excludeDeprecated option
        if (options.ctx.excludeDeprecated && resolved?.deprecated) {
          continue;
        }
        let optional =
          schemaObject.required?.includes(k) ||
          (schemaObject.required === undefined && options.ctx.propertiesRequiredByDefault) ||
          (hasDefault &&
            options.ctx.defaultNonNullable &&
            !options.path?.includes("parameters") &&
            !options.path?.includes("requestBody") &&
            !options.path?.includes("requestBodies")) // can’t be required, even with defaults
            ? undefined
            : QUESTION_TOKEN;
        let type = $ref
          ? oapiRef($ref)
          : transformSchemaObject(v, {
              ...options,
              path: createRef([options.path, k]),
            });

        if (typeof options.ctx.transform === "function") {
          const result = options.ctx.transform(v as SchemaObject, options);
          if (result && typeof result === "object") {
            if ("schema" in result) {
              type = result.schema;
              optional = result.questionToken ? QUESTION_TOKEN : optional;
            } else {
              type = result;
            }
          }
        }

        type = wrapWithReadWriteMarker(type, !!readOnly, !!writeOnly, options.ctx);

        let property = ts.factory.createPropertySignature(
          /* modifiers     */ tsModifiers({
            readonly: options.ctx.immutable || (!options.ctx.readWriteMarkers && readOnly),
          }),
          /* name          */ tsPropertyIndex(k),
          /* questionToken */ optional,
          /* type          */ type,
        );

        // Apply transformProperty hook if available
        if (typeof options.ctx.transformProperty === "function") {
          const result = options.ctx.transformProperty(property, v as SchemaObject, {
            ...options,
            path: createRef([options.path, k]),
          });
          if (result) {
            property = result;
          }
        }

        addJSDocComment(v, property);
        coreObjectType.push(property);
      }
    }

    // $defs
    if ("$defs" in schemaObject && typeof schemaObject.$defs === "object" && Object.keys(schemaObject.$defs).length) {
      const defKeys: ts.TypeElement[] = [];
      for (const [k, v] of Object.entries(schemaObject.$defs)) {
        const defReadOnly = "readOnly" in v && !!v.readOnly;
        const defWriteOnly = "writeOnly" in v && !!v.writeOnly;
        const defType = wrapWithReadWriteMarker(
          transformSchemaObject(v, { ...options, path: createRef([options.path, "$defs", k]) }),
          defReadOnly,
          defWriteOnly,
          options.ctx,
        );

        let property = ts.factory.createPropertySignature(
          /* modifiers    */ tsModifiers({
            readonly: options.ctx.immutable || (!options.ctx.readWriteMarkers && defReadOnly),
          }),
          /* name          */ tsPropertyIndex(k),
          /* questionToken */ undefined,
          /* type          */ defType,
        );

        // Apply transformProperty hook if available
        if (typeof options.ctx.transformProperty === "function") {
          const result = options.ctx.transformProperty(property, v as SchemaObject, {
            ...options,
            path: createRef([options.path, "$defs", k]),
          });
          if (result) {
            property = result;
          }
        }

        addJSDocComment(v, property);
        defKeys.push(property);
      }
      coreObjectType.push(
        ts.factory.createPropertySignature(
          /* modifiers     */ undefined,
          /* name          */ tsPropertyIndex("$defs"),
          /* questionToken */ QUESTION_TOKEN,
          /* type          */ ts.factory.createTypeLiteralNode(defKeys),
        ),
      );
    }

    // additionalProperties / patternProperties
    const hasExplicitAdditionalProperties =
      typeof schemaObject.additionalProperties === "object" && Object.keys(schemaObject.additionalProperties).length;
    const hasImplicitAdditionalProperties =
      schemaObject.additionalProperties === true ||
      (typeof schemaObject.additionalProperties === "object" &&
        Object.keys(schemaObject.additionalProperties).length === 0);
    const patternProperties = hasKey(schemaObject, "patternProperties") ? schemaObject.patternProperties : undefined;
    const hasExplicitPatternProperties =
      typeof patternProperties === "object" && patternProperties !== null && Object.keys(patternProperties).length > 0;
    const stringIndexTypes = [];
    if (hasExplicitAdditionalProperties) {
      stringIndexTypes.push(transformSchemaObject(schemaObject.additionalProperties as SchemaObject, options, true));
    }
    if (hasImplicitAdditionalProperties || (!schemaObject.additionalProperties && options.ctx.additionalProperties)) {
      stringIndexTypes.push(UNKNOWN);
    }
    if (hasExplicitPatternProperties && patternProperties && typeof patternProperties === "object") {
      for (const [_, v] of getEntries(
        patternProperties as Record<string, SchemaObject | ReferenceObject>,
        options.ctx,
      )) {
        stringIndexTypes.push(transformSchemaObject(v, options));
      }
    }

    if (stringIndexTypes.length === 0) {
      return coreObjectType.length ? ts.factory.createTypeLiteralNode(coreObjectType) : undefined;
    }

    const stringIndexType = tsUnion(stringIndexTypes);

    return tsIntersection([
      ...(coreObjectType.length ? [ts.factory.createTypeLiteralNode(coreObjectType)] : []),
      ts.factory.createTypeLiteralNode([
        ts.factory.createIndexSignature(
          /* modifiers  */ tsModifiers({
            readonly: options.ctx.immutable,
          }),
          /* parameters */ [
            ts.factory.createParameterDeclaration(
              /* modifiers      */ undefined,
              /* dotDotDotToken */ undefined,
              /* name           */ ts.factory.createIdentifier("key"),
              /* questionToken  */ undefined,
              /* type           */ STRING,
            ),
          ],
          /* type       */ stringIndexType,
        ),
      ]),
    ]);
  }

  return coreObjectType.length ? ts.factory.createTypeLiteralNode(coreObjectType) : undefined;
}

/**
 * Check if an object has a key
 * @param possibleObject - The object to check
 * @param key - The key to check for
 * @returns True if the object has the key, false otherwise
 */
function hasKey<K extends string>(possibleObject: unknown, key: K): possibleObject is { [key in K]: unknown } {
  return typeof possibleObject === "object" && possibleObject !== null && key in possibleObject;
}

function applyAdditionalPropertiesToEnum(
  hasAdditionalProperties: boolean,
  unionType: ts.TypeNode,
  schemaObject: SchemaObject,
) {
  // If additionalProperties is true, add (string & {}) to the union
  if (hasAdditionalProperties && schemaObject.type === "string") {
    const stringAndEmptyObject = tsIntersection([STRING, ts.factory.createTypeLiteralNode([])]);
    return tsUnion([unionType, stringAndEmptyObject]);
  }
  return unionType;
}

/** Wrap type with $Read or $Write marker when readWriteMarkers flag is enabled */
function wrapWithReadWriteMarker(
  type: ts.TypeNode,
  readOnly: boolean,
  writeOnly: boolean,
  ctx: { readWriteMarkers: boolean },
): ts.TypeNode {
  if (!ctx.readWriteMarkers || (readOnly && writeOnly)) {
    return type;
  }
  if (readOnly) {
    return ts.factory.createTypeReferenceNode(ts.factory.createIdentifier("$Read"), [type]);
  }
  if (writeOnly) {
    return ts.factory.createTypeReferenceNode(ts.factory.createIdentifier("$Write"), [type]);
  }
  return type;
}
