/**
 * Builds the MCP server into one file, dist/main.mjs, with every dependency inside it (the SDK, zod, and the
 * @kakehiki/core values it reads), so the image runs it with plain `node` and no node_modules.
 */
import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
await rm(join(ROOT, "dist"), { recursive: true, force: true });
await build({
  entryPoints: [join(ROOT, "src/main.ts")],
  outfile: join(ROOT, "dist/main.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22.12",
  sourcemap: true,
  legalComments: "linked",
  // CommonJS dependencies inside an ES module bundle still call require() for Node's built-ins.
  banner: {
    js: "import { createRequire as __kkRequire } from 'node:module'; const require = __kkRequire(import.meta.url);",
  },
  logLevel: "warning",
});
console.log("built dist/main.mjs");
