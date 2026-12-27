import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.js"],
  format: ["esm", "cjs"],
  platform: "neutral",
  fixedExtension: true,
  sourcemap: true,
  // The types are handwritten, so ship them as they are instead of generating them from JS
  dts: false,
  copy: [
    { from: "./src/index.d.ts", to: "./dist", rename: "index.d.mts" },
    { from: "./src/index.d.ts", to: "./dist", rename: "index.d.cts" },
  ],
});
