import type { Block as SlotBlock } from "blockspression/src/language/types";
import type { SlotPlace, TextBlock, TextBlockSet, TextLayout } from "../assistant/vocabulary";
import { BLOCKS } from "./blocks";
import { CAD_BLOCKS } from "./definitions";
import { FlowContext, baseKind, variantOf } from "./flow";

/**
 * How CADFly's block text and its programs in slots are turned into one
 * another. Block text writes a solid's vertices and faces, a loft's bottom and
 * top and the else of an if as blocks of their own, and writes a sweep's shape
 * and path in one list, while a program keeps each of them in a slot. A block
 * text `set`, `repeat` or `if` is the block type for the place it is in.
 */

/**
 * What stands between the id of the block that has a slot and the slot's name,
 * in the id of the block that stands for the slot in block text.
 */
const PART_SEPARATOR = "~";

/**
 * The slots that block text writes as blocks of their own, by the kind of block
 * that has them.
 */
const PIECES: Readonly<Record<string, readonly string[]>> = { solid: ["vertices", "faces"], loft: ["bottom", "top"], inlay: ["base", "clear", "fill"], if: ["else"] };

/**
 * The fields of a solid that say whether the points and the faces are shown,
 * by the slot they are for. Block text has them as the `show` of the block that
 * stands for the slot.
 */
const SHOW_FIELDS: Readonly<Record<string, string>> = { vertices: "showVertices", faces: "showFaces" };

/**
 * The id of the block that stands for a slot of a block in block text.
 *
 * @param blockId The id of the block that has the slot.
 * @param slotId The slot.
 */
export function partId(blockId: string, slotId: string): string {
  return `${blockId}${PART_SEPARATOR}${slotId}`;
}

/**
 * The block and slot that the id of a block standing for a slot names.
 *
 * @param id The id.
 */
export function splitPartId(id: string): { blockId: string; slotId: string } | undefined {
  const at = id.lastIndexOf(PART_SEPARATOR);
  return at > 0 && at < id.length - 1 ? { blockId: id.slice(0, at), slotId: id.slice(at + PART_SEPARATOR.length) } : undefined;
}

/**
 * Whether a block of block text makes a vertex, or is a `repeat`, `if` or `set`
 * that has one somewhere inside it.
 */
const hasVertex = (b: TextBlock): boolean => b.kind === "vertex" || (b.inner ?? []).some(hasVertex);

/**
 * The place that a `set`, `repeat` or `if` is in when it is inside a slot, which
 * decides its block type.
 *
 * @param parent The slot, or none for the top of a script.
 */
function contextOf(parent: SlotPlace | undefined): FlowContext {
  if (!parent) return FlowContext.Shapes;
  switch (baseKind(parent.kind)) {
    case "polygon":
      return FlowContext.Points;
    case "solid":
      return parent.slotId === "vertices" ? FlowContext.Vertices : FlowContext.Shapes;
    case "sweep":
      return parent.slotId === "path" ? FlowContext.Vertices : FlowContext.Shapes;
    case "set":
    case "repeat":
    case "if":
      return parent.kind.endsWith(FlowContext.Points) ? FlowContext.Points : parent.kind.endsWith(FlowContext.Vertices) ? FlowContext.Vertices : FlowContext.Shapes;
    default:
      return FlowContext.Shapes;
  }
}

/**
 * One block of block text, made into a block with slots.
 *
 * @param b The block.
 * @param context The place it is in, which decides the block type of a `set`, `repeat` or `if`.
 */
export function fromText(b: TextBlock, context: FlowContext): SlotBlock {
  const kind = variantOf(b.kind, context);
  const inner = b.inner ?? [];
  const args = { ...b.args };
  const within = (part: string, inside: FlowContext) => (inner.find((x) => x.kind === part)?.inner ?? []).map((x) => fromText(x, inside));
  const all = (inside: FlowContext) => inner.map((x) => fromText(x, inside));
  let found: Record<string, SlotBlock[]> | undefined;
  switch (b.kind) {
    case "solid":
      args.showVertices = inner.find((x) => x.kind === "vertices")?.args.show === true;
      args.showFaces = inner.find((x) => x.kind === "faces")?.args.show === true;
      found = { vertices: within("vertices", FlowContext.Vertices), faces: within("faces", FlowContext.Shapes) };
      break;
    case "loft":
      found = { bottom: within("bottom", FlowContext.Shapes), top: within("top", FlowContext.Shapes) };
      break;
    case "inlay":
      found = { base: within("base", FlowContext.Shapes), clear: within("clear", FlowContext.Shapes), fill: within("fill", FlowContext.Shapes) };
      break;
    case "sweep":
      found = { shape: inner.filter((x) => !hasVertex(x)).map((x) => fromText(x, FlowContext.Shapes)), path: inner.filter(hasVertex).map((x) => fromText(x, FlowContext.Vertices)) };
      break;
    case "polygon":
      found = { points: all(FlowContext.Points) };
      break;
    case "if":
      found = { then: inner.filter((x) => x.kind !== "else").map((x) => fromText(x, context)), else: within("else", context) };
      break;
    case "repeat":
      found = { do: all(context) };
      break;
    default:
      found = CAD_BLOCKS.isHolder(kind) || inner.length ? { inside: all(FlowContext.Shapes) } : undefined;
  }
  const out: SlotBlock = { id: b.id, kind, args };
  if (found) out.slots = found;
  for (const flag of ["hidden", "disabled", "collapsed"] as const) if (b[flag] !== undefined) out[flag] = b[flag];
  return out;
}

/**
 * One block with slots, made into a block of block text.
 *
 * @param b The block.
 */
export function toText(b: SlotBlock): TextBlock {
  const slots = b.slots ?? {};
  const list = (id: string) => (slots[id] ?? []).map(toText);
  const part = (kind: string, show?: boolean): TextBlock => ({ id: partId(b.id, kind), kind, args: show === undefined ? {} : { show }, inner: list(kind) });
  const kind = baseKind(b.kind);
  let args = b.args;
  let inner: TextBlock[] | undefined;
  switch (kind) {
    case "solid": {
      const { showVertices, showFaces, ...rest } = b.args;
      args = rest;
      inner = [part("vertices", showVertices === true), part("faces", showFaces === true)];
      break;
    }
    case "loft":
      inner = [part("bottom"), part("top")];
      break;
    case "inlay":
      inner = [part("base"), part("clear"), part("fill")];
      break;
    case "sweep":
      inner = [...list("shape"), ...list("path")];
      break;
    case "polygon":
      inner = list("points");
      break;
    case "if":
      inner = [...list("then"), ...(slots.else?.length ? [part("else")] : [])];
      break;
    case "repeat":
      inner = list("do");
      break;
    default:
      if (b.slots) inner = list("inside");
  }
  const out: TextBlock = { id: b.id, kind, args: { ...args } };
  if (inner) out.inner = inner;
  for (const flag of ["hidden", "disabled", "collapsed"] as const) if (b[flag] !== undefined) out[flag] = b[flag];
  return out;
}

/** How CADFly's block text and its programs in slots go together. */
const LAYOUT: TextLayout = {
  textKind: baseKind,
  toText,
  fromText: (node, parent) => fromText(node, contextOf(parent)),
  pieces: (kind) => PIECES[baseKind(kind)] ?? [],
  showField: (kind, slotId) => (baseKind(kind) === "solid" ? SHOW_FIELDS[slotId] : undefined),
  innerSlot(parent, child) {
    switch (baseKind(parent.kind)) {
      case "solid":
      case "loft":
      case "inlay":
        return undefined;
      case "sweep":
        return hasVertex(child) ? "path" : "shape";
      case "polygon":
        return "points";
      case "if":
        return "then";
      case "repeat":
        return "do";
      default:
        return parent.slots && "inside" in parent.slots ? "inside" : undefined;
    }
  },
  partId,
  splitPartId,
};

/** CADFly's blocks as the assistant reads and writes them: block text, and programs in slots. */
export const CAD_TEXT: TextBlockSet = { kinds: BLOCKS, blocks: CAD_BLOCKS, layout: LAYOUT };
