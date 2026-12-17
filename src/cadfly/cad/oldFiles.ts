import type { Program, Script } from "blockspression/src/language/types";
import { type Project, parseProject } from "blockspression/src/language/format";
import { CAD_BLOCKS } from "./definitions";
import { FlowContext } from "./flow";
import { validateStlFiles } from "./files";
import { fromText } from "./textLayout";

/**
 * Reading the project files of the first version, which kept the blocks inside
 * a block as one list: the parts of a solid or a loft (its vertices and faces,
 * its bottom and top) and the else of an if were blocks of their own, and a
 * sweep's shape and path were one list. Such a file is made into a program in
 * slots as it is read. A file of the current version is read as it is.
 */

/** A block as the first version of the file kept it. */
interface OldBlock {
  /** Unique within the program */
  id: string;
  /** The kind of block */
  kind: string;
  /** The fields, by id */
  args: Record<string, string | boolean>;
  /** Everything held inside, in one list */
  inner?: OldBlock[];
  /** Built, but left out of the picture */
  hidden?: boolean;
  /** Switched off */
  disabled?: boolean;
  /** Shows only its header */
  collapsed?: boolean;
}

/** A script as the first version of the file kept it. */
interface OldScript extends Omit<Script, "blocks"> {
  /** The blocks, from top to bottom */
  blocks: OldBlock[];
}

/**
 * Make sure that what a file of the first version holds as its program is
 * shaped like one (scripts with blocks, blocks with kinds, fields and lists),
 * so that it can be read. What is in the blocks is checked after it is made
 * into slots, like any program. Throws an Error if the shape is not right.
 *
 * @param program The `program` part of a file.
 */
function assertOldLayout(program: unknown): asserts program is OldScript[] {
  const bad = () => new Error("not a block program file");
  const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
  const block = (b: unknown, depth: number) => {
    if (!isObject(b) || typeof b.kind !== "string" || typeof b.id !== "string" || !isObject(b.args) || depth > 40) throw bad();
    if (b.inner !== undefined) {
      if (!Array.isArray(b.inner)) throw bad();
      for (const k of b.inner) block(k, depth + 1);
    }
  };
  if (!Array.isArray(program)) throw bad();
  for (const script of program) {
    if (!isObject(script) || !Array.isArray(script.blocks)) throw bad();
    for (const b of script.blocks) block(b, 0);
  }
}

/**
 * Make the program of a file of the first version into a program in slots.
 * The parts that were blocks become slots, a sweep's one list is divided into
 * its path (what has a vertex in it) and its shape, and a `set`, `repeat` or
 * `if` becomes the block type for the place it is in. A block that holds what
 * it should not is left as it is, for whoever checks the result to find.
 *
 * @param program The `program` part of the file, which is not trusted.
 */
export function upgradeProgram(program: unknown): Program {
  assertOldLayout(program);
  return program.map((script): Script => ({ ...script, blocks: script.blocks.map((b) => fromText(b, FlowContext.Shapes)) }));
}

/**
 * Read a saved project: the program in slots, and the STL files. A file of the
 * first version is made into slots as it is read. Throws an Error that says
 * what is wrong if it cannot be read.
 *
 * @param text The text of the file.
 */
export function readProject(text: string): Project {
  return parseProject(CAD_BLOCKS, text, validateStlFiles, upgradeProgram);
}
