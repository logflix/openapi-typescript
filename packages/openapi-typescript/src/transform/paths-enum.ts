import type ts from "typescript";
import { tsEnum } from "../lib/ts.js";
import { getEntries } from "../lib/utils.js";
import type { OperationObject, PathsObject } from "../types.js";
import { METHODS } from "./path-item-object.js";

export default function makeApiPathsEnum(pathsObject: PathsObject): ts.EnumDeclaration {
  const enumKeys: string[] = [];
  const names: { name: string; nameWithParams: string }[] = [];

  for (const [url, pathItemObject] of getEntries(pathsObject)) {
    const operations = Object.entries(pathItemObject).flatMap(([key, value]) =>
      key === "additionalOperations"
        ? Object.entries<OperationObject>(value)
        : (METHODS as readonly string[]).includes(key)
          ? [[key, value] as [string, OperationObject]]
          : [],
    );
    for (const [method, operation] of operations) {
      // Generate a name from the operation ID
      let name: string;
      let nameWithParams: string;
      if (operation.operationId) {
        name = nameWithParams = operation.operationId;
      } else {
        // If the operation ID is not present, construct a name from the method and path
        const parts = (method + url).split("/");
        // Remove any characters not allowed as enum keys, and attempt to remove
        //  named parameters.
        name = parts.map((part) => capitalize(part).replace(/{.*}|:.*|[^a-zA-Z\d_]+/, "")).join("");
        nameWithParams = parts.map((part) => capitalize(part.replace(/[^a-zA-Z\d_]+/g, ""))).join("");
      }
      enumKeys.push(url);
      names.push({ name, nameWithParams });
    }
  }

  // Only keep the params in the names that would be the same without them
  const counts = new Map<string, number>();
  for (const { name } of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const enumMetaData = names.map(({ name, nameWithParams }) => ({
    name: counts.get(name) === 1 ? name : nameWithParams,
  }));

  return tsEnum("ApiPaths", enumKeys, enumMetaData, {
    export: true,
  });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
