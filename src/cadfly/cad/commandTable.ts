/**
 * What a command is: the `CommandDef` that every entry of CADFly's table of
 * commands is described by, the set of them that can be looked up by id, and
 * the limits and lists that the commands are written against.
 *
 * A command is one kind of block: its word, its fields (`params`), what may
 * sit inside it, and how it is drawn. What it builds is a different matter,
 * kept apart in `CommandMeaning`. The table describes what a block holds as
 * one list of blocks, with the parts of a solid or a loft as blocks of their
 * own, and the block definitions made from it divide that list into slots.
 */

/** The group a command belongs to, which is also a tab of the palette */
export enum Category {
  /** Control blocks: variables, repeats, conditions and scripts */
  Code = "code",
  /** Solid shapes */
  Shapes = "shapes",
  /** Flat shapes and what they are made of */
  Sketch = "sketch",
  /** Blocks that move and turn shapes */
  Place = "place",
  /** Blocks that join, cut and finish shapes */
  Combine = "combine",
}

/**
 * The colors a block can have, each named by what it is for. The color itself
 * is not part of the language: the theme says what each one looks like.
 */
export enum BlockColor {
  /** Control blocks, and the Code tab */
  Code = "code",
  /** Solid shapes, and the Shapes tab */
  Shapes = "shapes",
  /** Flat shapes, and the Sketch tab */
  Sketch = "sketch",
  /** Blocks that move and turn shapes, and the Place tab */
  Place = "place",
  /** Blocks that join, cut and finish shapes, and the Combine tab */
  Combine = "combine",
  /** Blocks that do something with variables (set, measure) */
  Variable = "variable",
}

/** What kind of thing a block's field holds */
export type ParamType =
  /** A number, or arithmetic using variables */
  | { kind: "expr" }
  /** The name of a variable */
  | { kind: "var" }
  /**
   * An optional label for a block, for people to read: empty unless someone
   * adds one, not unique, and nothing refers to it
   */
  | { kind: "caption" }
  /**
   * Free text, such as the vertex numbers of a face: 1 2 3 4. `suggestions` are
   * offered while typing; anything else may still be typed.
   */
  | { kind: "text"; suggestions?: readonly string[] }
  /** The name of an STL file that the project has loaded */
  | { kind: "file" }
  /** One of a fixed list: `value` is what is kept, `label` what is shown */
  | { kind: "choice"; options: readonly { value: string; label: string }[] }
  /** A tick that is on or off */
  | { kind: "flag" };

/** One field of a command: what it holds, how it is shown, and its default */
export interface Param {
  /** The key of the field in a block's `args`, and its name in block text */
  id: string;
  /**
   * In block text the value may come without the name, straight after the
   * kind: `face 1 2 3 4`
   */
  positional?: boolean;
  /**
   * The program shown to the model leaves this field out while it has its
   * default (a neutral value, like no twist)
   */
  quiet?: boolean;
  /** Shown before the field */
  label: string;
  /** What kind of thing the field holds, which decides how it is edited */
  type: ParamType;
  /**
   * What a new block starts with, and what a block that has no value for the
   * field uses: text for most kinds of field, a boolean for a flag
   */
  default: string | boolean;
}

/**
 * A block as the table writes it down when it says what a new block starts out
 * holding: the blocks inside it are one list, and the parts of a solid or a
 * loft are blocks of their own.
 */
export interface TableBlock {
  /** Unique among the blocks a starter makes */
  id: string;
  /** The command the block is of */
  kind: string;
  /** The values of the fields, by parameter id */
  args: Record<string, string | boolean>;
  /** The blocks held inside, in order */
  inner?: TableBlock[];
}

/**
 * One command, as the rest of the program sees it. Only `id`, `word`,
 * `category`, `color` and `params` are always present; the others describe what
 * kind of block it is and how it is drawn and edited.
 */
export interface CommandDef {
  /** The block's `kind`: unique, and what programs and block text call it */
  id: string;
  /** The word the block starts with */
  word: string;
  /**
   * One line saying what the block means, for people and for the model that
   * writes programs
   */
  hint: string;
  /** The palette tab the block is offered in */
  category: Category;
  /**
   * The color of the block: its category's, unless the table says otherwise
   */
  color: BlockColor;
  /** The block's fields, in the order they are drawn */
  params: Param[];
  /** The kinds of block that may sit inside this one (a C-shaped block) */
  inner?: readonly string[];
  /**
   * The blocks a new block of this kind starts out holding, so that it works
   * straight away (an extrude starts with a rectangle, for example). Absent for
   * a kind that starts out empty. Only for a block that has `inner`.
   *
   * @param table The commands, to make the blocks from.
   * @param nextId Gives a new id each time it is called, one for each block
   *               made (the ones inside others too).
   */
  starter?: (table: CommandTable, nextId: () => string) => TableBlock[];
  /**
   * The block makes a shape of its own, a solid or a flat one, so that it can
   * have an eye. A block that sets a variable, one that only reports on what is
   * inside it, and a piece of a bigger block still may not (see `canHide`).
   */
  shape?: boolean;
  /**
   * The shapes inside are combined or changed by this block into the one shape
   * it stands for. A block that has `inner` but not this (if, solid, polygon,
   * ...) reads or builds its inner blocks itself.
   */
  buildsInner?: boolean;
  /**
   * The first shape inside is the base (the others are cut from it, or moved to
   * it): it is labeled as the base
   */
  baseFirst?: boolean;
  /**
   * A piece of a bigger block: it may only appear inside a block that lists it
   * in `inner`
   */
  piece?: boolean;
  /**
   * For a piece: what it belongs to, for the palette ("a sketch" if not said)
   */
  partOf?: string;
  /**
   * The word and the fields say it all: a model with a small window is not told
   * the hint
   */
  plain?: boolean;
  /**
   * A button at the end of the block's header, shown while `when` is true:
   * pressing it asks for `id` to be done for this block
   */
  button?: { id: string; label: string; when: (block: TableBlock) => boolean };
  /**
   * Fields that only change how the block is shown, not what the program makes
   * (the points and faces of a solid shown in the view): changing one is not an
   * edit to the design
   */
  viewOnly?: readonly string[];
  /**
   * A piece that is a fixed part of its parent: made with it, not in the
   * palette, and it cannot be pulled out (the sections of a solid, the ends of
   * a loft)
   */
  automatic?: boolean;
  /**
   * Its header starts with a number badge: how many of its kind come before it
   * in its block, plus one, after this prefix (the vertices of a solid, which
   * faces refer to, are 1 2 3; the faces are f1 f2 f3)
   */
  numbered?: string;
  /**
   * The block only reports on what is inside it and passes it through unchanged
   * (measure): it has no eye or power switch, and a "?" shows what it found
   */
  observer?: boolean;
  /**
   * The block changes the shapes inside it (transform, round, fillet, ...), or
   * cuts or keeps parts of them (subtract, intersect), rather than making
   * them. It has a power switch (`Block.disabled`) besides its eye: disabled,
   * it does nothing and the shapes inside pass through as they were, joined
   * (so a subtract that is switched off shows its cutters too).
   */
  modifier?: boolean;
  /**
   * A shorter hint, for a model with a small window (used instead of `hint`; a
   * block with neither is told nothing)
   */
  short?: string;
}

/**
 * May a block of this kind be hidden (the eye)? Only a block that makes a shape
 * of its own can be: not one that sets a variable, one that only reports on
 * what is inside it, or a piece of a bigger block.
 *
 * @param def The command the block is of.
 */
export function canHide(def: CommandDef): boolean {
  return def.shape === true && !def.observer && !def.piece;
}

/**
 * May a block of this kind be switched off (the power switch)? Only a block
 * that changes what is inside it can be: switched off, the shapes inside pass
 * through as they were.
 *
 * @param def The command the block is of.
 */
export function canDisable(def: CommandDef): boolean {
  return def.modifier === true;
}

/**
 * A set of commands, found by id, and the making of table blocks from them.
 * The interpreter and the block definitions are both about one set.
 */
export class CommandTable {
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
   * A new table block of this kind, with every field at its default (and an
   * empty `inner`, if it holds blocks). Throws an Error for a kind that is not
   * a command.
   *
   * @param kind The kind of the block (a command id).
   * @param id The block's id.
   */
  blank(kind: string, id: string): TableBlock {
    const def = this.command(kind);
    if (!def) throw new Error(`no such command: ${kind}`);
    const block: TableBlock = { id, kind, args: Object.fromEntries(def.params.map((p) => [p.id, p.default])) };
    if (def.inner) block.inner = [];
    return block;
  }

  /**
   * A new table block of this kind with some of its fields set, and the
   * others at their defaults. The block holds nothing yet.
   *
   * @param kind The kind of the block (a command id).
   * @param id The block's id.
   * @param args The fields to set, by parameter id.
   */
  with(kind: string, id: string, args: Record<string, string>): TableBlock {
    const block = this.blank(kind, id);
    Object.assign(block.args, args);
    return block;
  }
}

/**
 * What a block that works on flat shapes (extrude, revolve, a loft's ends, a
 * sweep) may hold: the blocks that can make or change a flat shape
 */
export const FLAT_SHAPES = ["set", "repeat", "if", "use", "rectangle", "circle", "polygon", "text", "transform", "mirror", "round", "union", "intersect", "subtract"] as const;

/**
 * Every kind of block that makes a shape, or sets a variable: what a block
 * that holds shapes may hold
 */
export const SHAPES = ["set", "repeat", "if", "use", "import", "box", "cylinder", "sphere", "solid", "rectangle", "circle", "polygon", "text", "extrude", "revolve", "loft", "sweep", "transform", "mirror", "round", "fillet", "chamfer", "shell", "measure", "union", "intersect", "subtract", "inlay", "lineUp", "placeAgainst", "standOn"] as const;

/**
 * A program may build at most this many blocks in all, counting every pass of
 * every repeat (a run stops there)
 */
export const MAX_BUILT_BLOCKS = 5000;

/**
 * The blocks that hold a list of points, by kind of holder, with the kind of
 * block that is one point of the list: a polygon's `point`, a solid's section
 * of `vertex` blocks, and a sweep's path (its `vertex` blocks, beside the flat
 * shape it carries).
 */
export const POINT_HOLDERS: Readonly<Record<string, string>> = { polygon: "point", vertices: "vertex", sweep: "vertex" };
