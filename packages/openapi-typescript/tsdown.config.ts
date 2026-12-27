import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts"],
  format: ["esm", "cjs"],
  platform: "node",
  sourcemap: true,
  // Don’t bundle .js files together to more closely match old exports (can remove in next major)
  unbundle: true,
  dts: { generator: "oxc" },
});
