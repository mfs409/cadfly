import { DEFAULT_METRICS, type Measure, type Rect } from "../layout";
import type { Program } from "../../language/types";
import { valueToKeep } from "../rules";
import { HIDDEN_STYLE, type PopupHost, placeOver } from "./anchor";
import { toWorld, worldPool, worldRoom } from "./world";
import { drawRows, keepInView, type ListContext, type ListPlan, listWidth, planList, rowAt, rowHeight } from "./dropdown";
import { TEXT_SIZE, zIndex } from "./geometry";

/**
 * A field that is typed in on the canvas, from the plain rules to the drawing.
 * The rules say where things go in a field: how far along the text a caret is,
 * which place a pointer is at, and which word a double tap means. The input is
 * the state of typing: the canvas has no text entry, so the keys go to an
 * invisible element, and the field is drawn from what it holds. The drawing
 * puts the field over the block it belongs to, with the suggestions under it.
 * Only one field is open at a time.
 */

/* Where things go in a field, as plain functions of a way to measure text */

/**
 * How the text of a field sits in it: room at each side (the same as in a chip,
 * so that the field is as wide as the chip it replaces)
 */
export const FIELD_PAD = DEFAULT_METRICS.chipPad;
/** How wide the caret is */
export const CARET_W = 0.025;

/**
 * How wide the first `n` characters of some text are. A space at the end of
 * the text is counted, which measuring the text alone might not do.
 *
 * @param text The whole text.
 * @param n How many characters to measure.
 * @param measure How wide text is.
 */
export function widthBefore(text: string, n: number, measure: Measure): number {
  if (n <= 0) return 0;
  // the bar is a stand-in at the end that keeps a trailing space from being ignored
  return measure(`${text.slice(0, n)}|`) - measure("|");
}

/**
 * Which place between characters (0 is before the first) is nearest a distance
 * along the text.
 *
 * @param text The text.
 * @param x How far along the text, from where it starts.
 * @param measure How wide text is.
 */
export function indexAt(text: string, x: number, measure: Measure): number {
  if (x <= 0 || !text) return 0;
  if (x >= widthBefore(text, text.length, measure)) return text.length;
  // the widths grow with the number of characters, so the place can be found by halving
  let lo = 0;
  let hi = text.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (widthBefore(text, mid, measure) <= x) lo = mid;
    else hi = mid;
  }
  return x - widthBefore(text, lo, measure) < widthBefore(text, hi, measure) - x ? lo : hi;
}

/**
 * The word at a place in the text, as a double tap selects it: the run of
 * letters, digits and underscores the place is in or next to, or else the run
 * of other characters of the same kind (spaces, say).
 *
 * @param text The text.
 * @param at A place between characters.
 * @returns The place it starts and the place it ends.
 */
export function wordAt(text: string, at: number): { from: number; to: number } {
  if (!text) return { from: 0, to: 0 };
  const isWord = (c: string) => /[\p{L}\p{N}_]/u.test(c);
  // the character after the place, or the one before it at the end of the text or when only that one is part of a word
  let i = Math.min(Math.max(at, 0), text.length - 1);
  if (at > 0 && at <= text.length && !isWord(text[i]) && isWord(text[at - 1])) i = at - 1;
  const kind = isWord(text[i]);
  let from = i;
  let to = i + 1;
  while (from > 0 && isWord(text[from - 1]) === kind) from--;
  while (to < text.length && isWord(text[to]) === kind) to++;
  return { from, to };
}

/**
 * Where the parts of a field being typed in are, relative to the field's left
 * edge
 */
export interface FieldGeometry {
  /**
   * How wide the field is: as wide as its text needs, and never less than the
   * chip it replaces
   */
  width: number;
  /** Where the text starts */
  textX: number;
  /** How wide the text is */
  textW: number;
  /** Where the caret is */
  caretX: number;
  /** The highlighted part of the text, if some is selected */
  selection?: { x: number; w: number };
}

/**
 * Work out where the parts of a field are.
 *
 * @param text What the field holds.
 * @param from Where the selection starts (the caret, if nothing is selected).
 * @param to Where the selection ends.
 * @param caret Which end of the selection the caret is at.
 * @param minWidth The width of the chip the field replaces, which is as wide as
 *                 the text being typed (the blocks are laid out with it).
 * @param measure How wide text is.
 */
export function fieldGeometry(text: string, from: number, to: number, caret: number, minWidth: number, measure: Measure): FieldGeometry {
  const textW = widthBefore(text, text.length, measure);
  const at = (n: number) => FIELD_PAD + widthBefore(text, n, measure);
  const selection = to > from ? { x: at(from), w: widthBefore(text, to, measure) - widthBefore(text, from, measure) } : undefined;
  return { width: Math.max(minWidth, textW + 2 * FIELD_PAD), textX: FIELD_PAD, textW, caretX: at(caret) - CARET_W / 2, ...(selection ? { selection } : {}) };
}

/* Typing into the field */

/** What the drawing needs to know about the field that is open */
export interface TextInputView {
  /**
   * Where the field is in the workspace now (meters), or undefined if it has gone
   */
  rect: Rect | undefined;
  /** What the field holds */
  text: string;
  /** Where the selection starts (the caret, if nothing is selected) */
  from: number;
  /** Where the selection ends */
  to: number;
  /** Which end of the selection the caret is at */
  caret: number;
  /** Is the caret shown now (it blinks)? */
  caretShown: boolean;
  /** The size of the text, as the blocks' text size is */
  textSize: number;
  /**
   * What is said in an empty field, if it offers suggestions: what it held
   * before
   */
  placeholder?: string;
  /** The suggestions that fit what is typed, if the field offers any */
  suggestions: string[];
  /** The number of the suggestion that is highlighted, or -1 if none is */
  highlighted: number;
  /**
   * The number of the first suggestion shown, with the part of a row that is
   * scrolled past (so 2.5 is half way down the third row)
   */
  top: number;
}

/** What to edit, and what to do with the result */
export interface TextInputRequest {
  /** What the field holds to begin with */
  value: string;
  /**
   * Where the field is in the workspace now (meters): asked at every drawing, since
   * the workspace can scroll or change under it
   */
  where(): Rect | undefined;
  /**
   * The size of the text, where the blocks' own size is 20 (the default): a
   * field that replaces a chip with smaller text is typed in at that size
   */
  textSize?: number;
  /**
   * The program as it would be with what is typed so far in the field, to lay
   * the blocks out with: the field grows with its text, and what is beside it
   * makes room. Not asked to check anything: a value that will not do leaves
   * the program as it was.
   */
  preview?(program: Program, value: string): Program;
  /**
   * Suggestions to offer as the person types. The field starts out empty,
   * saying what it held (and keeps that if nothing is typed), and takes
   * anything else typed too.
   */
  suggestions?: readonly string[];
  /** The value to keep, when the edit ends in a different value */
  onCommit(value: string): void;
  /**
   * Tab (1) or Shift+Tab (-1) was pressed: what was typed is kept, and this is
   * asked to open the next or previous field
   */
  onTab?(direction: 1 | -1): void;
  /**
   * Is there a field to go to that way? At the first and last field Tab does
   * nothing, and the field stays open.
   */
  canTab?(direction: 1 | -1): boolean;
}

/** How long the caret is on, and off, in seconds */
const BLINK = 0.53;
/**
 * Two taps this close in time (seconds) and place (characters) are a double tap
 */
const DOUBLE_TAP = 0.4;
/** The most suggestions listed at once */
const MAX_SUGGESTIONS = 8;

/**
 * The invisible input and the field it stands for.
 */
export class TextInput {
  /** The input element, while a field is open */
  private input: HTMLInputElement | undefined;
  /** What is being edited */
  private request: TextInputRequest | undefined;
  /**
   * Where a drag of the pointer began, as a place in the text, when it is
   * selecting
   */
  private anchor: number | undefined;
  /**
   * When the caret last changed between shown and hidden, in seconds of
   * blinking
   */
  private blinkClock = 0;
  /** Is the caret in its shown half of the blink? */
  private shown = true;
  /** The number of the suggestion that is highlighted, or -1 */
  private highlighted = -1;
  /**
   * What the input held when it was last looked at, to tell when typing has
   * changed it
   */
  private lastValue = "";
  /** When and where the last tap was, for a double tap */
  private lastTap: { at: number; index: number } | undefined;
  /** How far the suggestions are scrolled, in rows (may be part of a row) */
  private top = 0;
  /** How many suggestions show, as the drawing last said */
  private rows = MAX_SUGGESTIONS;
  /**
   * The suggestions that fit what was typed, kept until the suggestions or
   * what is typed change, so that they are not worked out again at every
   * look
   */
  private matched: { suggestions: readonly string[]; typed: string; result: string[] } | undefined;
  /**
   * The program as it was laid out with what was typed, kept until the
   * program or what is typed change, so that it is not made again (and the
   * layout of it not made again) when only the caret or the selection moved
   */
  private previewed: { request: TextInputRequest; program: Program; value: string; result: Program } | undefined;
  /**
   * Listens for the selection to move, which no event on the input reports
   * everywhere
   */
  private readonly onSelection = () => this.host.changed();

  /**
   * Make a text input.
   *
   * @param host The page it is in.
   */
  constructor(private readonly host: PopupHost) {}

  /** Is a field open? */
  isOpen(): boolean {
    return this.input !== undefined;
  }

  /**
   * What the drawing needs, or undefined when no field is open.
   */
  view(): TextInputView | undefined {
    const { input, request } = this;
    if (!input || !request) return undefined;
    const from = input.selectionStart ?? input.value.length;
    const to = input.selectionEnd ?? from;
    return {
      rect: request.where(),
      text: input.value,
      from,
      to,
      caret: input.selectionDirection === "backward" ? from : to,
      caretShown: this.shown,
      textSize: request.textSize ?? TEXT_SIZE,
      ...(request.suggestions ? { placeholder: request.value } : {}),
      suggestions: this.matches(),
      highlighted: this.highlighted,
      top: this.top,
    };
  }

  /**
   * Has the field lost what it belongs to (the block it was typed into is
   * gone, say, after Undo)? A field that is not open has lost nothing.
   */
  hasLostAnchor(): boolean {
    return this.request !== undefined && this.request.where() === undefined;
  }

  /**
   * The suggestions that fit what is typed: all of them while nothing is, and
   * then those that have it in them, whatever the case
   */
  private matches(): string[] {
    const { input, request } = this;
    if (!input || !request?.suggestions) return [];
    const kept = this.matched;
    if (kept && kept.suggestions === request.suggestions && kept.typed === input.value) return kept.result;
    const typed = input.value.toLowerCase();
    const result = request.suggestions.filter((s) => s.toLowerCase().includes(typed));
    this.matched = { suggestions: request.suggestions, typed: input.value, result };
    return result;
  }

  /**
   * The program to lay out: with what is typed in the open field so far, or as
   * it is when none is open.
   *
   * @param program The program as it is.
   */
  preview(program: Program): Program {
    const { input, request } = this;
    if (!input || !request?.preview) return program;
    const kept = this.previewed;
    if (kept && kept.request === request && kept.program === program && kept.value === input.value) return kept.result;
    let result = program;
    try {
      result = request.preview(program, input.value);
    } catch {
      // a block that has gone, or text that cannot be shown: the blocks are as they were
    }
    this.previewed = { request, program, value: input.value, result };
    return result;
  }

  /**
   * Open a field for typing. Another that is open is closed, keeping what was
   * typed in it (a tap on another field is the end of the edit of this one).
   * The text starts out selected, so typing replaces it.
   *
   * @param request What to edit, and what to do with the result.
   */
  open(request: TextInputRequest) {
    this.close(true);
    const input = document.createElement("input");
    input.type = "text";
    // a field with suggestions starts empty, so that every suggestion is offered, and says what it held until something is typed
    input.value = request.suggestions ? "" : request.value;
    this.lastValue = input.value;
    this.highlighted = -1;
    this.top = 0;
    input.spellcheck = false;
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Edit field");
    // a phone must not capitalize, correct or complete what is typed (a name like `width` is not a sentence), and its Enter key says it is done
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("autocorrect", "off");
    input.setAttribute("enterkeyhint", "done");
    // Invisible but really there, over the field: a phone scrolls to where the focused input is, and an input method puts its window there.
    // The size of the text is 16 so that a phone does not zoom in to it.
    input.style.cssText = `${HIDDEN_STYLE};font:16px sans-serif`;
    this.input = input;
    this.request = request;
    this.anchor = undefined;
    this.lastTap = undefined;
    this.blinkClock = 0;
    this.shown = true;
    this.place();
    document.body.appendChild(input);

    // the browser edits the text; the drawing follows
    for (const type of ["input", "select", "keyup", "compositionupdate", "compositionend"]) input.addEventListener(type, () => this.edited());
    input.addEventListener("keydown", (e: Event) => this.keyDown(e as KeyboardEvent));
    // a blur that comes late, from an input that was already replaced, is not the end of the new field
    input.addEventListener("blur", () => {
      if (this.input === input) this.close(true);
    });
    document.addEventListener("selectionchange", this.onSelection);
    input.focus();
    input.select();
    this.host.changed();
  }

  /**
   * Put the invisible input where the field is, in case the workspace has
   * scrolled or been laid out again. The drawing calls this.
   */
  place() {
    const { input, request } = this;
    if (input && request) placeOver(input, this.host, request.where());
  }

  /**
   * Close the field. What was typed is kept only if `keep`, and only if it is
   * different from what was there. Does nothing if no field is open.
   *
   * @param keep Keep what was typed?
   */
  close(keep: boolean) {
    const { input, request } = this;
    if (!input || !request) return;
    this.input = undefined;
    this.request = undefined;
    this.anchor = undefined;
    document.removeEventListener("selectionchange", this.onSelection);
    const value = valueToKeep(input.value, request.value, request.suggestions !== undefined);
    // removing a focused input makes it lose focus, which must not close it again
    input.remove();
    if (keep && value !== undefined) request.onCommit(value);
    this.host.changed();
  }

  /**
   * Time has passed: blink the caret.
   *
   * @param seconds How long since the last time.
   */
  tick(seconds: number) {
    if (!this.input) return;
    this.blinkClock += seconds;
    if (this.blinkClock < BLINK) return;
    this.blinkClock = 0;
    this.shown = !this.shown;
    this.host.changed();
  }

  /**
   * The text, the caret or the selection changed: the caret is shown, and the
   * field is drawn again
   */
  private edited() {
    // a frame that was asked for before the field closed has nothing to draw
    if (!this.input) return;
    // typing changes which suggestions fit, so what was highlighted among them no longer means anything
    if (this.input.value !== this.lastValue) {
      this.lastValue = this.input.value;
      this.highlighted = -1;
      this.top = 0;
    }
    this.blinkClock = 0;
    this.shown = true;
    this.host.changed();
  }

  /**
   * A key went down in the input. Enter keeps the value, Escape drops it, and
   * Tab keeps it and moves to the next field, when there is one. No key typed
   * here is for the page. The caret moves after the key is handled, so it is
   * looked at again then. A key that is part of an input method's composition
   * (Enter that confirms a candidate, say) is the input method's, and ends
   * nothing.
   */
  private keyDown(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return e.stopPropagation();
    const request = this.request;
    const matches = this.matches();
    if (matches.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      // the arrows move through the suggestions (from none, down goes to the first and up to the last)
      this.highlighted = e.key === "ArrowDown" ? Math.min(this.highlighted + 1, matches.length - 1) : this.highlighted < 0 ? matches.length - 1 : Math.max(this.highlighted - 1, 0);
      this.top = keepInView(this.top, this.highlighted, this.rows, matches.length);
      e.preventDefault();
      this.host.changed();
    } else if (e.key === "Enter" && this.highlighted >= 0 && this.highlighted < matches.length) this.pickSuggestion(this.highlighted);
    else if (e.key === "Enter") this.close(true);
    else if (e.key === "Escape") this.close(false);
    else if (e.key === "Tab" && request?.onTab) {
      e.preventDefault(); // not the browser's own tab, which would leave the page
      const direction = e.shiftKey ? -1 : 1;
      if (request.canTab && !request.canTab(direction)) return e.stopPropagation();
      this.close(true);
      request.onTab(direction);
    } else requestAnimationFrame(() => this.edited());
    e.stopPropagation();
  }

  /**
   * Take a suggestion as the value, and keep it.
   *
   * @param index The suggestion's number among those that fit.
   */
  pickSuggestion(index: number) {
    const input = this.input;
    const chosen = this.matches()[index];
    if (!input || chosen === undefined) return;
    input.value = chosen;
    this.close(true);
  }

  /**
   * The drawing says how many suggestions it shows, so that the arrows and the
   * wheel know where the list ends.
   *
   * @param rows How many suggestions show.
   */
  setRows(rows: number) {
    this.rows = Math.max(rows, 1);
    this.top = Math.min(this.top, Math.max(this.matches().length - this.rows, 0));
  }

  /**
   * Scroll the suggestions by some rows, as the wheel turning or a drag does.
   * They move by exactly that distance, which need not be a whole number of
   * rows, and stop at their ends.
   *
   * @param rows How many rows (down is positive).
   */
  scrollSuggestions(rows: number) {
    if (!this.input) return;
    const last = Math.max(this.matches().length - this.rows, 0);
    const top = Math.min(Math.max(this.top + rows, 0), last);
    if (top === this.top) return;
    this.top = top;
    this.host.changed();
  }

  /**
   * Highlight a suggestion, as the pointer moving over it does.
   *
   * @param index The suggestion's number among those that fit.
   */
  highlightSuggestion(index: number) {
    if (!this.input || index === this.highlighted || index < 0 || index >= this.matches().length) return;
    this.highlighted = index;
    this.host.changed();
  }

  /**
   * The pointer went down on the field, `x` along its text. A tap puts the
   * caret there, and a second tap in the same place selects the word. Moving
   * the pointer after this (`dragTo`) selects.
   *
   * @param index The place in the text the pointer is at.
   * @param now The time, in seconds.
   */
  pointerDown(index: number, now: number) {
    const input = this.input;
    if (!input) return;
    const doubled = this.lastTap !== undefined && now - this.lastTap.at <= DOUBLE_TAP && Math.abs(index - this.lastTap.index) <= 1;
    this.lastTap = { at: now, index };
    input.focus();
    if (doubled) {
      const word = wordAt(input.value, index);
      input.setSelectionRange(word.from, word.to);
      this.anchor = undefined;
    } else {
      this.anchor = index;
      input.setSelectionRange(index, index);
    }
    this.edited();
  }

  /**
   * The pointer moved while it was held down on the field: select from where it
   * went down to here.
   *
   * @param index The place in the text the pointer is at.
   */
  dragTo(index: number) {
    const input = this.input;
    if (!input || this.anchor === undefined) return;
    input.setSelectionRange(Math.min(this.anchor, index), Math.max(this.anchor, index), index < this.anchor ? "backward" : "forward");
    this.edited();
  }

  /** The pointer came up: the drag is over. */
  pointerUp() {
    this.anchor = undefined;
  }
}

/* Drawing the field */

/** The field being typed in, where it is drawn, and where its parts are */
export interface EditingBox {
  /** What the input holds, and where its caret and selection are */
  view: TextInputView;
  /**
   * The box, in the workspace (meters): where the chip was, as wide as the
   * text needs
   */
  box: Rect;
  /** Where the parts are inside the box */
  geometry: FieldGeometry;
  /** How wide text is at the size the field is typed in */
  measure: Measure;
}

/**
 * Which place in what is typed a point on the open field is at, if the point is
 * on it.
 *
 * @param editing The field that is open.
 * @param p The point, in the workspace (meters).
 * @param inside Must the point be on the box? (A point outside it can still say
 *               a place, as when a selection is dragged past the end.)
 */
export function placeAtPoint(editing: EditingBox, p: { x: number; y: number }, inside = true): number | undefined {
  const { box, view, measure } = editing;
  if (inside && (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h)) return undefined;
  return indexAt(view.text, p.x - box.x - FIELD_PAD, measure);
}

/** What the editor gives to the field being typed in: a list, and its own */
export interface TextInputContext extends ListContext {
  /** The field being typed in, if there is one */
  text: TextInput;
  /**
   * How wide text of a size other than the blocks' is on screen, in meters
   * (small text does not shrink in proportion, so it cannot be worked out from
   * `measure`)
   */
  measureSized(text: string, size: number): number;
}

/**
 * The field that is open, or undefined if none is, or it is not in the program
 * any more.
 *
 * @param ctx The editor.
 */
export function editingBox(ctx: TextInputContext): EditingBox | undefined {
  const view = ctx.text.view();
  if (!view?.rect) return undefined;
  // text of a size other than the blocks' does not shrink in proportion, so it is measured at its own size
  const measure = view.textSize === TEXT_SIZE ? ctx.measure : (text: string) => ctx.measureSized(text, view.textSize);
  const geometry = fieldGeometry(view.text, view.from, view.to, view.caret, view.rect.w, measure);
  return { view, geometry, measure, box: { x: view.rect.x, y: view.rect.y, w: geometry.width, h: view.rect.h } };
}

/** The suggestions listed under the field being typed in, and where */
export interface SuggestionList {
  /** Where the list goes and how it is cut up into rows. */
  plan: ListPlan;
  /** The height of each row, in meters. */
  rowH: number;
  /** The text of each row, from first to last. */
  labels: string[];
  /** The place in `labels` of the row to mark as chosen. */
  highlighted: number;
  /** How far the list is scrolled, in rows. */
  top: number;
}

/**
 * The list of suggestions under the field that is open, or undefined if the
 * field offers none or none fit what is typed.
 *
 * @param ctx The editor.
 */
export function suggestionList(ctx: TextInputContext): SuggestionList | undefined {
  const editing = editingBox(ctx);
  if (!editing?.view.suggestions.length) return undefined;
  const { view, box } = editing;
  const rowH = rowHeight(ctx);
  const plan = planList(box, view.suggestions.length, rowH, listWidth(ctx, view.suggestions, box), worldRoom(ctx), MAX_SUGGESTIONS);
  return { plan, rowH, labels: view.suggestions, highlighted: view.highlighted, top: view.top };
}

/**
 * The suggestion a point on the screen is over, if there is a list and the
 * point is on it.
 *
 * @param ctx The editor.
 * @param p A point on the screen, in meters.
 */
export function suggestionAt(ctx: TextInputContext, p: { x: number; y: number }): number | undefined {
  const list = suggestionList(ctx);
  if (!list) return undefined;
  const q = toWorld(ctx, p);
  const at = rowAt(list.plan, list.rowH, list.top, q.x, q.y);
  return at !== undefined && at < list.labels.length ? at : undefined;
}

/**
 * Draw the field that is being typed in, if there is one.
 *
 * @param ctx The editor.
 */
export function drawTextBox(ctx: TextInputContext) {
  const editing = editingBox(ctx);
  if (!editing) return;
  const { view, box, geometry: g, measure } = editing;
  const world = worldPool(ctx);
  // the invisible input follows the field, so that a phone's keyboard and an input method's window stay beside it
  ctx.text.place();
  // above the chips (stacking 1 and 2) and the blocks, in order: the box, the selection, the text, the caret
  const colors = ctx.theme.field;
  world.draw({ ...box, fill: colors.fill, line: colors.edge, lineWidth: 0.04, boxZ: zIndex(1) });
  if (g.selection) world.draw({ x: box.x + g.selection.x, y: box.y + 0.06, w: g.selection.w, h: box.h - 0.12, fill: colors.selection, radius: 0.03, boxZ: zIndex(2) });
  // an empty field that offers suggestions says what it held, dimly
  if (!view.text && view.placeholder) world.draw({ x: box.x + g.textX, y: box.y, w: measure(view.placeholder), h: box.h, text: view.placeholder, textColor: colors.dim, textSize: view.textSize, textZ: zIndex(3) });
  if (view.text) world.draw({ x: box.x + g.textX, y: box.y, w: g.textW, h: box.h, text: view.text, textColor: colors.text, textSize: view.textSize, textZ: zIndex(3) });
  if (view.caretShown && !g.selection) world.draw({ x: box.x + g.caretX, y: box.y + 0.06, w: CARET_W, h: box.h - 0.12, fill: colors.text, radius: 0, boxZ: zIndex(4) });
  const list = suggestionList(ctx);
  if (list) {
    ctx.text.setRows(list.plan.rows);
    drawRows(ctx, list.plan, list.rowH, list.labels, list.top, list.highlighted, -1);
  }
}
