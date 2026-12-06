import { moveScript } from "../../language/edit";
import type { Program } from "../../language/types";
import { HitKind, type Measure, type Rect, hit, layoutProgram, metricsForTouch } from "../layout";
import type { ModeSpec } from "../../language/modes";
import { PiecePool, ShapePool } from "../pool";
import { type EdgeZone, edgeScrollSpeed, edgeScrolled, isStale, isTypedInto, scrollNeedsDrawing } from "../rules";
import { type ScreenPoint, canvasMeters } from "../canvaspoint";
import { type Gestures, onGestures } from "../gestures";
import type { Surface } from "../surface";
import type { Theme } from "../theme";
import { onWheel } from "../wheel";
import { Actions } from "./actions";
import type { PopupHost } from "./anchor";
import { draw } from "./draw";
import { DropDown, openList, optionAt } from "./dropdown";
import { InfoPanel } from "./info";
import { toWorld } from "./world";
import { TextInput, editingBox, placeAtPoint, suggestionAt, suggestionList } from "./text";
import { EDGE_SPEED, EDGE_ZONE, MIN_TARGET_PX, PROBLEM_REVEAL, ROOM_BELOW, TEXT_SIZE, type Frame, type RevealHow, fullFrame, inWorkspace, overTrash, workArea } from "./geometry";
import { GestureKind, NO_GESTURE, TouchKind, type Touched, carryingPointer, giveUp, movedTo, scriptMoveTarget, startedFrom } from "./gesture";
import { PointerHandlers, retarget } from "./pointer";
import type { EditorContext, EditorHost, EditorState } from "./types";

/**
 * How far a touch on a list has to move, in meters, before it drags the list
 * instead of choosing a row
 */
const LIST_DRAG_START = 0.12;

/**
 * The room left above the topmost thing in the workspace when it is scrolled
 * all the way up, in meters
 */
const TOP_MARGIN = 0.2;

/** What a touch that began on a list or a panel is doing */
enum ListTouchKind {
  /** Nothing of the kind */
  None = "none",
  /** It is on a row of the drop-down */
  Row = "row",
  /** It is on a suggestion of the field */
  Suggestion = "suggestion",
  /** It landed away from what was open, which it closed */
  Away = "away",
}

/**
 * A touch that began while a list or a panel was open: which row or suggestion
 * it is on, where it began and where it was last (for dragging the list), and
 * whether it has moved far enough to be a drag
 */
type ListTouch = { kind: ListTouchKind.None } | { kind: ListTouchKind.Away } | { kind: ListTouchKind.Row | ListTouchKind.Suggestion; row: number; start: number; last: number; dragged: boolean };

/**
 * The block editor: it draws the program as blocks on a canvas that holds only
 * them (the page draws the bars, the palette and the dialogs), and turns what
 * the person does into changes to the program. It works out exactly what is
 * under a finger or the mouse. It never changes the program itself: every edit
 * is handed to the host as a new program.
 */

export type { EditorHost } from "./types";

/**
 * The block editor. It draws a program as blocks (using the block layout to
 * say where everything goes) and turns what the user does into calls to
 * `host.change`.
 *
 * The workspace is a layer that scrolls; the carried blocks and the trash are
 * on the screen layer, over it.
 *
 * Drawing again is asked for often (every move of a drag) and done once a
 * frame: the layout of the program is kept while the program and the size of
 * things are the same, so a drag only works out where what is carried would
 * land and draws it.
 *
 * Where the mode allows scripts, a script's header can be used: tap a named
 * script's name or inputs to edit them, tap its x to remove it, drag the header
 * to move the script, and add one from the page. In the other modes a header
 * is only a label, and dragging it scrolls.
 *
 * A drag or a script move works on a copy of the program, and is given up if
 * the host's program changes before it ends (the assistant answered, or Undo
 * was pressed): the change that came in is kept, and what was being carried
 * goes back.
 *
 * Several of its methods only pass a call on to the part that does the work
 * (the actions, the text input, the surface). That is deliberate: the editor
 * is the whole of what the page may ask of it, so that the parts behind it can
 * change, or the editor become a project of its own, without the page
 * noticing.
 *
 * Its methods use the editor they are called on, so to hand one to code that
 * calls it on its own, wrap it: `() => editor.update()`.
 */
export class Editor {
  /** The pieces drawn in the workspace and on the screen over it */
  private readonly pools: EditorContext["pools"];
  /**
   * What the editor knows: the scroll, the palette tab, the gesture in progress
   * and where everything was drawn
   */
  private readonly st: EditorState = {
    scrollY: 0,
    gesture: NO_GESTURE,
    layout: { blocks: [], scripts: [], dropPoints: [], top: 0, bottom: 0 },
    lastProblem: undefined,
    selected: undefined,
  };
  /** How wide text is on screen, in meters. */
  private readonly measure: Measure = (text) => this.surface.measure(text, TEXT_SIZE);
  /** What the field, the list and the panel ask of the page they are in */
  private readonly popupHost: PopupHost = { changed: () => this.render(), pageRect: (r) => this.surface.pageRect(r) };
  /**
   * The field being typed in, drawn here and typed into through an invisible
   * input
   */
  private readonly text = new TextInput(this.popupHost);
  /**
   * The drop-down list that is open, drawn here and moved through with the keys
   * of an invisible element
   */
  private readonly dropdown = new DropDown(this.popupHost);
  /**
   * The panel of information that is open, drawn here and closed by the next
   * press on the canvas or key
   */
  private readonly info = new InfoPanel(this.popupHost);
  /**
   * What a touch that began while a list or a panel was open is doing: choosing
   * a row of the drop-down or a suggestion (and which), or closing what is open
   * by landing away from it
   */
  private listTouch: ListTouch = { kind: ListTouchKind.None };
  /**
   * Is a touch that began on the field being typed in still down, so that
   * moving it selects text?
   */
  private selecting = false;
  /**
   * Has something changed since the last drawing? Drawing is done once a
   * frame, or at once where the layout is needed.
   */
  private dirty = false;
  /**
   * What the program layout in `st.layout` was made from, so that it is made
   * again only when something it depends on changed. Undefined when it has to
   * be made again.
   */
  private layoutKey: { shown: Program; x: number; y: number; width: number; mode: ModeSpec | undefined; target: number } | undefined;
  /**
   * Where the pointer last moved over the canvas (on the page), if what is
   * under it has not been looked at yet: that is done once a frame
   */
  private hoverAt: { x: number; y: number } | undefined;
  /** Has the editor been taken apart? */
  private disposed = false;
  /** What undoes what the editor set up on the page and the surface */
  private readonly undo: (() => void)[] = [];
  /** Where the edge zones are, for carrying the view along with a drag */
  private edgeZone(): EdgeZone {
    const { top, bottom } = this.frame();
    return { top, bottom, depth: EDGE_ZONE, maxSpeed: EDGE_SPEED };
  }
  /** What the parts of the editor share */
  private readonly ctx: EditorContext;

  /**
   * Make the editor and put it on the screen.
   *
   * @param host The page the editor is in.
   * @param surface The canvas it is drawn on.
   * @param theme The colors it is drawn with.
   */
  constructor(
    private readonly host: EditorHost,
    private readonly surface: Surface,
    theme: Theme,
  ) {
    this.pools = { world: new PiecePool(surface.world, theme.blocks.words), worldShapes: new ShapePool(surface.world), hud: new PiecePool(surface.hud, theme.blocks.words), hudShapes: new ShapePool(surface.hud) };
    this.ctx = { host, st: this.st, pools: this.pools, measure: this.measure, measureSized: (text, size) => surface.measure(text, size), text: this.text, dropdown: this.dropdown, info: this.info, theme, render: () => this.render(), frame: () => this.frame(), setScroll: (v) => this.scrollTo(v), minTarget: () => this.minTarget(), reveal: (r, how) => this.reveal(r, how), closePopups: () => this.closePopups() };
    this.actions = new Actions(this.ctx);
    const pointer = new PointerHandlers(this.ctx, this.actions);
    // once a frame, with the seconds since the last one
    this.undo.push(
      surface.onFrame((seconds) => {
        this.edgeScrollTick(seconds);
        this.text.tick(seconds);
        this.dropdown.tick(seconds);
        this.lookUnderPointer();
        this.flush();
      }),
    );

    // The canvas changed size, so the pieces are drawn again at the new size, and what was laid out with the old size of text is laid out again.
    this.undo.push(
      surface.onResize(() => {
        this.layoutKey = undefined;
        this.render();
      }),
    );

    const canvas = surface.canvas;
    // Every touch goes to this code, which works out exactly what was touched.
    this.gestures = onGestures(canvas, (x, y) => this.toMeters(x, y), {
      // a touch that begins on the field being typed in goes to the field, and the rest of that touch with it
      down: (p) => {
        this.flush();
        // a block taken from a palette that is a page element: the editor is told what it landed on
        if (this.forced) {
          const touched = this.forced;
          this.forced = undefined;
          this.selecting = false;
          // the page's palette keeps the focus where it is, so what is open would stay open with a stale anchor
          this.closePopups();
          pointer.onDown(p, touched);
          return;
        }
        if (this.pressOnList(p)) return;
        this.selecting = this.pressOnText(p);
        if (!this.selecting) {
          // a press anywhere else ends the edit of the field: it is kept, as it is by a tap that moves the focus
          this.text.close(true);
          pointer.onDown(p);
        }
      },
      panStart: (p) => {
        this.flush();
        if (this.listTouch.kind === ListTouchKind.None && !this.selecting) pointer.onPanStart(p);
      },
      panMove: (p) => {
        if (this.listTouch.kind !== ListTouchKind.None) this.moveOnList(p);
        else if (this.selecting) this.dragOnText(p);
        else pointer.onPanMove(p);
      },
      panStop: (p) => {
        this.flush();
        if (this.listTouch.kind !== ListTouchKind.None) this.releaseList(p);
        else if (this.selecting) this.releaseText();
        else pointer.onPanStop(p);
      },
      up: (p) => {
        this.flush();
        if (this.listTouch.kind !== ListTouchKind.None) this.releaseList(p);
        else if (this.selecting) this.releaseText();
        else pointer.onUp(p);
      },
      // the touch was taken away: nothing is chosen, tapped, selected or put down
      cancel: () => {
        this.forced = undefined;
        this.listTouch = { kind: ListTouchKind.None };
        this.releaseText();
        pointer.onCancel();
      },
    });
    this.undo.push(() => this.gestures.stop());

    // A press must not take the keyboard's focus from the invisible element of a field or a list that is open or has just opened (a touch's
    // press that opens one is followed by a mouse press, which would move the focus to the page and end the edit it began), so the
    // page's own default for it is canceled. A press away from the field ends its edit by itself, in `down`.
    const keepFocus = (e: MouseEvent | TouchEvent) => {
      if (this.text.isOpen() || this.dropdown.isOpen()) e.preventDefault();
    };
    // the mouse is an I-beam over what is typed into, and an arrow elsewhere: what is under it is looked at once a frame
    const moved = (e: PointerEvent) => {
      this.hoverAt = { x: e.clientX, y: e.clientY };
    };
    const left = () => {
      this.hoverAt = undefined;
      canvas.style.cursor = "";
    };
    canvas.addEventListener("pointermove", moved);
    canvas.addEventListener("pointerleave", left);
    canvas.addEventListener("mousedown", keepFocus);
    canvas.addEventListener("touchstart", keepFocus, { passive: false });
    this.undo.push(() => {
      canvas.removeEventListener("pointermove", moved);
      canvas.removeEventListener("pointerleave", left);
      canvas.removeEventListener("mousedown", keepFocus);
      canvas.removeEventListener("touchstart", keepFocus);
    });

    // the mouse wheel scrolls the workspace when the pointer is over it
    this.undo.push(
      onWheel(
        canvas,
        () => surface.meters.w,
        (at, dy) => {
          // over an open list the wheel turns the list
          const list = openList(this.ctx);
          if (list && optionAt(this.ctx, at) !== undefined) {
            this.dropdown.scroll(dy / list.rowH);
            return true;
          }
          const suggestions = suggestionList(this.ctx);
          if (suggestions && suggestionAt(this.ctx, at) !== undefined) {
            this.text.scrollSuggestions(dy / suggestions.rowH);
            return true;
          }
          if (!inWorkspace(at, this.frame())) return false;
          this.scrollTo(this.st.scrollY + dy);
          return true;
        },
      ),
    );
  }

  /**
   * Take the editor apart: stop following the pointer and the wheel, stop
   * listening to the surface, close the field, the list and the panel that are
   * open (taking their invisible elements and listeners off the page, and
   * keeping nothing that was typed), and draw nothing more. It does not
   * destroy the surface, which belongs to whoever made it. It does nothing
   * when it has already been done.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const undo of this.undo.splice(0)) undo();
    this.text.close(false);
    this.dropdown.close();
    this.info.close();
    this.hoverAt = undefined;
    this.forced = undefined;
  }

  /**
   * Turn a place on the page (CSS pixels) into a place on the screen (meters).
   *
   * @param x The place's x on the page.
   * @param y The place's y on the page.
   */
  private toMeters(x: number, y: number): ScreenPoint {
    return canvasMeters(this.surface.canvas, this.surface.meters.w, x, y);
  }

  /**
   * Look at what is under the pointer, if it has moved since the last time:
   * the row of a list it is over becomes the highlighted one, and the cursor
   * says whether a tap there would type.
   */
  private lookUnderPointer() {
    const here = this.hoverAt;
    if (!here) return;
    this.hoverAt = undefined;
    const at = this.toMeters(here.x, here.y);
    const row = optionAt(this.ctx, at);
    const suggestion = suggestionAt(this.ctx, at);
    // a list's rows are chosen by pointing, so the one under the mouse is the highlighted one
    if (row !== undefined) this.dropdown.highlight(row);
    if (suggestion !== undefined) this.text.highlightSuggestion(suggestion);
    this.surface.canvas.style.cursor = row !== undefined || suggestion !== undefined ? "pointer" : this.overText(at) ? "text" : "";
  }

  /**
   * Close the field, the list and the panel that are open, keeping what was
   * typed in the field (a press somewhere else is the end of its edit).
   */
  private closePopups() {
    this.text.close(true);
    this.dropdown.close();
    this.info.close();
  }

  /**
   * The field being typed in, if a point on the screen is over it.
   *
   * @param p A point on the screen, in meters.
   * @returns Where the point is along the field's text, or undefined if it is
   *          not over the field.
   */
  private fieldAt(p: { x: number; y: number }): { index: number } | undefined {
    const e = editingBox(this.ctx);
    if (!e || !inWorkspace(p, this.frame())) return undefined;
    const index = placeAtPoint(e, toWorld(this.ctx, p));
    return index === undefined ? undefined : { index };
  }

  /**
   * Is a point on the screen over something that is typed into: the field open
   * for typing, or a field or a script's name or inputs that a tap would open?
   *
   * @param p A point on the screen, in meters.
   */
  private overText(p: { x: number; y: number }): boolean {
    if (this.fieldAt(p)) return true;
    if (!inWorkspace(p, this.frame()) || this.st.gesture.kind !== GestureKind.None) return false;
    const h = hit(this.st.layout, p.x, p.y + this.st.scrollY, this.minTarget());
    return h?.kind === HitKind.ScriptName || h?.kind === HitKind.ScriptInputs || (h?.kind === HitKind.Field && isTypedInto(h.param));
  }

  /**
   * A touch went down while a list, a list of suggestions or a panel of
   * information is open: on a row, it highlights it (and choosing happens when
   * the touch comes up on the same row); anywhere else, it closes what is open
   * and does nothing more (a field's suggestions are part of the field: a touch
   * that is not on one goes on to the field or to whatever is under it).
   *
   * @returns Was something open that took the touch, so that it is not for
   *          anything else?
   */
  private pressOnList(p: { x: number; y: number }): boolean {
    if (this.info.isOpen()) {
      this.info.close();
      this.listTouch = { kind: ListTouchKind.Away };
      return true;
    }
    const suggestion = suggestionAt(this.ctx, p);
    if (suggestion !== undefined) {
      this.text.highlightSuggestion(suggestion);
      this.listTouch = { kind: ListTouchKind.Suggestion, row: suggestion, start: p.y, last: p.y, dragged: false };
      return true;
    }
    if (!this.dropdown.isOpen()) return false;
    const row = optionAt(this.ctx, p);
    if (row === undefined) {
      this.dropdown.close();
      this.listTouch = { kind: ListTouchKind.Away };
    } else {
      this.dropdown.highlight(row);
      this.listTouch = { kind: ListTouchKind.Row, row, start: p.y, last: p.y, dragged: false };
    }
    return true;
  }

  /**
   * A touch that began on a row or a suggestion moved: far enough, it drags the
   * list along, and until then the row under it is highlighted.
   */
  private moveOnList(p: { x: number; y: number }) {
    const touch = this.listTouch;
    if (touch.kind !== ListTouchKind.Row && touch.kind !== ListTouchKind.Suggestion) return;
    const onRows = touch.kind === ListTouchKind.Row;
    if (!touch.dragged && Math.abs(p.y - touch.start) > LIST_DRAG_START) touch.dragged = true;
    if (touch.dragged) {
      // the list follows the finger: it moves up when the finger does
      const list = onRows ? openList(this.ctx) : suggestionList(this.ctx);
      if (list && onRows) this.dropdown.scroll((touch.last - p.y) / list.rowH);
      else if (list) this.text.scrollSuggestions((touch.last - p.y) / list.rowH);
      touch.last = p.y;
      return;
    }
    if (onRows) {
      const row = optionAt(this.ctx, p);
      if (row !== undefined) this.dropdown.highlight(row);
    } else {
      const suggestion = suggestionAt(this.ctx, p);
      if (suggestion !== undefined) this.text.highlightSuggestion(suggestion);
    }
  }

  /**
   * A touch that began while a list was open is over: if it is on the row it
   * began on, that is chosen.
   */
  private releaseList(p: { x: number; y: number }) {
    const touch = this.listTouch;
    this.listTouch = { kind: ListTouchKind.None };
    // a touch that dragged the list scrolled it, and chooses nothing
    if ((touch.kind !== ListTouchKind.Row && touch.kind !== ListTouchKind.Suggestion) || touch.dragged) return;
    if (touch.kind === ListTouchKind.Row && optionAt(this.ctx, p) === touch.row) this.dropdown.pick(touch.row);
    if (touch.kind === ListTouchKind.Suggestion && suggestionAt(this.ctx, p) === touch.row) this.text.pickSuggestion(touch.row);
  }

  /**
   * A touch went down: if it is on the field being typed in, it puts the
   * caret there (and a second one selects the word).
   *
   * @returns Was it on the field?
   */
  private pressOnText(p: { x: number; y: number }): boolean {
    const at = this.fieldAt(p);
    if (!at) return false;
    this.text.pointerDown(at.index, performance.now() / 1000);
    return true;
  }

  /**
   * A touch that began on the field moved: select from where it began to here.
   */
  private dragOnText(p: { x: number; y: number }) {
    const e = editingBox(this.ctx);
    if (!e) return;
    // beyond either end of the field, the selection goes to that end
    this.text.dragTo(placeAtPoint(e, toWorld(this.ctx, p), false) ?? 0);
  }

  /** A touch that began on the field is over. */
  private releaseText() {
    this.selecting = false;
    this.text.pointerUp();
  }

  /**
   * The program, the problem or the status changed: draw again, at once (what
   * follows needs the new layout). A drag or a script move that started from a
   * program that is no longer the host's is given up first, so that it cannot
   * be dropped over the change. A field, a list or a panel that is open on
   * something that is gone (a block that Undo took away, say) is closed, since
   * nothing is left to type into, choose for or explain.
   */
  update() {
    const { st, host } = this;
    if (this.disposed) return;
    if (isStale(startedFrom(st.gesture), host.program())) st.gesture = giveUp();
    this.render();
    this.flush();
    if (this.text.hasLostAnchor()) this.text.close(false);
    if (this.dropdown.hasLostAnchor()) this.dropdown.close();
    if (this.info.hasLostAnchor()) this.info.close();
    this.flush();
    // show the block that has a problem, if it is a new one
    const problem = host.problem();
    const id = problem?.blockId;
    if (id && id !== st.lastProblem) {
      const b = st.layout.blocks.find((x) => x.block.id === id);
      if (b) this.reveal(b.bounds, PROBLEM_REVEAL);
    }
    st.lastProblem = id;
  }

  /**
   * The least the workspace can scroll: far enough up to show the topmost thing
   * (a script's header above its first block, or else the first block) with a
   * small margin above it. It is more than zero when there is room to spare
   * above the first block, which is the case when nothing is drawn above it, so
   * that the top of the workspace is not an empty strip.
   */
  private minScroll(): number {
    return this.st.layout.top - this.frame().top - TOP_MARGIN;
  }

  /**
   * The most that the workspace can scroll: far enough to bring the end of the
   * program near the bottom, and never less than the least
   */
  private maxScroll(): number {
    return Math.max(this.minScroll(), this.st.layout.bottom + ROOM_BELOW - this.frame().bottom);
  }

  /**
   * Scroll the workspace to this position, kept within its limits, and move the
   * workspace's layer on the surface.
   */
  private setScroll(v: number) {
    this.st.scrollY = Math.min(Math.max(this.minScroll(), v), this.maxScroll());
    this.surface.setScroll(this.st.scrollY);
  }

  /**
   * Scroll the workspace by a person's hand (the wheel, or a drag of empty
   * space). The blocks are drawn in the workspace's own places, so they only
   * move, and nothing is drawn again unless something on the screen is placed
   * in relation to the workspace.
   *
   * @param v Where to scroll to.
   */
  private scrollTo(v: number) {
    const was = this.st.scrollY;
    this.setScroll(v);
    if (this.st.scrollY === was) return;
    const g = this.st.gesture;
    const carrying = g.kind === GestureKind.Carrying || g.kind === GestureKind.MovingScript;
    if (scrollNeedsDrawing({ carrying, beside: this.text.isOpen() || this.dropdown.isOpen() || this.info.isOpen(), selected: this.st.selected !== undefined })) this.render();
  }

  /**
   * What the editor does when something is tapped (so that a page element can
   * tap for it)
   */
  private actions!: Actions;
  /**
   * The canvas's follower of the pointer, which can be given a pointer that
   * went down elsewhere
   */
  private gestures!: Gestures;
  /**
   * What the next touch landed on, when it began on a page element and not on
   * the canvas
   */
  private forced: Touched | undefined;

  /**
   * A block of a palette that is a page element was tapped: it is added at the
   * end of the program.
   */
  tapPalette(blockKind: string) {
    this.actions.onTap({ kind: TouchKind.Palette, blockKind });
  }

  /**
   * A block was pressed on a palette that is a page element: from here the
   * editor follows the pointer, as if the block had been pressed on a palette
   * of its own: a drag carries it, and letting go drops it (or, without a drag,
   * adds it at the end).
   *
   * @param pointerId The pointer that is down.
   * @param blockKind The kind of block.
   * @param x The pointer's place on the page.
   * @param y The pointer's place on the page.
   */
  beginPaletteDrag(pointerId: number, blockKind: string, x: number, y: number) {
    this.forced = { kind: TouchKind.Palette, blockKind };
    this.gestures.adopt(pointerId, x, y);
  }

  /**
   * Add an empty script at the end, show it, and ready its name to be typed
   * over (the page's "+ new script" button).
   */
  addNewScript() {
    this.actions.addNewScript();
  }

  /**
   * Scroll to the block that has a problem, so that the person sees what is
   * wrong with it.
   */
  showProblem() {
    this.actions.showProblem();
  }

  /**
   * Select the block with this id and scroll to it, as if it had been tapped.
   * Does nothing if there is no such block on show.
   *
   * @param id The block's id.
   */
  selectBlock(id: string) {
    this.actions.selectBlock(id);
  }

  /** The room the blocks have: all of the canvas */
  private frame(): Frame {
    const { w, h } = this.surface.meters;
    return fullFrame(w, h);
  }

  /**
   * Lay out the workspace: the program, or the program without what is being
   * carried, or with the script that is being moved where it has been put.
   */
  private relayout() {
    const { st, host } = this;
    const g = st.gesture;
    const shown = g.kind === GestureKind.Carrying ? g.drag.programWithout : g.kind === GestureKind.MovingScript ? moveScript(g.move.programWithPlaces, g.move.scriptId, g.move.to) : this.text.preview(host.program());
    const work = workArea(this.frame());
    const key = { shown, x: work.x, y: work.y, width: work.width, mode: host.mode?.(), target: this.minTarget() };
    // a drag moves what is carried and not the blocks under it, so the layout of those is made again only when something it is made from changed
    const was = this.layoutKey;
    const same = was !== undefined && was.shown === key.shown && was.x === key.x && was.y === key.y && was.width === key.width && was.mode === key.mode && was.target === key.target;
    // a view that is scrolled all the way up stays all the way up when the top of the workspace moves (a program that opens has a header line)
    const atTop = st.scrollY <= this.minScroll() + 1e-6;
    if (!same) {
      st.layout = layoutProgram(shown, { x: work.x, y: work.y, width: work.width, measure: this.measure, mode: key.mode, metrics: metricsForTouch(key.target) });
      this.layoutKey = key;
    }
    this.setScroll(atTop ? this.minScroll() : st.scrollY);
  }

  /**
   * Ask for everything to be drawn again. The drawing is done once a frame (a
   * drag asks at every move, and several moves come in a frame), or at once by
   * `flush`.
   */
  private render() {
    this.dirty = true;
  }

  /**
   * Lay out, work out where carried blocks would land, and draw everything, if
   * anything asked for it since the last time.
   */
  private flush() {
    if (!this.dirty || this.disposed) return;
    this.dirty = false;
    this.relayout();
    retarget(this.ctx);
    draw(this.ctx);
  }

  /**
   * Scroll the workspace so that a rectangle in it is in sight, if it is not:
   * it is out of sight when it is nearer than `margin` to the top or bottom of
   * the view. When it has to move, it is put `lead` meters below the top.
   *
   * @param r The rectangle, in the workspace.
   * @param how The room to leave above and below it, and where it goes.
   */
  private reveal(r: Rect, how: RevealHow) {
    const { st } = this;
    const f = this.frame();
    if (r.y >= st.scrollY + f.top + how.margin.top && r.y + r.h <= st.scrollY + f.bottom - how.margin.bottom) return;
    this.setScroll(r.y - f.top - how.lead);
    this.render();
  }

  /**
   * Carry the view along with blocks or a script that are being carried near
   * the top or bottom edge of the workspace. It runs once a frame, and scrolls
   * by the speed for where the pointer is times the time since the last frame,
   * so it scrolls at the same speed on any device and goes on while the pointer
   * is held still. What is carried stays under the pointer, and a script that
   * is being moved follows the scroll.
   *
   * @param seconds The time since the last frame.
   */
  private edgeScrollTick(seconds: number) {
    const { st } = this;
    const g = st.gesture;
    const pointer = carryingPointer(g);
    if (!pointer) return;
    // over the trash the view stays put: going down to the trash must not scroll the blocks away from under it
    if (overTrash(pointer, this.minTarget(), this.frame())) return;
    const scrolled = edgeScrolled(st.scrollY, edgeScrollSpeed(pointer.y, this.edgeZone()), seconds, this.minScroll(), this.maxScroll());
    if (scrolled === st.scrollY) return;
    this.setScroll(scrolled);
    if (g.kind === GestureKind.MovingScript) st.gesture = movedTo(g, scriptMoveTarget(g.move, g.press, pointer, st.scrollY), pointer);
    this.render();
  }

  /**
   * The smallest size, in meters, that a thing to touch is given:
   * `MIN_TARGET_PX` pixels, at the size the screen is drawn at now.
   */
  private minTarget(): number {
    const pixelsPerMeter = this.surface.pixelsPerMeter;
    return pixelsPerMeter > 0 ? MIN_TARGET_PX / pixelsPerMeter : 0;
  }
}
