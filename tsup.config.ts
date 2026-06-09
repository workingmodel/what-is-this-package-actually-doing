import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: ["src/index.ts"],
    format: ["cjs"],
    target: "node18",
    clean: true,
    sourcemap: true,
    banner: { js: "#!/usr/bin/env node" },
  },
  {
    entry: ["src/tracer-preload.ts"],
    format: ["cjs"],
    target: "node18",
    clean: false,
    sourcemap: false,
    // No shebang — this is --require'd, not executed directly
  },
]);
