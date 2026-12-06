/**
 * Builds the worker for production.
 *
 *   node scripts/build.mjs             bundle src/main.ts (keeper) and src/archiver.ts into dist/bundle/*.mjs
 *   node scripts/build.mjs --check D   after `pnpm deploy D`, fail if D/node_modules holds a different
 *                                      version of an npm package than the one our code was built against
 *
 * Our own workspace packages (@kakehiki/*) are compiled into the bundle; npm packages stay external and
 * are installed beside it by `pnpm deploy --prod` with a hoisted node_modules, so plain `node` runs it.
 * A hoisted install keeps one version of each package at the top, which can differ from the version a
 * workspace package resolved; externals.json records what each import resolved to, and --check compares.
 */
import { existsSync } from "node:fs";
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const BUNDLE = join(DIST, "bundle");
const OWN = /^@kakehiki\//;
/**
 * npm packages compiled into the bundle too: @dicebear's styles import their JSON without `with { type: "json" }`,
 * which a bundler accepts and Node's own ESM loader refuses (ERR_IMPORT_ATTRIBUTE_MISSING, the 6 Dec worker crash).
 */
const INLINE = /^@dicebear\//;
const TARGET = "node22.12";

/**
 * Files our code reads at a path relative to its own source file. In the bundle that file is
 * dist/bundle/*.mjs, so each folder is copied to where the same relative path lands from there.
 */
const ASSETS = [
  // packages/db/src/migrate.ts reads "../migrations": from dist/bundle that is dist/migrations.
  { from: "../../packages/db/migrations", to: "migrations", mustContain: "meta/_journal.json" },
];

const packageName = (path) =>
  path.startsWith("@") ? path.split("/").slice(0, 2).join("/") : path.split("/")[0];

/** The version of `name` that Node would load from `importer`, found the way Node walks up. */
async function resolvedVersion(name, importer) {
  let dir = dirname(importer);
  while (true) {
    const manifest = join(dir, "node_modules", name, "package.json");
    if (existsSync(manifest)) return JSON.parse(await readFile(manifest, "utf8")).version;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`cannot find ${name} from ${importer}`);
    dir = parent;
  }
}

async function bundle() {
  const { build } = await import("esbuild");
  await rm(DIST, { recursive: true, force: true });

  const externalizeNpm = {
    name: "externalize-npm",
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (args) => {
        if (OWN.test(args.path) || INLINE.test(args.path)) return undefined;
        return { path: args.path, external: true };
      });
    },
  };

  const result = await build({
    absWorkingDir: ROOT,
    entryPoints: { main: "src/main.ts", archiver: "src/archiver.ts" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: TARGET,
    splitting: true,
    outdir: BUNDLE,
    outExtension: { ".js": ".mjs" },
    chunkNames: "[name]-[hash]",
    sourcemap: true,
    metafile: true,
    logLevel: "warning",
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
    plugins: [externalizeNpm],
  });

  // Each npm import, with the version its importer resolved.
  const externals = new Map();
  for (const [input, meta] of Object.entries(result.metafile.inputs)) {
    for (const imp of meta.imports) {
      if (!imp.external) continue;
      if (imp.path.startsWith("node:") || builtinModules.includes(imp.path)) continue;
      const name = packageName(imp.path);
      const version = await resolvedVersion(name, join(ROOT, input));
      const seen = externals.get(name);
      if (seen && seen !== version) {
        throw new Error(`${name} resolves to ${seen} and ${version} from different files`);
      }
      externals.set(name, version);
    }
  }
  const sorted = Object.fromEntries([...externals].sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(join(BUNDLE, "externals.json"), `${JSON.stringify(sorted, null, 2)}\n`);

  // One-file lazy module wrappers crash when a constant is read before its wrapper ran.
  for (const file of await readdir(BUNDLE)) {
    if (!file.endsWith(".mjs")) continue;
    if ((await readFile(join(BUNDLE, file), "utf8")).includes("__esm(")) {
      throw new Error(`${file} contains a lazy __esm wrapper`);
    }
  }

  for (const asset of ASSETS) {
    const to = join(DIST, asset.to);
    await cp(join(ROOT, asset.from), to, { recursive: true });
    if (!existsSync(join(to, asset.mustContain))) {
      throw new Error(`${asset.to} is missing ${asset.mustContain}`);
    }
  }

  console.log(`[build] dist/bundle/main.mjs, archiver.mjs · ${externals.size} npm packages external`);
}

async function check(deployDir) {
  const wanted = JSON.parse(await readFile(join(deployDir, "dist/bundle/externals.json"), "utf8"));
  const problems = [];
  for (const [name, version] of Object.entries(wanted)) {
    const manifest = join(deployDir, "node_modules", name, "package.json");
    if (!existsSync(manifest)) {
      problems.push(`${name}: missing (built against ${version})`);
      continue;
    }
    const actual = JSON.parse(await readFile(manifest, "utf8")).version;
    if (actual !== version) problems.push(`${name}: ${actual} installed, built against ${version}`);
  }
  if (problems.length > 0) {
    console.error(`[build] deploy check failed:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`[build] deploy check: ${Object.keys(wanted).length} npm packages match`);
}

const checkAt = process.argv.indexOf("--check");
if (checkAt === -1) await bundle();
else await check(resolve(process.argv[checkAt + 1]));
