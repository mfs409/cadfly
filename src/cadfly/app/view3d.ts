import { stage } from "jetlag2d";
import type { Problem } from "../language/types";
import type { RunSnapshot } from "../snapshot";
import { PALETTE_W, SCREEN, STATUS_H, TOOLBAR_H, VIEW_LEFT } from "../ui/editor";
import { el } from "../ui/dom";
import type { Swing, SwingStep } from "../geometry/clearance";
import type { MeshData } from "../geometry/kernel";
import { createGizmo } from "../ui/view/gizmo";
import { JointTest, solidsShowing, whyNoJointTest } from "../ui/view/jointTest";
import { readoutText, showOverlays } from "../ui/view/show";
import { Viewer } from "../ui/view/viewer";

/**
 * The 3D view of the result: a page element laid over the right-hand part of
 * the game engine's canvas, with the readout of how big the result is, the Fit
 * button and the axes. It shows a build's result, keeps what is drawn when a
 * later build fails, and frames the model when the first shape appears.
 */

/** What the 3D view's Test menu does besides showing the result. */
export interface TestActions {
  /**
   * Sweep: turn one solid about a line through a range of angles, and measure
   * how much it overlaps the others at each.
   */
  sweep(stills: MeshData[], moving: MeshData, swing: Swing, from: number, to: number): Promise<SwingStep[]>;
  /** Are solids that overlap an earlier one marked red? */
  highlightOverlaps(): boolean;
  /** Mark them, or stop marking them (the program is built again) */
  setHighlightOverlaps(on: boolean): void;
}

/**
 * The 3D view of the result. Its methods use the view they are called on, so
 * to hand one to code that calls it on its own, wrap it: `(r, p) =>
 * view.show(r, p)`.
 */
export class View3d {
  /** The page element the 3D view is drawn in. It is placed over the right-hand part of the canvas. */
  readonly element: HTMLElement;
  /** The three.js scene that draws the shapes */
  private readonly viewer: Viewer;
  /** How big the result is, so it can be checked against what was asked for (the AI can be sure and wrong) */
  private readonly readout: HTMLElement;
  /** The Test menu's joint test, with its popup */
  private readonly jointTest: JointTest;
  /** The shapes showing now, which the Test menu looks at */
  private showing: RunSnapshot["shapes"] = [];
  /**
   * Has the view been framed around the current model? It is framed once, when
   * the first shape appears, and again after the program is replaced.
   */
  private framed = false;

  /**
   * Make the 3D view. It is added to the page, and it is placed by `place`.
   *
   * @param test What the Test menu does.
   */
  constructor(test: TestActions) {
    // the page is exactly the window: the canvas, the 3D view and the assistant's bar are all placed over it, so it never scrolls
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const holder = el("div", "position:fixed;overflow:hidden");
    this.element = holder;
    document.body.appendChild(holder);
    const viewer = new Viewer(holder);
    this.viewer = viewer;
    this.readout = el("div", "position:absolute;left:8px;top:8px;padding:4px 8px;border-radius:6px;background:rgba(20,27,45,.82);color:#e6ebf5;font:12px/1.4 monospace;pointer-events:none;white-space:pre");
    holder.appendChild(this.readout);
    /** "Fit" frames the model: it belongs with the view, next to the axes gizmo, not in the toolbar */
    const fitButton = el("button", "position:absolute;right:10px;bottom:10px;padding:5px 12px;border:1px solid #00000030;border-radius:6px;background:rgba(20,27,45,.82);color:#e6ebf5;font:13px sans-serif;cursor:pointer", "Fit");
    fitButton.title = "Frame the whole model in the view";
    fitButton.onclick = () => viewer.fitToView();
    holder.appendChild(fitButton);
    const jointTest = new JointTest({
      turn: (index, swing, degrees, red) => viewer.turnShape(index, swing, degrees, red),
      showAxis: (swing) => viewer.showAxis(swing),
      fadeExcept: (keep) => viewer.fadeExcept(keep),
      sweep: test.sweep,
    });
    this.jointTest = jointTest;
    holder.appendChild(jointTest.element);
    const buttonCss = "border:1px solid #3a4a70;border-radius:8px;background:#1d2a44;color:#d8e2f5;font:14px sans-serif;cursor:pointer;box-shadow:0 4px 14px #0008";
    /** "Test" opens a menu of ways to look at the design (none of them changes it) */
    const testButton = el("button", `position:absolute;right:66px;bottom:10px;padding:5px 12px;${buttonCss}`, "Test ▾");
    testButton.title = "Look for overlaps, or test how a joint moves (the program is not changed)";
    const testMenu = el("div", `position:absolute;right:66px;bottom:48px;padding:8px 10px;min-width:210px;display:none;${buttonCss};cursor:default`);
    const highlight = el("input");
    highlight.type = "checkbox";
    const highlightLabel = el("label", "display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer");
    highlightLabel.title = "Draw a solid red where it overlaps an earlier one. Many designs overlap on purpose, so this is off until you ask.";
    highlightLabel.append(highlight, "Highlight overlaps");
    highlight.onchange = () => test.setHighlightOverlaps(highlight.checked);
    const jointItem = el("button", "display:block;width:100%;margin-top:4px;padding:3px 6px;border:1px solid #00000030;border-radius:4px;background:#475569;color:#e6ebf5;font:14px sans-serif;text-align:left;cursor:pointer", "Test joint…");
    jointItem.onclick = () => {
      const solids = solidsShowing(this.showing);
      if (whyNoJointTest(solids) !== undefined) return;
      closeMenu();
      jointTest.open(solids);
    };
    testMenu.append(highlightLabel, jointItem);
    /** Close the menu when something else on the page is pressed. */
    const outside = (e: Event) => {
      if (!testMenu.contains(e.target as Node) && e.target !== testButton) closeMenu();
    };
    /** Hide the menu. */
    function closeMenu() {
      testMenu.style.display = "none";
      document.removeEventListener("pointerdown", outside, true);
    }
    testButton.onclick = () => {
      if (testMenu.style.display !== "none") return closeMenu();
      highlight.checked = test.highlightOverlaps();
      const why = whyNoJointTest(solidsShowing(this.showing));
      jointItem.style.opacity = why === undefined ? "1" : "0.5";
      jointItem.title = why ?? "Turn one solid about a line, and find the angles where it overlaps another (the program is not changed)";
      testMenu.style.display = "";
      document.addEventListener("pointerdown", outside, true);
    };
    holder.append(testButton, testMenu);
    createGizmo(viewer);
  }

  /**
   * Show the result of a build: the readout, the corners and faces, and the
   * shapes. A result that made no shapes because of a problem does not replace
   * the shapes on screen (a typo that makes everything fail should not blank
   * the view).
   *
   * @param result What the build gave.
   * @param problem What is wrong with the program, if anything.
   * @returns True if the shapes of the result are now on screen.
   */
  show(result: RunSnapshot, problem: Problem | undefined): boolean {
    const shown = result.shapes.length > 0 || !problem;
    if (shown) {
      const text = readoutText(result);
      this.readout.style.display = text === undefined ? "none" : "";
      if (text !== undefined) this.readout.textContent = text;
    }
    showOverlays(this.viewer, result, problem);
    if (shown) {
      // the shapes are drawn again, so a joint that was turned is back where it was
      this.jointTest.close();
      this.showing = result.shapes;
    }
    if (shown) this.viewer.setShapes(result.shapes); // a snapshot's shapes have what a ShapeDisplay needs (and an id and a name besides)
    if (result.shapes.length && !this.framed) {
      this.viewer.fitToView();
      this.framed = true;
    } else if (!result.shapes.length && !problem) {
      this.framed = false;
    }
    return shown;
  }

  /** Frame the model again when the next shape appears (the program was replaced). */
  reframe() {
    this.framed = false;
  }

  /**
   * Put the 3D view, the assistant's bar and the message box where they belong
   * over the canvas. It is to be called on every frame, since the canvas
   * follows the window.
   *
   * @param bar The assistant's bar, if there is one.
   * @param barHeight How tall the bar is now (px): more when its conversation is open.
   * @param toast The message box, if there is one.
   */
  place(bar: HTMLElement | undefined, barHeight: number, toast: HTMLElement | undefined) {
    const holder = this.element;
    const canvas = stage.renderer.pixi.canvas as HTMLCanvasElement;
    const box = canvas.getBoundingClientRect();
    const perMeter = box.width / SCREEN.w;
    const px = (v: number) => `${Math.round(v)}px`;
    const height = SCREEN.h * perMeter;
    holder.style.left = px(box.left + VIEW_LEFT * perMeter);
    // the toolbar runs across the whole top, so the 3D view starts under it
    const toolbar = TOOLBAR_H * perMeter;
    holder.style.top = px(box.top + toolbar);
    holder.style.width = px((SCREEN.w - VIEW_LEFT) * perMeter);
    // the 3D view takes the room between the toolbar and the assistant's bar along the bottom
    const status = STATUS_H * perMeter;
    holder.style.height = px(height - toolbar - status);
    if (bar) {
      // the assistant's bar runs across the whole bottom; when its conversation is open it grows upward over the rest
      bar.style.left = px(box.left);
      bar.style.width = px(box.width);
      bar.style.top = px(box.top + height - Math.max(status, barHeight));
      bar.style.height = px(Math.max(status, barHeight));
    }
    if (toast) {
      // messages about the program sit at the bottom of the workspace, above the bar
      toast.style.left = px(box.left + (PALETTE_W + 0.25) * perMeter);
      toast.style.bottom = px(window.innerHeight - (box.top + height - status) + 8);
      toast.style.maxWidth = px((VIEW_LEFT - PALETTE_W - 0.5) * perMeter);
    }
  }
}
