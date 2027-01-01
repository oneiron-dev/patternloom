import { rm } from "node:fs/promises";
import { $ } from "bun";

await rm("dist", { recursive: true, force: true });
await $`tsc -p tsconfig.build.json`;

// Give the two index.ts entry points distinct filenames. A single split build
// shares the parser, error classes and callable pattern prototype across imports.
const entries = {
  "./project.ts": 'export * from "./project/index.ts";',
  "./audio.ts": 'export * from "./audio/index.ts";',
};
await Bun.build({
  entrypoints: ["src/index.ts", "src/events.ts", "bin/patternloom.ts", ...Object.keys(entries)],
  files: entries,
  outdir: "dist",
  format: "esm",
  target: "browser",
  splitting: true,
  naming: { entry: "[name].mjs", chunk: "chunk-[hash].mjs" },
});
