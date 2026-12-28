import { styleText } from "node:util";
import { escapePointerFragment } from "@redocly/openapi-core";
import ts from "typescript";
import type {
  DiscriminatorObject,
  ObjectSubtype,
  OpenAPI3,
  OpenAPITSOptions,
  ReferenceObject,
  SchemaObject,
} from "../types.js";
import { parseRefPointer } from "./ref.js";
import { tsLiteral, tsModifiers, tsPropertyIndex } from "./ts.js";

const DEBUG_GROUPS: Record<string, Parameters<typeof styleText>[0] | undefined> = {
  redoc: "cyanBright",
  lint: "yellowBright",
  bundle: "magentaBright",
  ts: "blueBright",
};

/** Given a discriminator object, get the property name */
export function createDiscriminatorProperty(
  discriminator: DiscriminatorObject,
  { path, readonly = false }: { path: string; readonly?: boolean },
): ts.TypeElement {
  // get the inferred propertyName value from the last section of the path (as the spec suggests to do)
  let value = parseRefPointer(path).pop();
  // if mapping, and there’s a match, use this rather than the inferred name
  if (discriminator.mapping) {
    // Mapping value can either be a fully-qualified ref (#/components/schemas/XYZ) or a schema name (XYZ)
    const matchedValue = Object.entries(discriminator.mapping).find(
      ([, v]) => (!v.startsWith("#") && v === value) || (v.startsWith("#") && parseRefPointer(v).pop() === value),
    );
    if (matchedValue) {
      value = matchedValue[0]; // why was this designed backwards!?
    }
  }
  return ts.factory.createPropertySignature(
    /* modifiers     */ tsModifiers({
      readonly,
    }),
    /* name          */ tsPropertyIndex(discriminator.propertyName),
    /* questionToken */ undefined,
    /* type          */ tsLiteral(value),
  );
}

/** Is this schema the fallback of a discriminator? It’s also valid without the property, or with any other value of it. */
export function isDefaultMapping({ defaultMapping }: DiscriminatorObject, ref: string): boolean {
  return !!defaultMapping && (defaultMapping === ref || createRef(["components", "schemas", defaultMapping]) === ref);
}

/** Create a $ref pointer (even from other $refs) */
export function createRef(parts: (number | string | undefined | null)[]): string {
  let pointer = "#";
  for (const part of parts) {
    if (part === undefined || part === null || part === "") {
      continue;
    }
    const maybeRef = parseRefPointer(String(part));
    for (const refPart of maybeRef.length ? maybeRef : [part]) {
      // parseRefPointer() decodes percent-encoding, so a percent sign of a name must be encoded
      pointer += `/${String(escapePointerFragment(refPart)).replaceAll("%", "%25")}`;
    }
  }
  return pointer;
}

/** Escape control characters except for \n and \t, because text from a schema could otherwise control the terminal */
export function escapeControlChars(msg: string): string {
  return msg.replace(/[^\P{Cc}\n\t]/gu, (char) => `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

/** Print debug message (cribbed from the `debug` package, but without all the bells & whistles */
export function debug(msg: string, group?: string, time?: number): void {
  if (
    process.env.DEBUG &&
    (!group ||
      process.env.DEBUG === "*" ||
      process.env.DEBUG === "openapi-ts:*" ||
      process.env.DEBUG.toLocaleLowerCase() === `openapi-ts:${group.toLocaleLowerCase()}`)
  ) {
    const groupColor = (group && DEBUG_GROUPS[group]) || "whiteBright";
    const groupName = styleText(groupColor, `openapi-ts:${group ?? "info"}`);
    let timeFormatted = "";
    if (typeof time === "number") {
      timeFormatted = styleText("green", ` ${formatTime(time)} `);
    }
    // oxlint-disable-next-line no-console -- CLI output
    console.debug(`  ${styleText("bold", groupName)}${timeFormatted}${escapeControlChars(msg)}`);
  }
}

/** Print error message */
export function error(msg: string): void {
  // oxlint-disable-next-line no-console -- CLI output
  console.error(styleText("red", ` ✘  ${escapeControlChars(msg)}`, { stream: process.stderr }));
}

/** Format a performance log in a friendly format */
export function formatTime(t: number): string {
  if (typeof t === "number") {
    if (t < 1000) {
      return `${Math.round(10 * t) / 10}ms`;
    }
    if (t < 60000) {
      return `${Math.round(t / 100) / 10}s`;
    }
    return `${Math.round(t / 6000) / 10}m`;
  }
  return t;
}

/** Call Object.entries() and optionally sort */
export function getEntries<T>(
  obj: ArrayLike<T> | Record<string, T>,
  options?: {
    alphabetize?: boolean;
    excludeDeprecated?: boolean;
  },
): [string, T][] {
  let entries = Object.entries(obj);
  if (options?.alphabetize) {
    entries.sort(([a], [b]) => a.localeCompare(b, "en-us", { numeric: true }));
  }
  if (options?.excludeDeprecated) {
    entries = entries.filter(([, v]) => !(v && typeof v === "object" && "deprecated" in v && v.deprecated));
  }
  return entries;
}

/** resolve a $ref in a schema */
export function resolveRef<T>(
  schema: any,
  $ref: string,
  { silent = false, visited = [] }: { silent: boolean; visited?: string[] },
): T | undefined {
  const pointer = parseRefPointer($ref);
  if (!pointer.length) {
    return undefined;
  }
  let node = schema;
  for (const key of pointer) {
    if (node && typeof node === "object" && node[key]) {
      node = node[key];
    } else {
      warn(`Could not resolve $ref "${$ref}"`, silent);
      return undefined;
    }
  }

  // if this is also a $ref, keep tracing
  if (node && typeof node === "object" && node.$ref) {
    if (visited.includes(node.$ref)) {
      warn(`Could not resolve circular $ref "${$ref}"`, silent);
      return undefined;
    }
    return resolveRef(schema, node.$ref, {
      silent,
      visited: [...visited, node.$ref],
    });
  }

  return node;
}

function createDiscriminatorEnum(values: string[], prevSchema?: SchemaObject): SchemaObject {
  return {
    type: "string",
    enum: values,
    description: prevSchema?.description
      ? `${prevSchema.description} (enum property replaced by openapi-typescript)`
      : "discriminator enum property added by openapi-typescript",
  };
}

/** Adds or replaces the discriminator enum with the passed `values` in a schema defined by `ref` */
function patchDiscriminatorEnum(
  schema: SchemaObject,
  ref: string,
  values: string[],
  discriminator: DiscriminatorObject,
  discriminatorRef: string,
  options: OpenAPITSOptions,
  source: PropertySchema | undefined,
): boolean {
  // the fallback is valid with any value
  if (isDefaultMapping(discriminator, ref)) {
    return false;
  }

  const resolvedSchema = resolveRef<SchemaObject>(schema, ref, {
    silent: options.silent ?? false,
  });

  const createEnum = (prevSchema?: SchemaObject) => {
    const enumSchema = createDiscriminatorEnum(values, prevSchema);
    // an enum that isn’t replaced by this one
    if (source && source.schema !== prevSchema && values.every((value) => source.schema?.enum?.includes(value))) {
      discriminatorSourceEnums.set(enumSchema, source);
    }
    return enumSchema;
  };

  if (resolvedSchema?.allOf) {
    // if the schema is an allOf, we can append a new schema object to the allOf array
    resolvedSchema.allOf.push({
      type: "object",
      // discriminator enum properties always need to be required
      required: [discriminator.propertyName],
      properties: {
        [discriminator.propertyName]: createEnum(),
      },
    });

    return true;
  } else if (typeof resolvedSchema === "object" && "type" in resolvedSchema && resolvedSchema.type === "object") {
    // if the schema is an object, we can apply the discriminator enums to its properties
    if (!resolvedSchema.properties) {
      resolvedSchema.properties = {};
    }

    // discriminator enum properties always need to be required
    if (!resolvedSchema.required) {
      resolvedSchema.required = [discriminator.propertyName];
    } else if (!resolvedSchema.required.includes(discriminator.propertyName)) {
      resolvedSchema.required.push(discriminator.propertyName);
    }

    // add/replace the discriminator enum property
    resolvedSchema.properties[discriminator.propertyName] = createEnum(
      resolvedSchema.properties[discriminator.propertyName] as SchemaObject,
    );

    return true;
  }

  warn(
    `Discriminator mapping has an invalid schema (neither an object schema nor an allOf array): ${ref} => ${values.join(
      ", ",
    )} (Discriminator: ${discriminatorRef})`,
    options.silent,
  );

  return false;
}

/** Schemas that may be used by name, so the name can be the value of a discriminator */
const NAMED_SCHEMA_RE = /^#(\/components\/schemas|(\/.+)?\/\$defs)\/[^/]+$/;

export interface PropertySchema {
  schema: SchemaObject | undefined;
  /** Same path as in transformSchemaObject() */
  path: string;
}

/** The enums that the values of discriminator enums are from */
export const discriminatorSourceEnums: WeakMap<object, PropertySchema> = new WeakMap();

/** Return a key–value map of discriminator objects found in a schema */
export function scanDiscriminators(
  schema: OpenAPI3,
  options: OpenAPITSOptions,
): { objects: Record<string, DiscriminatorObject>; refsHandled: string[] } {
  // all discriminator objects found in the schema
  const objects: Record<string, DiscriminatorObject> = {};

  // refs of all schema objects that have the right values for the discriminator, so they don’t need the inferred one
  const refsHandled: string[] = [];
  const handledProperties = new Set<string>();

  const resolve = (ref: string) => resolveRef<SchemaObject>(schema, ref, { silent: true });

  /** Find a property of a schema, or of the schemas in its allOf */
  function findProperty(
    name: string,
    path: string,
    schemaObject = resolve(path),
    skipDiscriminators = false,
    visited = new Set<unknown>(),
  ): PropertySchema | undefined {
    if (!schemaObject || visited.has(schemaObject)) {
      return undefined;
    }
    visited.add(schemaObject);
    const property = (schemaObject as ObjectSubtype).properties?.[name];
    if (property) {
      return "$ref" in property
        ? { schema: resolve(property.$ref), path: createRef([property.$ref]) }
        : { schema: property, path: createRef([path, name]) };
    }
    for (const item of schemaObject.allOf ?? []) {
      const isRef = "$ref" in item;
      if (isRef && skipDiscriminators && objects[item.$ref]) {
        continue;
      }
      const found = isRef
        ? findProperty(name, createRef([item.$ref]), resolve(item.$ref), skipDiscriminators, visited)
        : findProperty(name, path, item, skipDiscriminators, visited);
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  function setValues(ref: string, values: string[], discriminator: DiscriminatorObject, discriminatorRef: string) {
    const property = createRef([ref, discriminator.propertyName]);
    if (handledProperties.has(property)) {
      return;
    }
    const source = findProperty(discriminator.propertyName, ref);
    if (
      patchDiscriminatorEnum(
        schema as unknown as SchemaObject,
        ref,
        values,
        discriminator,
        discriminatorRef,
        options,
        source,
      )
    ) {
      handledProperties.add(property);
      refsHandled.push(ref);
    }
  }

  /** Use the name of the schema as the value, unless the schema only allows other values */
  function inferValue(ref: string, discriminator: DiscriminatorObject, discriminatorRef: string, inherits: boolean) {
    const { propertyName } = discriminator;
    if (handledProperties.has(createRef([ref, propertyName])) || isDefaultMapping(discriminator, ref)) {
      return;
    }
    const name = ref.split("/").pop()!;
    // the property of a parent with a discriminator is replaced, so its values don’t matter
    const values = getValues(findProperty(propertyName, ref, undefined, true)?.schema);
    if (values && !values.includes(name)) {
      refsHandled.push(ref);
    } else if (
      values ||
      !inherits || // otherwise, transformSchemaObject() adds the name
      (options.enum && getValues(findProperty(propertyName, ref)?.schema)?.includes(name))
    ) {
      setValues(ref, [name], discriminator, discriminatorRef);
    }
  }

  // members of oneOf without a mapping
  const inferred: Parameters<typeof inferValue>[] = [];

  // first, collect all discriminator definitions and handle oneOf with mappings
  walk(schema, (obj, path) => {
    const discriminator = obj?.discriminator as DiscriminatorObject | undefined;
    if (!discriminator?.propertyName) {
      return;
    }

    // collect discriminator object for later usage
    const ref = createRef(path);

    objects[ref] = discriminator;

    // if a mapping is available we will help Typescript to infer properties by adding the discriminator enum with its single mapped value to each schema
    // we only handle the mapping in advance for discriminator + oneOf compositions right now
    if (!obj?.oneOf || !Array.isArray(obj.oneOf)) {
      return;
    }

    const mapping = new Map<string, string[]>();
    for (const [value, mappedRef] of Object.entries(discriminator.mapping ?? {})) {
      if (mappedRef) {
        mapping.set(mappedRef, [...(mapping.get(mappedRef) ?? []), value]);
      }
    }
    for (const [mappedRef, values] of mapping) {
      setValues(mappedRef, values, discriminator, ref);
    }
    for (const item of obj.oneOf as (SchemaObject | ReferenceObject)[]) {
      if ("$ref" in item && !mapping.has(item.$ref)) {
        inferred.push([item.$ref, discriminator, ref, false]);
      }
    }
  });

  // second, collect the schema objects that inherit from discriminators
  // (sometimes this mapping is implicit, so it can’t be done until we know
  // about every discriminator in the document)
  const visited = new Set<string>();
  function inherit(schemaObject: SchemaObject | undefined, ref: string) {
    if (!schemaObject || !Array.isArray(schemaObject.allOf) || !NAMED_SCHEMA_RE.test(ref) || visited.has(ref)) {
      return;
    }
    visited.add(ref);

    for (const item of schemaObject.allOf) {
      if (!("$ref" in item)) {
        if (item.discriminator?.propertyName) {
          objects[ref] = { ...item.discriminator };
        }
        continue;
      }

      // the parent may inherit the discriminator from its own parent
      const parent = resolve(item.$ref);
      inherit(parent, createRef([item.$ref]));

      const discriminator = objects[item.$ref];
      // schemas that extend a union aren’t a member of it, so they keep its values
      const variants = parent?.oneOf ?? parent?.anyOf;
      if (!discriminator || (variants && !variants.some((variant) => "$ref" in variant && variant.$ref === ref))) {
        continue;
      }

      const values = Object.entries(discriminator.mapping ?? {})
        .filter(([, mappedRef]) => mappedRef === ref)
        .map(([value]) => value);
      if (values.length) {
        setValues(ref, values, discriminator, item.$ref);
      } else {
        inferValue(ref, discriminator, item.$ref, true);
      }
      objects[ref] = { ...discriminator };
    }
  }
  walk(schema, (obj, path) => inherit(obj as SchemaObject, createRef(path)));

  // last, use the names of the other members of oneOf, because a mapping has priority
  for (const args of inferred) {
    inferValue(...args);
  }

  return { objects, refsHandled };
}

/** Get the values that a schema allows, if it has an enum or const */
function getValues(schema: SchemaObject | undefined): unknown[] | undefined {
  return schema?.enum ?? (schema?.const === undefined ? undefined : [schema.const]);
}

/** Walk through any JSON-serializable (i.e. non-circular) object */
export function walk(
  obj: unknown,
  cb: (value: Record<string, unknown>, path: (string | number)[]) => void,
  path: (string | number)[] = [],
): void {
  if (!obj || typeof obj !== "object") {
    return;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      walk(obj[i], cb, path.concat(i));
    }
    return;
  }
  cb(obj as Record<string, unknown>, path);
  for (const k of Object.keys(obj)) {
    walk((obj as Record<string, unknown>)[k], cb, path.concat(k));
  }
}

/** Print warning message */
export function warn(msg: string, silent = false): void {
  if (!silent) {
    // oxlint-disable-next-line no-console -- CLI output
    console.warn(styleText("yellow", ` ⚠  ${escapeControlChars(msg)}`, { stream: process.stderr }));
  }
}
