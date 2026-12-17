import { type CommandDef, type Param, type TableBlock, canDisable, canHide } from "./commandTable";
import { type BlockDefinitions, type BlockTypeDef, type FieldDef, type FieldType, type PaletteEntry, type SlotDef, type StarterBlock } from "blockspression/src/language/definitions";
import { BlockSet } from "blockspression/src/language/commands";
import { BLOCKS, COMMANDS } from "./blocks";
import { FLOW, FlowContext, variantOf } from "./flow";

/**
 * CADFly's blocks as block definitions, worked out from the table of commands.
 * Where the table has a block hold one list of blocks, the definitions give
 * the block slots, so that a solid has a slot of vertices and a slot of faces
 * and a loft has a bottom and a top. A `set`, `repeat` or `if` is one block
 * type for shapes and one for each kind of list of points, and one palette
 * entry offers all of them.
 */

/** The blocks that exist only as a part of another block's slots, or as a branch of an if: they are not block types. */
const FOLDED = ["else", "vertices", "faces", "bottom", "top", "base", "clear", "fill"];

/**
 * The block types that a list of the table's kinds becomes in a place: pieces
 * that are now slots are left out, and `set`, `repeat` and `if` are the ones
 * for the place.
 *
 * @param kinds The kinds a command's inner list names.
 * @param context The place the blocks go in.
 */
function accepting(kinds: readonly string[], context: FlowContext): string[] {
  return [...new Set(kinds.filter((k) => !FOLDED.includes(k)).map((k) => variantOf(k, context)))];
}

/** What a list of points takes: the point itself, and the blocks that make points from a formula. */
const pointList = (point: string, context: FlowContext) => [point, ...FLOW.map((k) => variantOf(k, context))];

/**
 * A field of the table as a field of a block type.
 *
 * @param p The table's field.
 */
function fieldOf(p: Param): FieldDef {
  const types: Record<string, FieldType> = {
    expr: { kind: "expr" },
    var: { kind: "name", namespace: "variable" },
    caption: { kind: "caption" },
    file: { kind: "asset", assetKind: "stl" },
    flag: { kind: "flag" },
  };
  const type: FieldType = p.type.kind === "choice" ? { kind: "choice", options: p.type.options } : p.type.kind === "text" ? { kind: "text", suggestions: p.type.suggestions } : types[p.type.kind];
  return { id: p.id, label: p.label, type, default: p.default, ...(p.positional || p.quiet ? { assistant: { positional: p.positional, quiet: p.quiet } } : {}) };
}

/**
 * The slots of a block, by the kind of block it is: the places that its inner
 * list of blocks is divided into.
 *
 * @param c The command.
 * @param context The place the block is in, which decides what a `repeat` or an `if` holds.
 */
function slotsOf(c: CommandDef, context: FlowContext): SlotDef[] {
  const piece = (kind: string) => COMMANDS.find((x) => x.id === kind)!;
  const inner = c.inner ?? [];
  switch (c.id) {
    case "if":
      return [{ id: "then", accepts: holds(context) }, { id: "else", label: "else", accepts: holds(context) }];
    case "solid":
      return [
        { id: "vertices", label: "vertices", accepts: pointList("vertex", FlowContext.Vertices), numbered: piece("vertex").numbered },
        { id: "faces", label: "faces", accepts: ["face"], numbered: piece("face").numbered, button: { id: piece("faces").button!.id, label: piece("faces").button!.label, when: (b) => !b.slots?.faces?.length } },
      ];
    case "loft":
      return [{ id: "bottom", label: "bottom", accepts: accepting(piece("bottom").inner!, FlowContext.Shapes) }, { id: "top", label: "top", accepts: accepting(piece("top").inner!, FlowContext.Shapes) }];
    case "inlay":
      return ["base", "clear", "fill"].map((id) => ({ id, label: id, accepts: accepting(piece(id).inner!, FlowContext.Shapes) }));
    case "sweep":
      return [{ id: "shape", label: "shape", accepts: accepting(inner.filter((k) => k !== "vertex"), FlowContext.Shapes) }, { id: "path", label: "path", accepts: pointList("vertex", FlowContext.Vertices) }];
    case "polygon":
      return [{ id: "points", accepts: pointList("point", FlowContext.Points) }];
    default:
      if (c.id === "repeat") return [{ id: "do", accepts: holds(context) }];
      return inner.length === 0 ? [] : [{ id: "inside", accepts: accepting(inner, FlowContext.Shapes), ...(c.baseFirst ? { baseFirst: true } : {}) }];
  }
}

/**
 * What a `repeat` or an `if` in a place holds.
 *
 * @param context The place.
 */
function holds(context: FlowContext): string[] {
  if (context === FlowContext.Points) return pointList("point", context);
  if (context === FlowContext.Vertices) return pointList("vertex", context);
  return accepting(COMMANDS.find((c) => c.id === "repeat")!.inner!, FlowContext.Shapes);
}

/**
 * One block type, for a command in a place.
 *
 * @param c The command.
 * @param context The place the block type is for.
 */
function typeOf(c: CommandDef, context: FlowContext): BlockTypeDef {
  const solid = c.id === "solid";
  const fields = c.params.map(fieldOf);
  if (solid) {
    for (const [id, piece] of [["showVertices", "vertices"], ["showFaces", "faces"]]) {
      const show = COMMANDS.find((x) => x.id === piece)!.params[0];
      fields.push({ ...fieldOf(show), id, label: `show ${piece}` });
    }
  }
  const editor = {
    ...(canHide(c) ? { hideable: true } : {}),
    ...(c.observer ? { reports: true } : {}),
    ...(canDisable(c) ? { switchable: true } : {}),
    ...(solid ? { viewOnly: ["showVertices", "showFaces"] } : c.viewOnly ? { viewOnly: c.viewOnly } : {}),
    // the make button of a use is always there; the hull button is on the faces of a solid
    ...(c.button ? { button: { id: c.button.id, label: c.button.label, when: () => true } } : {}),
  };
  return {
    id: variantOf(c.id, context),
    word: c.word,
    category: c.id === "set" || c.id === "measure" ? "variables" : c.category,
    fields,
    ...(slotsOf(c, context).length ? { slots: slotsOf(c, context) } : {}),
    ...(Object.keys(editor).length ? { editor } : {}),
    assistant: { hint: c.hint, ...(c.short ? { short: c.short } : {}), ...(c.plain ? { plain: true } : {}) },
  };
}

/**
 * The blocks a starter made, as what a slot starts with: the pieces that are
 * slots now are unwrapped into the slots of their parent.
 *
 * @param blocks The blocks the table's starter made.
 */
function starterOf(blocks: readonly TableBlock[]): StarterBlock[] {
  return blocks.map((b) => ({ kind: b.kind, args: b.args, ...(b.inner?.length ? { slots: slotsFilled(b) } : {}) }));
}

/**
 * What is in each slot of a block, from the list of blocks that it holds in
 * the table's form.
 *
 * @param b The block, with its inner list.
 */
function slotsFilled(b: TableBlock): Record<string, StarterBlock[]> {
  const inner = b.inner ?? [];
  const within = (kind: string) => starterOf(inner.find((x) => x.kind === kind)?.inner ?? []);
  switch (b.kind) {
    case "solid":
      return { vertices: within("vertices"), faces: within("faces") };
    case "loft":
      return { bottom: within("bottom"), top: within("top") };
    case "inlay":
      return { base: within("base"), clear: within("clear"), fill: within("fill") };
    case "sweep":
      return { shape: starterOf(inner.filter((x) => x.kind !== "vertex")), path: starterOf(inner.filter((x) => x.kind === "vertex")) };
    case "polygon":
      return { points: starterOf(inner) };
    case "if":
      return { then: starterOf(inner.filter((x) => x.kind !== "else")), else: within("else") };
    default:
      return { [b.kind === "repeat" ? "do" : "inside"]: starterOf(inner) };
  }
}

/**
 * CADFly's block definitions.
 */
export function cadDefinitions(): BlockDefinitions {
  const real = COMMANDS.filter((c) => !FOLDED.includes(c.id));
  const blocks: BlockTypeDef[] = [];
  for (const c of real) {
    blocks.push(typeOf(c, FlowContext.Shapes));
    if (FLOW.includes(c.id)) for (const context of [FlowContext.Points, FlowContext.Vertices]) blocks.push(typeOf(c, context));
  }
  // what a block starts out holding comes from the table's own starter
  let n = 0;
  for (const c of real) {
    const made = c.starter?.(BLOCKS, () => `s${++n}`) ?? [];
    const filled = slotsFilled({ id: "", kind: c.id, args: {}, inner: made });
    const type = blocks.find((b) => b.id === c.id)!;
    type.slots = type.slots?.map((s) => (filled[s.id]?.length ? { ...s, fill: filled[s.id] } : s));
  }
  const palette: PaletteEntry[] = real.map((c) => ({
    id: c.id,
    label: c.word,
    variants: FLOW.includes(c.id) ? [FlowContext.Shapes, FlowContext.Points, FlowContext.Vertices].map((x) => variantOf(c.id, x)) : [c.id],
    // set and measure are colored apart from the control blocks, but are in the Code tab with them
    ...(c.id === "set" || c.id === "measure" ? { tab: "code" } : {}),
  }));
  return {
    categories: [
      { id: "shapes", label: "Shapes", token: "cat-shapes" },
      { id: "sketch", label: "Sketch", token: "cat-sketch" },
      { id: "code", label: "Code", token: "cat-code" },
      { id: "variables", label: "Variables", token: "cat-variable" },
      { id: "place", label: "Modify", token: "cat-place" },
      { id: "combine", label: "Combine", token: "cat-combine" },
    ],
    blocks,
    palette,
    assetKinds: [{ id: "stl", label: "STL file", extensions: [".stl"] }],
    rules: { entry: "build", named: true, accepts: real.filter((c) => !c.piece).map((c) => c.id), globals: ["set"] },
  };
}

/** CADFly's blocks, as the editor and the project know them. */
export const CAD_BLOCKS = new BlockSet(cadDefinitions());
