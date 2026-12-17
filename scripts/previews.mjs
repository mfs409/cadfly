/**
 * Makes a small picture of each built-in example, for the Examples dialog. The
 * examples are built and drawn in worker threads, and the pictures go in
 * `local/previews`, which is not kept in the repository: a build makes them
 * again each time, and `preparePublic` copies them into the page. Run as
 * `node scripts/previews.mjs [workers]` it also says how long each part took.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";
import { app, root } from "./bundle.mjs";

/** Where the pictures are kept (not in the repository) */
const outDir = join(root, "local", "previews");
/** Where the code that makes them is bundled to */
const buildDir = join(root, "local", "previews-build");

/**
 * Makes a picture of every example, replacing the ones that were there, and
 * stops with an error if an example does not build.
 *
 * @param workers How many threads to build in. More than four does not help,
 *   because the slowest example sets the time.
 * @returns How long the work took, in milliseconds, for each example.
 */
export async function makePreviews(workers = Math.min(4, availableParallelism())) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  await build({
    entryPoints: [join(root, "scripts/previews/worker.ts"), join(root, "scripts/previews/ids.ts")],
    outdir: buildDir,
    bundle: true,
    platform: "node",
    format: "esm",
    outExtension: { ".js": ".mjs" },
    external: ["manifold-3d"],
    tsconfig: join(root, "tsconfig.json"),
    logLevel: "warning",
  });
  const queue = [...(await import(pathToFileURL(join(buildDir, "ids.mjs")).href)).ids];
  const times = [];
  await new Promise((resolve, reject) => {
    let running = workers;
    for (let n = 0; n < workers; n++) {
      const worker = new Worker(join(buildDir, "worker.mjs"), { workerData: { assets: join(app, "assets") } });
      const next = () => {
        const id = queue.shift();
        if (id !== undefined) return worker.postMessage(id);
        worker.terminate();
        if (--running === 0) resolve();
      };
      worker.on("message", (m) => {
        if (m.ready !== undefined) return next();
        if (m.error) return reject(new Error(`The example ${m.id} does not build: ${m.error}`));
        writeFileSync(join(outDir, `${m.id}.png`), m.png);
        times.push(m);
        next();
      });
      worker.on("error", reject);
    }
  });
  return times;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const started = performance.now();
  const times = await makePreviews(process.argv[2] ? Number(process.argv[2]) : undefined);
  console.log(`${times.length} pictures in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  for (const t of times.sort((a, b) => b.build + b.draw - a.build - a.draw).slice(0, 5)) console.log(`  ${t.id}: build ${t.build.toFixed(0)} ms, draw ${t.draw.toFixed(0)} ms`);
}
