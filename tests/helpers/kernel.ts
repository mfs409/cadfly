/**
 * The geometry kernel for a test file: made once, the first time it is asked
 * for, and shared by every test in the file. Starting it takes a moment, and
 * a test that needs one only reads from it.
 */
import type { Kernel } from "../../src/cadfly/geometry/kernel";
import { createManifoldKernel } from "../../src/cadfly/geometry/manifold";

/** The kernel, once it has been started */
let started: Promise<Kernel> | undefined;

/** The real geometry kernel, started on the first call and the same one after that. */
export function sharedKernel(): Promise<Kernel> {
  started ??= createManifoldKernel();
  return started;
}
