import type { Measure, Rect } from "../layout";
import { wrapText } from "../wrap";
import { TEXT_SIZE, zIndex } from "./geometry";
import type { WorldContext } from "./world";
import type { Theme } from "../theme";

/**
 * A small panel of information that opens beside a button and goes away at the
 * next press on the canvas or key, from the state of what it says to the
 * drawing of it over the blocks. Only one is open at a time.
 */

/* What the panel says and where it belongs */

/** What to say, and where it belongs */
export interface InfoRequest {
  /** The bold line at the top */
  title: string;
  /**
   * What it says under the title, one entry per line (each is wrapped to fit)
   */
  lines: string[];
  /**
   * Where the button it belongs to is, in the workspace (meters), asked at
   * every drawing
   */
  where(): Rect | undefined;
}

/** What a panel of information needs from the page */
export interface InfoHost {
  /** Something about the panel changed: draw it again. */
  changed(): void;
}

/**
 * The open panel.
 */
export class InfoPanel {
  /** What the open panel says, or undefined when none is open. */
  private request: InfoRequest | undefined;
  /** Closes the panel when a key goes down anywhere, while one is open */
  private readonly onKey = () => this.close();

  /**
   * Make an information panel.
   *
   * @param host The page it is in.
   */
  constructor(private readonly host: InfoHost) {}

  /** Is a panel open? */
  isOpen(): boolean {
    return this.request !== undefined;
  }

  /**
   * Has the panel lost the button it belongs to (the block was removed, say,
   * after Undo)? A panel that is not open has lost nothing.
   */
  hasLostAnchor(): boolean {
    return this.request !== undefined && this.request.where() === undefined;
  }

  /** What to draw, or undefined when no panel is open. */
  view(): InfoRequest | undefined {
    return this.request;
  }

  /**
   * Open a panel. Another that is open is closed.
   *
   * @param request What to say, and where it belongs.
   */
  open(request: InfoRequest) {
    this.close();
    this.request = request;
    // not in the capture phase: a key meant for a field that is open goes there first
    document.addEventListener("keydown", this.onKey);
    this.host.changed();
  }

  /** Close the panel. Does nothing if none is open. */
  close() {
    if (!this.request) return;
    this.request = undefined;
    document.removeEventListener("keydown", this.onKey);
    this.host.changed();
  }
}

/* Drawing the panel */

/** The widest the text of the panel is, in meters */
const TEXT_W = 4.2;
/** Room round the text, in meters */
const PAD = 0.14;
/** How tall a line is, in meters */
const LINE_H = 0.3;
/** The open panel, laid out */
export interface OpenInfo {
  /** The box, in the workspace (meters) */
  box: Rect;
  /** The title, and the lines of text, each with its place */
  rows: { text: string; x: number; y: number; w: number; title: boolean }[];
}

/** What the editor gives to the information panel: the workspace, and its own */
export interface InfoPanelContext extends WorldContext {
  /** The panel of information that is open, if there is one */
  info: InfoPanel;
  /** How wide text is on screen, in meters. */
  measure: Measure;
  /** The colors everything is drawn with */
  theme: Theme;
}

/**
 * Lay out the panel that is open, or undefined if none is or its button has
 * gone.
 *
 * @param ctx The editor.
 */
function openInfo(ctx: InfoPanelContext): OpenInfo | undefined {
  const view = ctx.info.view();
  const anchor = view?.where();
  if (!view || !anchor) return undefined;
  const texts = [view.title, ...view.lines.flatMap((l) => wrapText(l, TEXT_W, ctx.measure))];
  const widest = Math.max(...texts.map((t) => ctx.measure(t)));
  const w = Math.min(widest, TEXT_W) + 2 * PAD;
  const h = texts.length * LINE_H + 2 * PAD;
  const scrollY = ctx.st.scrollY;
  const frame = ctx.frame();
  // under the button, moved left to stay in the workspace, and above the button if there is no room below
  const x = Math.max(0.1, Math.min(anchor.x, frame.right - 0.1 - w));
  const below = anchor.y + anchor.h + 0.06;
  const y = below + h <= scrollY + frame.bottom || anchor.y - 0.06 - h < scrollY + frame.top ? below : anchor.y - 0.06 - h;
  const rows = texts.map((text, i) => ({ text, x: x + PAD, y: y + PAD + i * LINE_H, w: ctx.measure(text), title: i === 0 }));
  return { box: { x, y, w, h }, rows };
}

/**
 * Draw the panel that is open, if there is one.
 *
 * @param ctx The editor.
 */
export function drawInfo(ctx: InfoPanelContext) {
  const open = openInfo(ctx);
  if (!open) return;
  const { world } = ctx.pools;
  const colors = ctx.theme.info;
  world.draw({ ...open.box, fill: colors.fill, line: colors.edge, lineWidth: 0.05, radius: 0.1, boxZ: zIndex(3) });
  for (const r of open.rows) world.draw({ x: r.x, y: r.y, w: r.w, h: LINE_H, text: r.text, textColor: r.title ? colors.title : colors.words, textSize: TEXT_SIZE, textZ: zIndex(4) });
}
