import { type Block, Category } from "../types";
import { BlockColor, type CommandDef } from "./types";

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
   * @param categoryColors The color of each category, which is also the color
   *                       of its tab in the palette.
   */
  constructor(
    readonly commands: readonly CommandDef[],
    private readonly categoryColors: Readonly<Record<Category, BlockColor>>,
  ) {
    this.byId = new Map(commands.map((c) => [c.id, c]));
  }

  /**
   * The color of a category of blocks, which is also its tab's.
   *
   * @param category The category.
   */
  categoryColor(category: Category): BlockColor {
    return this.categoryColors[category];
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
