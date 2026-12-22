/** Extract and decode the JSON Pointer from a reference used by the generator. */
export function parseRefPointer(ref: string): string[] {
  const pointer = ref.split("#/")[1] ?? "";
  return pointer
    .split("/")
    .filter(Boolean)
    .map((fragment) => decodeURIComponent(fragment.replaceAll("~1", "/").replaceAll("~0", "~")));
}
