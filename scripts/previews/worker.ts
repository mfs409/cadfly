/**
 * Builds one example at a time and draws it as a small picture. It runs in a
 * worker thread: the driver sends an example's id, and the worker answers with
 * the picture's bytes and how long the build and the drawing took.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { runProgram } from "../../src/cadfly/cad/run";
import { EXAMPLES } from "../../src/cadfly/examples/index";
import { installFonts } from "../../src/cadfly/geometry/fonts";
import { createManifoldKernel } from "../../src/cadfly/geometry/manifold";
import { drawPicture, type Part } from "./render";

/** What the driver tells a worker when it starts */
interface WorkerData {
  /** The folder that holds the fonts */
  assets: string;
}

const { assets } = workerData as WorkerData; // cast: the driver is the only one that starts this worker
const started = performance.now();
const kernel = await createManifoldKernel();
await installFonts(async (file) => {
  const bytes = await readFile(join(assets, file));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
});
parentPort!.postMessage({ ready: performance.now() - started });

parentPort!.on("message", (id: string) => {
  const example = EXAMPLES.find((e) => e.id === id)!;
  const t0 = performance.now();
  const run = runProgram(kernel, example.program);
  const t1 = performance.now();
  if (run.problem) {
    parentPort!.postMessage({ id, error: run.problem.message, build: t1 - t0 });
    return;
  }
  const parts: Part[] = run.shapes.filter((s) => !s.preview && !s.piece).map((s) => ({ mesh: s.solid.mesh() }));
  const png = drawPicture(parts);
  const t2 = performance.now();
  parentPort!.postMessage({ id, png, build: t1 - t0, draw: t2 - t1 });
});
