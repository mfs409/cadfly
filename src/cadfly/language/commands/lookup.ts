import type { Block } from "../types";
import type { CommandDef } from "./types";

/**
 * A set of block kinds: the commands that say what each kind of block is, found
 * by id, and the making of blocks from them. A program, the editor and the
 * assistant are all about one set, which they are given.
 */
export class BlockSet {
  /** The commands, by id. */
  private readonly byId: Map<string, CommandDef>;

  /**
   * @param commands Every command of the set, in the order a palette shows them.
   */
  constructor(readonly commands: readonly CommandDef[]) {
    this.byId = new Map(commands.map((c) => [c.id, c]));
  }

  /**
   * The command with this id (a block's `kind`), or undefined if there is none.
   *
   * @param id The id of the command.
   */
  command(id: string): CommandDef | undefined {
    return this.byId.get(id);
  }

  /**
   * A new block of this kind, with every field at its default (and an empty
   * `inner`, if it holds blocks). Throws an Error for a kind that is not a
   * command.
   *
   * @param kind The kind of the block (a command id).
   * @param id The block's id.
   */
  blank(kind: string, id: string): Block {
    const def = this.command(kind);
    if (!def) throw new Error(`no such command: ${kind}`);
    const block: Block = { id, kind, args: Object.fromEntries(def.params.map((p) => [p.id, p.default])) };
    if (def.inner) block.inner = [];
    return block;
  }

  /**
   * A new block of this kind with some of its fields set, and the others at
   * their defaults. The block holds nothing yet.
   *
   * @param kind The kind of the block (a command id).
   * @param id The block's id.
   * @param args The fields to set, by parameter id.
   */
  with(kind: string, id: string, args: Record<string, string>): Block {
    const block = this.blank(kind, id);
    Object.assign(block.args, args);
    return block;
  }
}

/**
 * The set that `commandById`, `blankBlock` and `blockWith` use, while code is
 * still being moved over to being given a set.
 */
let installed = new BlockSet([]);

/**
 * Make this the set that `commandById`, `blankBlock` and `blockWith` use (done
 * once, when the commands have been built).
 *
 * @param set The set.
 */
export function installBlockSet(set: BlockSet): void {
  installed = set;
}

/**
 * The command with this id (a block's `kind`), or undefined if there is none,
 * in the installed set.
 *
 * @param id The id of the command.
 */
export function commandById(id: string): CommandDef | undefined {
  return installed.command(id);
}

/**
 * A new block of this kind, with every field at its default, in the installed
 * set.
 *
 * @param kind The kind of the block (a command id).
 * @param id The block's id.
 */
export function blankBlock(kind: string, id: string): Block {
  return installed.blank(kind, id);
}

/**
 * A new block of this kind with some of its fields set, in the installed set.
 *
 * @param kind The kind of the block (a command id).
 * @param id The block's id.
 * @param args The fields to set, by parameter id.
 */
export function blockWith(kind: string, id: string, args: Record<string, string>): Block {
  return installed.with(kind, id, args);
}
