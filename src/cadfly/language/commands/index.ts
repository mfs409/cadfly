import { Category, type Param } from "../types";
import { codeEntries } from "../../cad/entries/code";
import { shapesEntries } from "../../cad/entries/shapes";
import { sketchEntries } from "../../cad/entries/sketch";
import { placeEntries } from "../../cad/entries/place";
import { combineEntries } from "../../cad/entries/combine";
import { drawFlat, merged } from "../../cad/helpers";
import { BlockSet, blankBlock, blockWith, commandById, installBlockSet } from "./lookup";
import { type CommandEntry, type CommandMeaning, installMeanings, meaningOf } from "../../cad/meaning";
import { BlockColor, type CommandDef } from "./types";

/**
 * Commands: the kinds of block a program can be made of.
 *
 * A command is one kind of block: its word, its fields (`params`), and what it
 * builds. `COMMANDS` lists them all, and is the one place that says what a
 * block is, so adding a command adds a block everywhere.
 *
 * The commands are defined in pieces that are put together here: one set of
 * entries for each palette tab, with one entry for each command. The entries
 * are put in order and each is turned into a command for `COMMANDS`
 * (`finished`: the color derived from the category, the fields that stay
 * quiet, the modifiers and the sketches). The lookups `commandById`, and
 * `blankBlock` and `blockWith` for making blocks, are here too.
 */

/**
 * The color of the blocks that do something with variables (set, measure),
 * which are in the Code tab. The tab holds control blocks, `use` included, in
 * the Code color, and its tab is marked with that.
 */
const VARIABLE_COLOR = BlockColor.Variable;

/**
 * The commands whose color is not their category's, by id: the blocks about
 * variables
 */
const COLOR_OVERRIDES: Record<string, BlockColor> = Object.fromEntries(["set", "measure"].map((id) => [id, VARIABLE_COLOR]));

/** The color of the blocks of each category, which is also its tab's */
const CATEGORY_COLORS: Record<Category, BlockColor> = {
  [Category.Code]: BlockColor.Code,
  [Category.Shapes]: BlockColor.Shapes,
  [Category.Sketch]: BlockColor.Sketch,
  [Category.Place]: BlockColor.Place,
  [Category.Combine]: BlockColor.Combine,
};

/**
 * The fields that are neutral at their default (no twist, no rounding, no
 * turn, no offset), which are left out of the program the model reads
 */
const NEUTRAL_FIELDS = ["twist", "taper", "corner", "rotate", "offset", "top"];

/** The shapes that sit at the origin unless told otherwise */
const AT_ORIGIN = ["box", "cylinder", "sphere", "import"];

/**
 * Is this field of this command left out of the program the model reads while
 * it has its default? (`Param.quiet`)
 */
function isQuiet(c: CommandEntry, p: Param): boolean {
  // a transform that does not move, turn or scale says nothing of it
  if (c.id === "transform") return true;
  // a shape at the origin says nothing of its position
  if (AT_ORIGIN.includes(c.id) && ["x", "y", "z"].includes(p.id)) return true;
  return NEUTRAL_FIELDS.includes(p.id);
}

/**
 * The blocks that change what is inside them, or cut or keep parts of it
 * (`modifier`): disabled, they do nothing, and the shapes inside pass through
 * (joined, as a union would). A subtract that is switched off shows the cutters
 * too, and an intersect that is switched off shows all of its shapes.
 */
const MODIFIERS = ["transform", "mirror", "round", "fillet", "chamfer", "shell", "lineUp", "placeAgainst", "subtract", "intersect"];

/**
 * A table entry made into a command and what it does: its color filled in (the
 * category's, unless `COLOR_OVERRIDES` names the entry), its quiet fields
 * marked, its `make` wrapped if it is a modifier or made from its `sketch`. The
 * entry is not changed.
 */
function finished(c: CommandEntry): { def: CommandDef; meaning: CommandMeaning } {
  const { loop, moveOverlays, run, sketch, make: written, ...structure } = c;
  let make = written;
  // a block that draws a flat shape: its `sketch` says what outlines, and the
  // shape it builds is those, joined
  if (sketch) make = (env, a) => drawFlat(env, a.block, a);
  const modifier = MODIFIERS.includes(c.id);
  if (modifier) {
    // disabled, it does nothing and the shapes inside pass through
    const change = make!;
    make = (env, a, kids) => (a.block.disabled === true ? merged(env, a, kids) : change(env, a, kids));
  }
  const def: CommandDef = {
    ...structure,
    color: COLOR_OVERRIDES[c.id] ?? CATEGORY_COLORS[c.category],
    params: c.params.map((p) => (isQuiet(c, p) ? { ...p, quiet: true } : p)),
    ...(modifier ? { modifier } : {}),
    ...(make ? { shape: true } : {}),
  };
  return { def, meaning: { ...(loop ? { loop } : {}), ...(moveOverlays ? { moveOverlays } : {}), ...(run ? { run } : {}), ...(sketch ? { sketch } : {}), ...(make ? { make } : {}) } };
}

/**
 * The order of the commands: the order of the palette within each tab, and the
 * order the blocks are described to the model in. It is not grouped by tab
 * (the Code tab's `set` comes before the Shapes tab's `import`, and so on), so
 * the table is listed here, by id, instead of following the files.
 */
const ORDER = [
  "set",
  "import",
  "repeat",
  "if",
  "else",
  "use",
  "box",
  "cylinder",
  "sphere",
  "solid",
  "vertices",
  "faces",
  "vertex",
  "face",
  "rectangle",
  "circle",
  "text",
  "polygon",
  "point",
  "extrude",
  "revolve",
  "loft",
  "bottom",
  "top",
  "sweep",
  "transform",
  "mirror",
  "round",
  "fillet",
  "chamfer",
  "shell",
  "lineUp",
  "placeAgainst",
  "measure",
  "union",
  "subtract",
  "intersect",
];

/**
 * The entries of all the tabs, put in the order of `ORDER`. Throws an Error if
 * `ORDER` leaves out an entry, names one twice, or names one that is not there:
 * a command added to a tab's file must be added to `ORDER` too.
 */
function inOrder(entries: readonly CommandEntry[]): CommandEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  if (byId.size !== entries.length || ORDER.length !== byId.size || ORDER.some((id) => !byId.has(id))) {
    throw new Error("commands/index.ts: ORDER must list every command exactly once");
  }
  return ORDER.map((id) => byId.get(id)!);
}

/**
 * Every command: the entries of the five tabs, in order, each made
 * into a command
 */
const FINISHED = inOrder([...codeEntries, ...shapesEntries, ...sketchEntries, ...placeEntries, ...combineEntries]).map(finished);
export const COMMANDS: readonly CommandDef[] = FINISHED.map((f) => f.def);
/** The block set of CADFly: every command above. */
export const BLOCKS = new BlockSet(COMMANDS);
installBlockSet(BLOCKS);
installMeanings(new Map(FINISHED.map((f) => [f.def.id, f.meaning])));

export { BlockSet, CATEGORY_COLORS, blankBlock, blockWith, commandById, meaningOf };
export { FLAT_SHAPES, MAX_BUILT_BLOCKS, POINT_HOLDERS, POINT_LIST_FLOW, SHAPES, canDisable, canHide } from "./types";
export { BlockColor } from "./types";
export type { CommandEntry, CommandMeaning } from "../../cad/meaning";
export type { CommandDef } from "./types";
