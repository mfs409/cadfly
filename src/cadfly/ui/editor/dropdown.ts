import type { Measure, Rect } from "../layout";
import { HIDDEN_STYLE, type PopupHost, placeOver } from "./anchor";
import { type WorldContext, toWorld, worldPool, worldRoom } from "./world";
import { TEXT_SIZE, zIndex } from "./geometry";
import type { Theme } from "../theme";

/**
 * A drop-down list drawn on the canvas, for choosing one of a few options,
 * from the plain rules to the drawing. The rules say where the list goes, how
 * many rows show, and which row a key or a pointer means. The list is the
 * state of choosing: the canvas has no keyboard focus, so the keys go to an
 * invisible element, and the list is drawn from what it knows. The drawing
 * puts the rows over the blocks. Only one list is open at a time.
 */

/* Where the list goes and what the keys do, as plain functions of numbers and text */

/** Where a list goes, and how much of it shows */
export interface ListPlan {
  /** The box all the visible rows are in */
  rect: Rect;
  /** How many rows show: all of them, or as many as fit */
  rows: number;
  /** Does the list open above the field, because there is more room there? */
  above: boolean;
}

/**
 * Work out where a list goes: under the field it belongs to, or above it if
 * there is not room below and more room above. A list too long for the room it
 * has shows as many rows as fit (never fewer than `minRows`, unless there are
 * fewer rows than that) and scrolls.
 *
 * @param anchor The field the list belongs to.
 * @param count How many options there are.
 * @param rowH How tall a row is.
 * @param width How wide the list is.
 * @param view The room there is: the top and bottom of what can be seen.
 * @param maxRows The most rows to show at once.
 * @param minRows The fewest rows to squeeze it to, before it is moved to the
 *                side with more room.
 * @param gap The space between the field and the list.
 */
export function planList(anchor: Rect, count: number, rowH: number, width: number, view: { top: number; bottom: number }, maxRows: number, minRows = 3, gap = 0.04): ListPlan {
  const wanted = Math.min(count, maxRows);
  const fits = (room: number) => Math.max(0, Math.floor(room / rowH));
  const below = fits(view.bottom - (anchor.y + anchor.h + gap));
  const roomAbove = fits(anchor.y - gap - view.top);
  // below is where a list belongs, unless it would be squeezed and the other side has more room
  const above = below < Math.min(wanted, minRows) && roomAbove > below;
  const rows = Math.max(1, Math.min(wanted, above ? roomAbove : below));
  const h = rows * rowH;
  return { rect: { x: anchor.x, y: above ? anchor.y - gap - h : anchor.y + anchor.h + gap, w: width, h }, rows, above };
}

/**
 * Which row a point is on.
 *
 * @param plan Where the list is.
 * @param rowH How tall a row is.
 * @param top How far the list is scrolled, in rows: 2.5 means the third row is
 *            half way up past the top.
 * @param x The point's x.
 * @param y The point's y.
 * @returns The option's number, or undefined if the point is not on the list.
 */
export function rowAt(plan: ListPlan, rowH: number, top: number, x: number, y: number): number | undefined {
  const r = plan.rect;
  if (x < r.x || x > r.x + r.w || y < r.y || y >= r.y + r.h) return undefined;
  return Math.floor(top + (y - r.y) / rowH);
}

/**
 * Which option a key moves to.
 *
 * @param key The key (a `KeyboardEvent`'s `key`).
 * @param at The option that is highlighted.
 * @param count How many options there are.
 * @param page How many rows are shown, for the page keys.
 * @returns The option to highlight, or undefined if the key does not move.
 */
export function moveHighlight(key: string, at: number, count: number, page: number): number | undefined {
  if (count === 0) return undefined;
  const clamp = (n: number) => Math.min(Math.max(n, 0), count - 1);
  switch (key) {
    case "ArrowDown":
      return clamp(at + 1);
    case "ArrowUp":
      return clamp(at - 1);
    case "PageDown":
      return clamp(at + Math.max(page - 1, 1));
    case "PageUp":
      return clamp(at - Math.max(page - 1, 1));
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

/**
 * How far the list has to be scrolled for an option to show whole, changing it
 * as little as possible.
 *
 * @param top How far the list is scrolled now, in rows (not always a whole
 *            number).
 * @param at The option to show.
 * @param rows How many rows show.
 * @param count How many options there are.
 */
export function keepInView(top: number, at: number, rows: number, count: number): number {
  const wanted = at < top ? at : at + 1 > top + rows ? at + 1 - rows : top;
  return Math.min(Math.max(wanted, 0), Math.max(count - rows, 0));
}

/**
 * The option that typing some letters means: the first whose label starts with
 * them, ignoring case. One letter typed again and again goes through the
 * options that start with it, as in a menu.
 *
 * @param labels What the options say.
 * @param typed The letters typed so far, in a short time.
 * @param from The option that is highlighted.
 * @returns The option, or undefined if none starts with them.
 */
export function typeAheadIndex(labels: string[], typed: string, from: number): number | undefined {
  if (!typed) return undefined;
  const lower = typed.toLowerCase();
  // one letter typed again and again goes through the options that start with it, one after another
  const repeated = lower.length > 1 && [...lower].every((c) => c === lower[0]);
  const prefix = repeated ? lower[0] : lower;
  const start = repeated ? from + 1 : from;
  for (let n = 0; n < labels.length; n++) {
    const i = (((start + n) % labels.length) + labels.length) % labels.length;
    if (labels[i].toLowerCase().startsWith(prefix)) return i;
  }
  return undefined;
}

/* Choosing from the list */

/** One thing to choose */
export interface DropDownOption {
  /** What is kept when it is chosen */
  value: string;
  /** What it says */
  label: string;
}

/** What to choose, and what to do with the choice */
export interface DropDownRequest {
  /** The things that can be chosen, in the order that they are listed. */
  options: readonly DropDownOption[];
  /** The value that is chosen now: the list opens with it highlighted */
  current: string;
  /**
   * Where the field the list belongs to is, in the workspace (meters), asked at
   * every drawing
   */
  where(): Rect | undefined;
  /** An option was chosen: its value */
  onPick(value: string): void;
}

/** What the drawing needs to know about the list that is open */
export interface DropDownView {
  /** The things that can be chosen, in the order that they are listed. */
  options: readonly DropDownOption[];
  /** Where the field is, or undefined if it has gone */
  anchor: Rect | undefined;
  /** The number of the option that is chosen now */
  current: number;
  /** The number of the option that is highlighted */
  highlighted: number;
  /**
   * The number of the first option shown, with the part of a row that is
   * scrolled past (so 2.5 is half way down the third row)
   */
  top: number;
}

/**
 * Letters typed within this many seconds of each other are one word to look for
 */
const TYPE_AHEAD = 0.8;

/**
 * The open list and its invisible keyboard.
 */
export class DropDown {
  /** The element that has the focus, while a list is open */
  private focus: HTMLElement | undefined;
  /** What is being chosen from */
  private request: DropDownRequest | undefined;
  /** The number of the option that is highlighted. */
  private highlighted = 0;
  /** How far the list is scrolled, in rows (not always a whole number) */
  private top = 0;
  /** How many rows show, as the drawing last said */
  private rows = 1;
  /** The letters typed lately, and the seconds since the last */
  private typed = "";
  /** How many seconds have passed since a letter was last typed. */
  private sinceTyped = 0;

  /**
   * Make a drop-down.
   *
   * @param host The page it is in.
   */
  constructor(private readonly host: PopupHost) {}

  /** Is a list open? */
  isOpen(): boolean {
    return this.request !== undefined;
  }

  /**
   * Has the list lost the field it belongs to (the block was removed, say,
   * after Undo)? A list that is not open has lost nothing.
   */
  hasLostAnchor(): boolean {
    return this.request !== undefined && this.request.where() === undefined;
  }

  /** What the drawing needs, or undefined when no list is open. */
  view(): DropDownView | undefined {
    const { request } = this;
    if (!request) return undefined;
    return { options: request.options, anchor: request.where(), current: Math.max(request.options.findIndex((o) => o.value === request.current), -1), highlighted: this.highlighted, top: this.top };
  }

  /**
   * Open a list. Another that is open is closed without choosing.
   *
   * @param request What to choose from, and what to do with the choice.
   */
  open(request: DropDownRequest) {
    this.close();
    const element = document.createElement("div");
    element.tabIndex = -1;
    element.setAttribute("role", "listbox");
    element.setAttribute("aria-label", "Choose an option");
    // invisible but really there, over the field, so that the focus and a screen reader's attention are beside it
    element.style.cssText = HIDDEN_STYLE;
    this.focus = element;
    this.request = request;
    const at = Math.max(request.options.findIndex((o) => o.value === request.current), 0);
    this.highlighted = at;
    this.top = 0;
    this.rows = 1;
    this.typed = "";
    this.sinceTyped = 0;
    this.place();
    document.body.appendChild(element);
    element.addEventListener("keydown", (e) => this.keyDown(e));
    // losing the focus (a tap elsewhere, another window) closes the list without choosing
    // a blur that comes late, from a list that was already replaced, is not the end of the new one
    element.addEventListener("blur", () => {
      if (this.focus === element) this.close();
    });
    element.focus();
    this.host.changed();
  }

  /** Put the invisible element where the field is. The drawing calls this. */
  place() {
    if (this.focus && this.request) placeOver(this.focus, this.host, this.request.where());
  }

  /** Close the list without choosing. Does nothing if none is open. */
  close() {
    const { focus, request } = this;
    if (!focus || !request) return;
    this.focus = undefined;
    this.request = undefined;
    // removing the focused element makes it lose the focus, which must not close the list again
    focus.remove();
    this.host.changed();
  }

  /**
   * Choose an option: its value is handed on, and the list closes. A number
   * that is not an option chooses nothing.
   *
   * @param index The option's number.
   */
  pick(index: number) {
    const request = this.request;
    const option = request?.options[index];
    if (!request || !option) return;
    this.close();
    request.onPick(option.value);
  }

  /**
   * The drawing says how many rows it shows, so that the keys and the wheel
   * know how far a page is and where the list ends.
   *
   * @param rows How many rows show.
   */
  setRows(rows: number) {
    this.rows = Math.max(rows, 1);
    this.top = keepInView(this.top, this.highlighted, this.rows, this.request?.options.length ?? 0);
  }

  /**
   * Highlight an option, as the pointer moving over it does.
   *
   * @param index The option's number.
   */
  highlight(index: number) {
    if (!this.request || index === this.highlighted || index < 0 || index >= this.request.options.length) return;
    this.highlighted = index;
    this.host.changed();
  }

  /**
   * Scroll the list by some rows, as the wheel turning or a drag does. The
   * list moves by exactly that distance, which need not be a whole number of
   * rows, and stops at its ends.
   *
   * @param rows How many rows (down is positive).
   */
  scroll(rows: number) {
    if (!this.request) return;
    const last = Math.max(this.request.options.length - this.rows, 0);
    const top = Math.min(Math.max(this.top + rows, 0), last);
    if (top === this.top) return;
    this.top = top;
    this.host.changed();
  }

  /**
   * Time has passed: letters typed a while ago are forgotten.
   *
   * @param seconds How long since the last time.
   */
  tick(seconds: number) {
    this.sinceTyped += seconds;
  }

  /**
   * A key went down: Enter chooses, Escape and Tab close, the movement keys
   * move, and a letter looks for an option. A space chooses too, unless it is
   * part of letters being typed to look for an option (a label may have
   * spaces in it).
   */
  private keyDown(e: KeyboardEvent) {
    const request = this.request;
    if (!request) return;
    const count = request.options.length;
    const moved = moveHighlight(e.key, this.highlighted, count, this.rows);
    const searching = this.typed !== "" && this.sinceTyped <= TYPE_AHEAD;
    if (e.key === "Enter" || (e.key === " " && !searching)) {
      this.pick(this.highlighted);
    } else if (e.key === "Escape" || e.key === "Tab") {
      this.close();
    } else if (moved !== undefined) {
      this.highlighted = moved;
      this.top = keepInView(this.top, moved, this.rows, count);
      this.host.changed();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.typed = this.sinceTyped > TYPE_AHEAD ? e.key : this.typed + e.key;
      this.sinceTyped = 0;
      const found = typeAheadIndex(request.options.map((o) => o.label), this.typed, this.highlighted);
      if (found !== undefined) {
        this.highlighted = found;
        this.top = keepInView(this.top, found, this.rows, count);
        this.host.changed();
      }
    }
    // keys typed here are not for the page; the page's own scrolling by the arrows and space must not happen either
    e.preventDefault();
    e.stopPropagation();
  }
}

/* Drawing the list */

/** The tallest the list is, in rows */
const MAX_ROWS = 8;
/** The room left at each side of a row's text, in meters */
const ROW_PAD = 0.12;
/**
 * The least height of a row, in meters (a finger needs more, which the editor's
 * own size for a thing to touch gives)
 */
const MIN_ROW_H = 0.42;

/**
 * What the editor gives to lay out and draw a list of rows: the workspace, the
 * width of text, the colors, and the size of a thing to touch.
 */
export interface ListContext extends WorldContext {
  /** How wide text is on screen, in meters. */
  measure: Measure;
  /** The colors everything is drawn with */
  theme: Theme;
  /**
   * The smallest size, in meters, that a thing to touch is given at the
   * screen's size now
   */
  minTarget(): number;
}

/** What the editor gives to the drop-down list: a list to draw, and its own */
export interface DropDownContext extends ListContext {
  /** The drop-down list that is open, if there is one */
  dropdown: DropDown;
}

/**
 * How tall a row is, in meters: a finger needs more than the least, which the
 * editor's own size for a thing to touch gives
 */
export const rowHeight = (ctx: ListContext) => Math.max(MIN_ROW_H, ctx.minTarget());

/** The open list, where it is, and the sizes it was worked out with */
export interface OpenList {
  /** What the open field offers and where it is. */
  view: DropDownView;
  /** Where the list goes and how it is cut up into rows. */
  plan: ListPlan;
  /** The height of each row, in meters. */
  rowH: number;
}

/** The labels of the options of each list, made once for each list */
const labelsOf = new WeakMap<readonly DropDownOption[], string[]>();

/**
 * What the options of a list say, in order. The same array comes back for the
 * same options, so that what is remembered for it can be found again.
 *
 * @param options The options.
 */
function optionLabels(options: readonly DropDownOption[]): string[] {
  let labels = labelsOf.get(options);
  if (!labels) labelsOf.set(options, (labels = options.map((o) => o.label)));
  return labels;
}

/**
 * The list that is open, laid out, or undefined if none is, or its field has
 * gone. It is as wide as the longest option, and never narrower than the field.
 *
 * @param ctx The editor.
 */
export function openList(ctx: DropDownContext): OpenList | undefined {
  const view = ctx.dropdown.view();
  if (!view?.anchor) return undefined;
  const rowH = rowHeight(ctx);
  const width = listWidth(ctx, optionLabels(view.options), view.anchor);
  const plan = planList(view.anchor, view.options.length, rowH, width, worldRoom(ctx), MAX_ROWS);
  return { view, plan, rowH };
}

/**
 * The option a point on the screen is over, if the list is open and the point
 * is on it.
 *
 * @param ctx The editor.
 * @param p A point on the screen, in meters.
 */
export function optionAt(ctx: DropDownContext, p: { x: number; y: number }): number | undefined {
  const open = openList(ctx);
  if (!open) return undefined;
  const q = toWorld(ctx, p);
  const at = rowAt(open.plan, open.rowH, open.view.top, q.x, q.y);
  return at !== undefined && at < open.view.options.length ? at : undefined;
}

/**
 * Draw the list that is open, if there is one.
 *
 * @param ctx The editor.
 */
export function drawDropDown(ctx: DropDownContext) {
  const open = openList(ctx);
  if (!open) return;
  const { view, plan, rowH } = open;
  ctx.dropdown.setRows(plan.rows);
  ctx.dropdown.place();
  drawRows(ctx, plan, rowH, optionLabels(view.options), view.top, view.highlighted, view.current);
}

/**
 * Draw the rows of a list, from the first one shown: the highlighted row in the
 * accent color, the one chosen now tinted, and a thin bar down the side when
 * there are more rows than show.
 *
 * @param ctx The editor.
 * @param plan Where the list is.
 * @param rowH How tall a row is.
 * @param labels What each option says.
 * @param top How far the list is scrolled, in rows (2.5 is half way down the
 *            third row).
 * @param highlighted The number of the option that is highlighted (-1 for
 *                    none).
 * @param current The number of the option that is chosen now (-1 for none).
 */
export function drawRows(ctx: ListContext, plan: ListPlan, rowH: number, labels: string[], top: number, highlighted: number, current: number) {
  const world = worldPool(ctx);
  const colors = ctx.theme.list;
  // a row that is partly scrolled out of the list is drawn whole, and only the part inside the list shows
  const clip = plan.rect;
  // above the blocks and their text (stacking 2), in order: the rows, then their words and the bar
  const last = Math.min(labels.length - 1, Math.ceil(top + plan.rows) - 1);
  for (let i = Math.floor(top); i <= last; i++) {
    const label = labels[i];
    const row: Rect = { x: plan.rect.x, y: plan.rect.y + (i - top) * rowH, w: plan.rect.w, h: rowH };
    const hot = i === highlighted;
    world.draw({ ...row, fill: hot ? colors.rowHot : i === current ? colors.rowChosen : colors.row, line: colors.line, lineWidth: 0.015, radius: 0, boxZ: zIndex(3), clip });
    world.draw({ x: row.x + ROW_PAD, y: row.y, w: ctx.measure(label), h: rowH, text: label, textColor: hot ? colors.textHot : colors.text, textSize: TEXT_SIZE, textZ: zIndex(4), clip });
  }
  // a bar down the right side shows how much of the list is above and below
  const count = labels.length;
  if (count > plan.rows) {
    const h = plan.rect.h * (plan.rows / count);
    const y = plan.rect.y + plan.rect.h * (top / count);
    world.draw({ x: plan.rect.x + plan.rect.w - 0.1, y: y + 0.03, w: 0.06, h: Math.max(h - 0.06, 0.1), fill: colors.bar, radius: 0.03, boxZ: zIndex(4) });
  }
}

/**
 * The width of the widest label of each list that was measured, with the width
 * of a probe text it was measured at: a list is not measured again until the
 * text is a different size on the screen.
 */
const widest = new WeakMap<readonly string[], { probe: number; width: number }>();

/**
 * How wide a list of labels is: as wide as the longest, and never narrower than
 * the field it belongs to. The longest is remembered for the list, because
 * measuring a long list at every look would cost more than the look.
 *
 * @param ctx The editor.
 * @param labels What the options say. The same array must not be changed
 *               while it is used.
 * @param anchor The field the list belongs to.
 */
export function listWidth(ctx: ListContext, labels: readonly string[], anchor: Rect): number {
  const probe = ctx.measure("M");
  let kept = widest.get(labels);
  if (!kept || kept.probe !== probe) {
    let width = 0;
    for (const label of labels) width = Math.max(width, ctx.measure(label) + 2 * ROW_PAD + 0.1);
    kept = { probe, width };
    widest.set(labels, kept);
  }
  return Math.max(anchor.w, kept.width);
}
