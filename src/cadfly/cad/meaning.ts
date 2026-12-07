/**
 * What a command does when a program runs, kept apart from what it is (the
 * `CommandDef`). A program is a tree. A block with `make` builds one shape,
 * either a solid or a flat shape in its own u, v plane. If it builds its inner
 * blocks (`CommandDef.buildsInner`), the shapes inside are built first and
 * handed to `make` as `kids`, and `make` merges or changes them into the one
 * shape the block stands for. A block with `run` builds nothing, and only sets
 * something up (a variable). A block with `sketch` is a flat shape drawn from
 * its fields.
 */

import type { SketchShape } from "../geometry/sketch";
import type { CommandDef } from "../language/commands/types";
import { BlockArgs, Env, type Overlay } from "../language/env";
import type { Shape } from "../language/types";

/** What a command does when a program runs. */
export interface CommandMeaning {
  /**
   * For a block that runs what is inside it again and again: the name of the
   * counter, and how many passes
   */
  loop?: (env: Env, a: BlockArgs) => { counter: string; times: number };
  /**
   * For a block that moves what is inside it (transform, mirror): move the
   * points and faces drawn for the shapes inside the same way (change them in
   * place, or `add` new ones). They are only for looking at, so they are only
   * as exact as the move is simple.
   */
  moveOverlays?: (a: BlockArgs, overlays: Overlay[], add: (o: Overlay) => void) => void;
  /** For a block that does something but makes no shape (`set`) */
  run?: (env: Env, a: BlockArgs) => void;
  /**
   * For a block that is a shape: build it. `kids` are the shapes inside. Null
   * means "nothing to show" (hide).
   */
  make?: (env: Env, a: BlockArgs, kids: Shape[]) => Shape | null;
  /**
   * For a block that makes a flat shape (rectangle, circle, polygon, text): the
   * outlines it stands for
   */
  sketch?: (env: Env, a: BlockArgs) => SketchShape | SketchShape[];
}

/**
 * A command as it is written in the table: what it is and what it does
 * together, without its color (which `finished` fills in from its category, or
 * from `COLOR_OVERRIDES`) and without `shape` (which `finished` works out from
 * whether it can be built).
 */
export type CommandEntry = Omit<CommandDef, "color" | "shape"> & CommandMeaning;

/** What the commands of CADFly's block set do when a program runs, by id. */
let meanings: ReadonlyMap<string, CommandMeaning> = new Map();

/**
 * Make these what the commands do (done once, when the commands have been
 * built).
 *
 * @param table What each command does, by id.
 */
export function installMeanings(table: ReadonlyMap<string, CommandMeaning>): void {
  meanings = table;
}

/**
 * What the command with this id does when a program runs, if it does anything.
 *
 * @param id The id of the command.
 */
export function meaningOf(id: string): CommandMeaning | undefined {
  return meanings.get(id);
}
