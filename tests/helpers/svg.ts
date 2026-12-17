/**
 * Draws a block program as a picture in SVG, to show the blocks without the
 * interface around them, from the same layout the blocks have on screen so
 * that they look the same. Everything is in meters of layout until the end,
 * when `scale` turns it into pixels. Text is measured with the Arimo font, so
 * that the widths do not depend on a browser.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import opentype from "opentype.js";
import { readProject } from "../../src/cadfly/cad/oldFiles";
import type { Program } from "blockspression/src/language/types";
import { type BlockLayout, type Measure, PartKind, type Rect, ScriptHeaderKind, ScriptRole, blockOutline, layoutProgram } from "blockspression/src/ui/layout";
import type { ModeSpec } from "blockspression/src/language/modes";
import type { Theme } from "blockspression/src/ui/theme";
import { theme } from "./theme";
import { CAD_BLOCKS } from "../../src/cadfly/cad/definitions";

/**
 * What `programToSvg` needs besides the program. The picture is the blocks as
 * they are drawn on screen (the same layout, colors and shapes). It needs no
 * screen: the layout does the work, and the one thing it cannot know, how wide
 * text is, is given as `measure`, made from the block font.
 */
export interface SvgOptions {
  /** The colors to draw with, which are the ones the blocks have on screen */
  theme: Theme;
  /** How wide text is, in meters, at the block text size */
  measure: Measure;
  /**
   * How wide the blocks may be before a header wraps onto another row, in
   * meters. Default: the width of the workspace.
   */
  width?: number;
  /**
   * The mode in use, which decides whether the eye and power switch show.
   * Default: no mode, so they show.
   */
  mode?: ModeSpec;
  /**
   * Pixels in the picture for each meter of layout. Default 80, which is about
   * the size of the blocks on a laptop screen.
   */
  scale?: number;
  /**
   * The panel the blocks sit on (the caption and script labels are light, so
   * they need a dark one), or false for none. Default: the theme's workspace
   * panel.
   */
  background?: string | false;
  /** An accessible name for the picture */
  title?: string;
}

/**
 * The workspace is this wide (the screen less the palette and the 3D view), in
 * meters
 */
const WORK_WIDTH = 6.4;

/** The margin around the blocks in the picture, in meters */
const PAD = 0.3;

/**
 * How many meters wide one em of block text is (text size 20; measured on
 * screen, where text scales with the window, so this is good to a few percent):
 * a text's width is its width in ems, in the block font, times this. It is also
 * the picture's font size.
 */
export const TEXT = 0.265;

/** The fonts the picture asks for, the block font first */
const FONT = "Arimo, 'Liberation Sans', Arial, Helvetica, sans-serif";

/** A number written for SVG: rounded to a thousandth of a meter */
function n(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/**
 * Text made safe to put in SVG markup or in one of its attributes: the
 * characters that mean something are written as entities, and the control
 * characters that XML 1.0 does not allow at all are dropped (tab, newline and
 * carriage return are allowed).
 *
 * @param s The text.
 */
function esc(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * A color as it is written for the screen (#rrggbb, or #rrggbbaa) as an SVG
 * paint attribute, with its opacity if it has one
 *
 * @param kind Which attribute to make: `fill` or `stroke`.
 * @param color The color, as `#rrggbb` or `#rrggbbaa`.
 */
function paint(kind: "fill" | "stroke", color: string): string {
  if (color.length === 9) return `${kind}="${color.slice(0, 7)}" ${kind}-opacity="${n(parseInt(color.slice(7), 16) / 255)}"`;
  return `${kind}="${color}"`;
}

/** How a rectangle is drawn. A color is `#rrggbb` or `#rrggbbaa`. */
interface Box {
  /** The inside color (default: none) */
  fill?: string;
  /** The color of the line around it (default: none) */
  line?: string;
  /** How thick the line is, in meters (default 0.02) */
  lineWidth?: number;
  /** How round the corners are, in meters (default 0.1, less if short) */
  radius?: number;
}

/** A rectangle, as SVG markup, drawn as the box says */
function rect(r: Rect, b: Box): string {
  return `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="${n(b.radius ?? Math.min(0.1, r.h / 2))}" ${b.fill ? paint("fill", b.fill) : 'fill="none"'} ${b.line ? paint("stroke", b.line) : 'stroke="none"'} stroke-width="${n(b.lineWidth ?? 0.02)}"/>`;
}

/**
 * Text centered in a rectangle, as SVG markup (nothing for empty text)
 *
 * @param r The rectangle to center it in.
 * @param s The text.
 * @param color The color of the text, as `#rrggbb` or `#rrggbbaa`.
 * @param size The text size (20 for most text).
 */
function text(r: Rect, s: string, color: string, size = 20): string {
  return s ? `<text x="${n(r.x + r.w / 2)}" y="${n(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central" font-size="${n((TEXT * size) / 20)}" ${paint("fill", color)}>${esc(s)}</text>` : "";
}

/**
 * The shapes and text of one block, added to `out` as SVG markup: its frame,
 * the gap for an empty C-shaped block, and each part of its header.
 *
 * @param b The block's layout.
 * @param out The markup so far; the block's is added at the end.
 * @param theme The colors to draw with.
 */
function drawBlock(b: BlockLayout, out: string[], theme: Theme) {
  const c = theme.blocks;
  const faded = b.block.hidden === true || b.block.disabled === true;
  const kind = theme.kinds[b.token];
  const frame: Box = { fill: faded ? `${kind}66` : kind, line: faded ? c.frameFadedLine : c.frameLine, lineWidth: 0.03 };
  const outline = blockOutline(b);
  if (outline) {
    out.push(`<polygon points="${outline.map((p) => `${n(p.x)},${n(p.y)}`).join(" ")}" ${paint("fill", frame.fill!)} ${paint("stroke", frame.line!)} stroke-width="${frame.lineWidth}" stroke-linejoin="round"/>`);
  } else {
    // a header that wraps onto several rows is one box, not a box for each row
    const first = b.rows[0];
    const last = b.rows[b.rows.length - 1];
    out.push(rect({ x: first.x, y: first.y, w: first.w, h: last.y + last.h - first.y }, frame));
  }
  for (const slot of b.slots) if (slot.empty) out.push(rect(slot.empty, { fill: c.hollowFill, line: c.hollowLine }));
  for (const p of [...b.parts, ...b.slots.flatMap((slot) => slot.parts)]) {
    const r = p.rect;
    switch (p.kind) {
      case "word":
      case "label":
        out.push(text(r, p.text, faded ? c.wordsFaded : p.kind === PartKind.Word ? c.words : c.wordsSoft));
        break;
      // a block's own button (hull): a chip that stands out from the fields
      case "button":
        out.push(rect(r, { fill: c.hullFill, line: c.hullLine, lineWidth: 0.015, radius: r.h / 2 }), text(r, p.text, c.dark, 17));
        break;
      case "number": // the number of a vertex or face: a badge
        out.push(rect(r, { fill: c.badgeFill, line: c.dark, lineWidth: 0.02, radius: r.h / 2 }), text(r, p.text, c.dark, 17));
        break;
      case "info": // the "?" of a block that reports on what is inside it
        out.push(rect(r, { fill: c.infoFill, line: c.infoLine, lineWidth: 0.015, radius: r.h / 2 }), text(r, "?", c.words, 18));
        break;
      case "power": {
        // a ring with a bar through its top: lit when the block works, dark
        // when it is off
        const on = b.block.disabled !== true;
        const d = r.h * 0.52;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2 + 0.012;
        out.push(
          rect(r, { fill: on ? c.switchOn : c.switchOff, line: on ? c.switchOnLine : c.switchOffLine, lineWidth: 0.015, radius: r.h / 2 }),
          `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(d / 2)}" fill="none" ${paint("stroke", on ? c.dark : c.switchOffInk)} stroke-width="0.025"/>`,
          `<rect x="${n(cx - 0.012)}" y="${n(cy - d / 2 - 0.045)}" width="0.024" height="${n(d * 0.62)}" ${paint("fill", on ? c.dark : c.switchOffInk)}/>`,
        );
        break;
      }
      case "eye":
        // open (a pill with a pupil) when the block shows, shut (a dark pill
        // with a lid line) when it is hidden
        if (faded) {
          out.push(
            rect(r, { fill: c.switchOff, line: c.switchOffLine, lineWidth: 0.015, radius: r.h / 2 }),
            `<rect x="${n(r.x + r.w * 0.18)}" y="${n(r.y + r.h / 2 - 0.012)}" width="${n(r.w * 0.64)}" height="0.024" ${paint("fill", c.switchOffInk)}/>`,
          );
        } else {
          out.push(
            rect(r, { fill: c.switchOn, line: c.switchOnLine, lineWidth: 0.015, radius: r.h / 2 }),
            `<circle cx="${n(r.x + r.w / 2)}" cy="${n(r.y + r.h / 2)}" r="${n((r.h * 0.46) / 2)}" ${paint("fill", c.dark)}/>`,
          );
        }
        break;
      case "caption": // a label for people, on its own line above the block
        out.push(text(r, p.text, c.caption, 16));
        break;
      case "fold": // the - / + button
        out.push(rect(r, { fill: c.quietFill, line: c.quietLine, lineWidth: 0.015 }), text(r, p.text, c.words));
        break;
      default: // a field or a flag: a white chip
        out.push(rect(r, { fill: c.chip, line: c.chipLine }), text(r, p.text, c.dark));
    }
  }
}

/**
 * The program as an SVG document (a string): the blocks laid out as they are on
 * screen, drawn on a panel, in a picture as big as what is drawn with a margin
 * around it. A program with no blocks is a picture that says "(no blocks)".
 *
 * @param program The scripts to draw.
 * @param o How to draw them.
 */
export function programToSvg(program: Program, o: SvgOptions): string {
  const scale = o.scale ?? 80;
  const c = o.theme.blocks;
  const layout = layoutProgram(CAD_BLOCKS, program, { x: 0, y: 0, width: o.width ?? WORK_WIDTH, measure: o.measure, mode: o.mode });
  const body: string[] = [];
  const bands = { [ScriptRole.Build]: c.scriptBuild, [ScriptRole.Launch]: c.scriptBuild, [ScriptRole.Named]: c.scriptNamed, [ScriptRole.Global]: c.scriptGlobal };
  for (const s of layout.scripts) {
    // the frame behind the script: a panel, a band under the header and an edge down the left
    body.push(rect(s.frame, { fill: c.scriptPanelFill, line: c.scriptPanelLine, lineWidth: 0.02, radius: 0.14 }), rect(s.band, { fill: bands[s.role], radius: 0.14 }));
    body.push(rect({ x: s.frame.x, y: s.band.y + s.band.h - 0.14, w: 0.06, h: s.frame.h - s.band.h + 0.14 - 0.14 }, { fill: bands[s.role], radius: 0 }));
  }
  for (const s of layout.scripts) {
    if (s.button) body.push(rect(s.button, { fill: s.canFold ? c.quietFill : c.quietDimFill, line: s.canFold ? c.quietLine : c.quietDimLine, lineWidth: 0.015 }), text(s.button, s.collapsed ? "+" : "−", s.canFold ? c.words : c.wordsFaded));
    // a named script's name and inputs are chips (what is tapped to edit them), with a button to remove it
    if (s.kind === ScriptHeaderKind.Editable) {
      for (const chip of [s.nameChip, s.inputsChip]) body.push(rect(chip.rect, { fill: c.chip, line: c.chipLine }), text(chip.rect, chip.text, c.dark, 17));
      body.push(rect(s.remove, { fill: c.quietFill, line: c.quietLine, lineWidth: 0.015 }), text(s.remove, "×", c.words));
    }
    body.push(text(s.text.rect, s.text.text, c.scriptWords, 15));
    if (s.strip) body.push(rect(s.strip, { fill: c.hollowFill, line: c.hollowLine }), text(s.strip, "...", c.stripWords));
  }
  for (const b of layout.blocks) drawBlock(b, body, o.theme);

  // the picture is as big as what is drawn, with a margin
  const rects = [...layout.blocks.map((b) => b.bounds), ...layout.scripts.flatMap((s) => [s.frame, s.header, ...(s.strip ? [s.strip] : [])])];
  let x0 = 0;
  let y0 = 0;
  let x1 = 0;
  let y1 = 0;
  if (rects.length) {
    x0 = Math.min(...rects.map((r) => r.x));
    y0 = Math.min(...rects.map((r) => r.y));
    x1 = Math.max(...rects.map((r) => r.x + r.w));
    y1 = Math.max(layout.bottom, ...rects.map((r) => r.y + r.h));
  } else {
    x1 = 2.4;
    y1 = 0.6;
    body.push(`<text x="1.2" y="0.3" text-anchor="middle" dominant-baseline="central" font-size="${TEXT}" fill="${c.count}">(no blocks)</text>`);
  }
  const vx = x0 - PAD;
  const vy = y0 - PAD;
  const vw = x1 - x0 + 2 * PAD;
  const vh = y1 - y0 + 2 * PAD;
  const title = o.title ?? "A program made of blocks";
  const panel = o.background === false ? "" : `<rect x="${n(vx)}" y="${n(vy)}" width="${n(vw)}" height="${n(vh)}" rx="0.15" fill="${esc(o.background ?? o.theme.workspace)}"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(vx)} ${n(vy)} ${n(vw)} ${n(vh)}" width="${Math.round(vw * scale)}" height="${Math.round(vh * scale)}" role="img" font-family="${FONT}">`,
    `<title>${esc(title)}</title>`,
    panel,
    ...body,
    `</svg>`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The font the text is measured with. */
const FONT_FILE = path.join(__dirname, "..", "..", "src", "cadfly", "assets", "Arimo-Regular.ttf");

/**
 * A function that says how wide text is on screen, in meters, from the widths
 * of its letters in Arimo
 */
export function arimoMeasure(): SvgOptions["measure"] {
  const bytes = fs.readFileSync(FONT_FILE);
  const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const memo = new Map<string, number>();
  return (text) => {
    let w = memo.get(text);
    if (w === undefined) {
      w = [...text].reduce((sum, ch) => sum + (font.charToGlyph(ch).advanceWidth ?? 0), 0) / font.unitsPerEm * TEXT;
      memo.set(text, w);
    }
    return w;
  };
}

/** The picture of a program */
export function renderProgram(program: Program, options: Omit<SvgOptions, "measure" | "theme"> = {}): string {
  return programToSvg(program, { theme, measure: arimoMeasure(), ...options });
}

/** The picture of what a project file holds (its text) */
export function renderProject(fileText: string, options: Omit<SvgOptions, "measure" | "theme"> = {}): string {
  return renderProgram(readProject(fileText).program, options);
}
