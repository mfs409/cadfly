import type { Block, Program } from "blockspression/src/language/types";
import { BUILD } from "blockspression/src/language/types";
import { CAD_BLOCKS } from "../../src/cadfly/cad/definitions";

/**
 * Small builders for blocks and programs in slots, which is how the editor,
 * the project, the interpreter and the assistant keep them.
 */

/**
 * A block with an id. The last argument is what is inside it (a list of
 * blocks, which go in the first slot that takes all of them, or in the first
 * slot when none does, so that a test can build a program the editor would
 * not allow), or other fields of the block (`hidden`, `slots`, ...). A block
 * that has slots always has all of them, empty unless filled; use `holding`
 * to fill several.
 */
export const blk = (id: string, kind: string, args: Record<string, string | boolean> = {}, rest: Block[] | Partial<Block> = {}): Block => {
  const block: Block = { id, kind, args };
  const slots = CAD_BLOCKS.slotsOf(kind);
  if (slots.length) block.slots = Object.fromEntries(slots.map((s) => [s.id, [] as Block[]]));
  if (Array.isArray(rest)) {
    const slot = (rest.length ? CAD_BLOCKS.slotThatTakes(kind, rest.map((b) => b.kind)) : undefined) ?? slots[0];
    if (slot) block.slots![slot.id] = rest;
    else if (rest.length) throw new Error(`${kind} has no slot to hold ${rest.map((b) => b.kind).join(", ")}`);
  } else Object.assign(block, rest);
  return block;
};

/**
 * A block with blocks in named slots (the vertices and the faces of a solid,
 * the bottom and the top of a loft, the then and the else of an if). The slots
 * that are not named are empty.
 *
 * @param id The block's id.
 * @param kind The block's kind.
 * @param args The fields to set.
 * @param inside The blocks of each slot, by slot id.
 * @param rest Other fields of the block (`hidden`, ...).
 */
export const holding = (id: string, kind: string, args: Record<string, string | boolean>, inside: Record<string, Block[]>, rest: Partial<Block> = {}): Block => {
  const block = blk(id, kind, args, rest);
  for (const [slot, blocks] of Object.entries(inside)) {
    if (!block.slots || !(slot in block.slots)) throw new Error(`${kind} has no slot ${slot}`);
    block.slots[slot] = blocks;
  }
  return block;
};

/** A box, 10 deep and 10 high, `w` wide (10 unless said) */
export const box = (id: string, w = "10") => blk(id, "box", { w, d: "10", h: "10" });

/** A `set` block: the variable `name` is `value` */
export const set = (id: string, name = "w", value = "5") => blk(id, "set", { name, value });

/** The ids of blocks, in order */
export const ids = (blocks: Block[]) => blocks.map((b) => b.id);

/** The ids of each script's blocks */
export const columns = (p: Program) => p.map((s) => ids(s.blocks));

/**
 * Three scripts: build (a1, a2) at the top left, a function called `b` (b1)
 * lower down, and a function called `c` (c1, c2) to the right of build, level
 * with it
 */
export const three = (): Program => [
  { id: "s1", name: "build", blocks: [box("a1"), box("a2")] },
  { id: "s2", name: "b", blocks: [box("b1")] },
  { id: "s3", name: "c", inputs: "w", blocks: [box("c1"), box("c2")] },
];

/** A program of just `build`, made of these blocks (a program with nothing in it, if there are none) */
export function oneScript(blocks: Block[]): Program {
  return [{ id: "s1", name: BUILD, blocks }];
}

/** The blocks at the top of a program's scripts, in the order they are stored */
export function topBlocks(program: Program): Block[] {
  return program.flatMap((s) => s.blocks);
}
