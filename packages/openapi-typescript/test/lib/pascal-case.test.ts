import { pascalCase } from "../../src/lib/pascal-case.js";

describe("pascalCase", () => {
  test.each([
    ["", ""],
    ["foo", "Foo"],
    ["fooBar", "FooBar"],
    ["foo-bar_baz qux", "FooBarBazQux"],
    ["XMLHttpRequest", "XmlHttpRequest"],
    ["__foo__", "Foo"],
    ["1foo", "1foo"],
    ["foo.1.bar", "Foo_1Bar"],
    ["éCole", "ÉCole"],
  ])("%s -> %s", (input, output) => {
    expect(pascalCase(input)).toBe(output);
  });
});
