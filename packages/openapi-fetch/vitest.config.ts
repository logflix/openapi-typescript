import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    typecheck: {
      enabled: true,
      checker: "tsrs",
      tsconfig: "./tsconfig.json",
    },
    restoreMocks: true,
  },
});
