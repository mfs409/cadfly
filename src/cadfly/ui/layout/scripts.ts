import { BUILD, type Script } from "../../language/types";
import { type LayoutOptions, type Metrics, type Rect, ScriptHeaderKind, type ScriptLayout, ScriptRole } from "./types";
import { allowsScripts } from "../../language/modes";

/**
 * The line above a script: where its +/- button, name, chips, count and remove
 * button go. A header's text is one of "global", the script's name, or the name
 * with its inputs, followed by how many blocks the script has.
 */

/** How much room there is between a script's header and its first block */
export const HEADER_GAP = 0.03;

/**
 * The words a script header says: the script's name and inputs (nothing when
 * the program has only one script, which needs no name), then how many blocks
 * it has (said for a script of several blocks, and for any folded script,
 * whose blocks are all out of sight).
 *
 * @param script The script.
 * @param several Does the program have more than one script?
 * @param folded Is the script folded?
 */
function headerLabel(script: Script, several: boolean, folded: boolean): { label: string; count: string } {
  const named = several ? (script.name === undefined ? "global" : script.name === BUILD || !script.inputs ? script.name : `${script.name}(${script.inputs})`) : "";
  const n = script.blocks.length;
  const count = n > 1 || (folded && n > 0) ? `${n} ${n === 1 ? "block" : "blocks"}` : "";
  return { label: [named, count].filter(Boolean).join(" · "), count };
}

/**
 * Does a script get a header at all? A script of several blocks does, and so
 * does every script when the program has more than one, to say which is which.
 *
 * @param script The script.
 * @param several Does the program have more than one script?
 */
export function hasHeader(script: Script, several: boolean): boolean {
  return script.blocks.length > 1 || several;
}

/**
 * Lay out the header of a script (without the strip a folded script leaves,
 * which depends on where its blocks end). A named script other than `build`
 * has its name and inputs as chips, and a button to remove it, where the mode
 * has scripts; any other header is text only.
 *
 * @param script The script.
 * @param several Does the program have more than one script?
 * @param folded Is the script folded, so that none of its blocks show?
 * @param x Where the script's left edge is.
 * @param y Where its first block's top is: the header goes above it.
 * @param reach How far right and how far down the script goes (including the
 *              strip of a folded script), so that the frame can go around it.
 * @param opts The layout options: how text is measured and which mode is in use.
 * @param m The sizes to lay out with.
 * @returns The header and the frame round it.
 */
export function layoutScriptHeader(script: Script, several: boolean, folded: boolean, x: number, y: number, reach: { right: number; bottom: number }, opts: LayoutOptions, m: Metrics): ScriptLayout {
  const { label, count } = headerLabel(script, several, folded);
  // every header has the button, so that the names line up; it works when there is something to fold
  const button = true;
  // a named script (not build) has its name and inputs as chips, and a button to remove it, where scripts are a thing the mode has
  const editable = several && allowsScripts(opts.mode) && script.name !== undefined && script.name !== BUILD;
  const top = y - m.scriptHeaderH - HEADER_GAP;
  const chipH = m.scriptHeaderH - 0.04;
  const chipY = top + 0.02;
  const left = button ? m.foldW + m.gap : 0;
  const role = script.name === undefined ? ScriptRole.Global : script.name === BUILD ? ScriptRole.Build : ScriptRole.Named;
  /** The frame around the header and everything the header's script shows. */
  const frameAround = (header: Rect): Rect => ({ x: x - m.framePad, y: header.y - m.framePad, w: Math.max(reach.right, header.x + header.w) - x + 2 * m.framePad, h: reach.bottom - header.y + 2 * m.framePad });
  /** The band along the top of a frame, as wide as the frame and as tall as the header with a little under it. */
  const bandOf = (frame: Rect, header: Rect): Rect => ({ x: frame.x, y: frame.y, w: frame.w, h: header.y + header.h + HEADER_GAP - frame.y });
  const common = {
    scriptId: script.id,
    role,
    ...(script.blocks.length ? { firstId: script.blocks[0].id } : {}),
  };
  const buttonRect: { button?: Rect } = button ? { button: { x: x, y: chipY, w: m.foldW, h: chipH } } : {};
  const tail = { collapsed: folded, count: script.blocks.length, canFold: script.blocks.length > 0 };
  if (editable) {
    let cx = x + left;
    /** A chip as wide as its text, with room at either side, at the current x. */
    const chip = (s: string) => ({ rect: { x: cx, y: chipY, w: Math.max(m.minChipW, opts.measure(s) + 2 * m.chipPad), h: chipH }, text: s });
    const nameChip = chip(script.name!);
    cx += nameChip.rect.w + m.gap;
    const inputsChip = chip(script.inputs ? `(${script.inputs})` : "( )");
    cx += inputsChip.rect.w + m.gap;
    let text: ScriptLayout["text"];
    if (count) {
      text = { rect: { x: cx, y: top, w: opts.measure(count) + m.gap, h: m.scriptHeaderH }, text: count };
      cx += text.rect.w;
    } else text = { rect: { x: cx, y: top, w: 0, h: m.scriptHeaderH }, text: "" };
    const remove = { x: cx, y: chipY, w: m.foldW, h: chipH };
    cx += m.foldW;
    const header = { x, y: top, w: cx - x + m.padX, h: m.scriptHeaderH };
    const frame = frameAround(header);
    return { kind: ScriptHeaderKind.Editable, ...common, frame, band: bandOf(frame, header), header, ...buttonRect, text, nameChip, inputsChip, remove, ...tail };
  }
  const header = { x, y: top, w: left + opts.measure(label) + 2 * m.padX, h: m.scriptHeaderH };
  const textLeft = button ? m.foldW + 0.08 : 0;
  const text = { rect: { x: x + textLeft, y: top, w: header.w - textLeft, h: m.scriptHeaderH }, text: label };
  const frame = frameAround(header);
  return { kind: ScriptHeaderKind.Plain, ...common, frame, band: bandOf(frame, header), header, ...buttonRect, text, ...tail };
}
