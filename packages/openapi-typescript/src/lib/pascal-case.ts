/** Convert a string to PascalCase, keeping a "_" before any later word that starts with a digit ("foo.1" -> "Foo_1") */
export function pascalCase(input: string): string {
  return input
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2") // fooBar -> foo Bar
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2") // XMLHttp -> XML Http
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean)
    .map((word, i) => (i > 0 && /^\d/.test(word) ? "_" : "") + word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join("");
}
