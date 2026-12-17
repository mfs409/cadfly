import type { Problem } from "blockspression/src/language/types";
import type { RunSnapshot } from "../snapshot";
import { el } from "blockspression/src/ui/dom";
import type { Swing, SwingStep } from "../geometry/clearance";
import type { MeshData } from "../geometry/kernel";
import { createGizmo } from "../ui/view/gizmo";
import { JointTest, type JointTestView, solidsShowing, whyNoJointTest } from "../ui/view/jointTest";
import { fitMessage } from "../ui/view/fit";
import { readoutLine, readoutText, showOverlays } from "../ui/view/show";
import type { ViewColors } from "../ui/view/colors";
import { Viewer } from "../ui/view/viewer";

/**
 * The 3D view of the result: a page element that fills the element the page
 * gave it, with the axes. It shows a build's
 * result, keeps what is drawn when a later build fails, and frames the
 * model when the first shape appears.
 */

/** What the 3D view needs from the page it is in. */
export interface View3dHost {
  /**
   * Sweep: turn one solid about a line through a range of angles, and measure
   * how much it overlaps the others at each.
   */
  sweep(stills: MeshData[], moving: MeshData, swing: Swing, from: number, to: number): Promise<SwingStep[]>;
  /** Say something to the person (that Fit changed nothing, say). */
  say(message: string): void;
  /**
   * What the view shows changed (the Test panel opened or closed): look again.
   */
  changed(): void;
  /**
   * A shape in the view was tapped.
   *
   * @param blockId The id of the top-level block that made it.
   */
  shapeTapped(blockId: string): void;
}

/** What the Test panel says, as plain data for a page that draws its own */
export interface TestView {
  /** Is the Test panel open? */
  open: boolean;
  /** What the build found overlapping, one line each */
  clashes: string[];
  /** Why a joint cannot be tested now, or undefined if it can */
  whyNoJointTest: string | undefined;
  /** The joint test while it is open */
  joint: JointTestView | undefined;
}

/**
 * The 3D view of the result. Its methods use the view they are called on, so
 * to hand one to code that calls it on its own, wrap it: `(r, p) =>
 * view.show(r, p)`.
 */
export class View3d {
  /** The element the view and its buttons are drawn in */
  private readonly holder: HTMLElement;
  /** The three.js scene that draws the shapes */
  private readonly viewer: Viewer;
  /**
   * How big the result is, so it can be checked against what was asked for (the
   * AI can be sure and wrong)
   */
  private readoutNow: { line: string; clashes: string[] } | undefined;
  /** The Test panel's joint test */
  private readonly jointTest: JointTest;
  /** Is the Test panel open? */
  private testOpen = false;
  /** The shapes showing now, which the Test panel looks at */
  private showing: RunSnapshot["shapes"] = [];
  /**
   * Has the view been framed around the current model? It is framed once, when
   * the first shape appears, and again after the program is replaced.
   */
  private framed = false;

  /**
   * Make the 3D view. It fills an element of the page, which the page lays out.
   *
   * @param host What it needs from the page.
   * @param parent The element of the page to fill.
   * @param colors The colors the view is drawn with.
   */
  constructor(private readonly host: View3dHost, parent: HTMLElement, colors: ViewColors) {
    const holder = this.holder = el("div", "position:absolute;inset:0;overflow:hidden");
    parent.appendChild(holder);
    const viewer = new Viewer(holder, colors);
    this.viewer = viewer;
    viewer.onShapeTap((index) => {
      const id = index === undefined ? undefined : this.showing[index]?.id;
      if (id !== undefined) host.shapeTapped(id);
    });
    const jointTest = new JointTest(
      {
        turn: (index, swing, degrees, red) => viewer.turnShape(index, swing, degrees, red),
        showAxis: (swing) => viewer.showAxis(swing),
        fadeExcept: (keep) => viewer.fadeExcept(keep),
        sweep: host.sweep,
      },
      () => host.changed(),
    );
    this.jointTest = jointTest;
    createGizmo(viewer);
  }

  /**
   * What the bar along the bottom says about the result: one line, or undefined
   * when there is nothing to measure
   */
  readout(): string | undefined {
    return this.readoutNow?.line;
  }

  /**
   * Show what a proposed change would build, faint over the model, or take it
   * away.
   *
   * @param result What the proposal builds, or `undefined` for none.
   */
  showGhost(result: RunSnapshot | undefined) {
    this.viewer.setGhost(result?.shapes);
  }

  /**
   * Frame the whole model, and say so if that changed nothing the person can
   * see.
   */
  fit() {
    const message = fitMessage(this.viewer.fitToView());
    if (message) this.host.say(message);
  }

  /**
   * The Test button: open the Test panel, or take away the panel that is
   * showing (and, with it, the joint test).
   */
  toggleTest() {
    if (this.testOpen) this.closeTest();
    else {
      this.testOpen = true;
      this.host.changed();
    }
  }

  /** Take away the Test panel, and put back what the joint test turned. */
  closeTest() {
    this.jointTest.close();
    this.testOpen = false;
    this.host.changed();
  }

  /**
   * Open the joint test for the solids showing, if there are enough of them.
   */
  openJointTest() {
    const solids = solidsShowing(this.showing);
    if (whyNoJointTest(solids) !== undefined) return;
    this.jointTest.open(solids);
  }

  /** The joint test, for the page to work its controls. */
  get joint(): JointTest {
    return this.jointTest;
  }

  /** What the Test panel says now. */
  testView(): TestView {
    return { open: this.testOpen, clashes: this.readoutNow?.clashes.map((c) => c.trim()) ?? [], whyNoJointTest: whyNoJointTest(solidsShowing(this.showing)), joint: this.jointTest.view() };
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
      this.readoutNow = readoutLine(readoutText(result));
    }
    showOverlays(this.viewer, result, problem);
    if (shown) {
      // the shapes are drawn again, so a joint that was turned is back where it was, and its panel has nothing to say
      if (this.jointTest.isOpen()) this.closeTest();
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

  /**
   * Frame the model again when the next shape appears (the program was
   * replaced).
   */
  reframe() {
    this.framed = false;
  }

  /** Release the 3D view's renderer and take it away, for good. */
  dispose() {
    this.viewer.dispose();
    this.holder.remove();
  }
}
