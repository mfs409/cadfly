import { type Swing, type SwingStep, TurnAxis, turnAxisNamed } from "../../geometry/clearance";
import type { MeshData, Vec3 } from "../../geometry/kernel";
import { ACCENT, GOOD_TEXT, INK, INPUT_BG, LINE, MUTED, QUIET_BUTTON, WARNING_TEXT, ERROR_TEXT, el } from "../dom";

/**
 * Testing a joint, as a look at a design and never a change to it: the panel
 * here lets a person pick the solid that moves and what it moves against (one
 * other solid, or everything else), say what line it turns about and through
 * what angles, and sweep it, to find the angles where it overlaps. A slider
 * then turns the part on screen, red where it overlaps. The program is never
 * touched.
 */

/** A solid showing in the view, as the panel needs it. */
export interface TestShape {
  /** Its place in the list the view draws, which says which shape to turn */
  index: number;
  /** What it is called, made different from the other solids' names if they are the same */
  name: string;
  /** Its triangles */
  mesh: MeshData;
}

/** What the panel asks of the page. */
export interface JointTestHost {
  /**
   * Turn one shape (by its place in the view's list) about a line, drawn red or
   * not. An angle of 0 puts it back.
   */
  turn(index: number, swing: Swing, degrees: number, red: boolean): void;
  /** Draw the line the part turns about, or take it away (undefined) */
  showAxis(swing: Swing | undefined): void;
  /**
   * Fade every shape but these (by their places in the view's list) so the
   * ones that are meant can be seen, or show all plainly (undefined).
   */
  fadeExcept(keep: number[] | undefined): void;
  /**
   * Sweep: turn the moving solid through the range and measure its overlap with
   * the others at each angle. Rejects if the engine stops.
   */
  sweep(stills: MeshData[], moving: MeshData, swing: Swing, from: number, to: number): Promise<SwingStep[]>;
}

/**
 * The solids of what the view draws that a joint can be made of, with names
 * told apart: a flat shape, a sketch and a piece's outline are not solids, and
 * two solids with the same name are numbered (box (1), box (2)).
 *
 * @param shapes What the view draws, in order.
 */
export function solidsShowing(shapes: { name: string; mesh: MeshData; outline?: true; linesOnly?: true }[]): TestShape[] {
  const solids = shapes.flatMap((s, index) => (s.outline || s.linesOnly ? [] : [{ index, name: s.name, mesh: s.mesh }]));
  const count = (name: string) => solids.filter((s) => s.name === name).length;
  const seen = new Map<string, number>();
  return solids.map((s) => {
    if (count(s.name) === 1) return s;
    seen.set(s.name, (seen.get(s.name) ?? 0) + 1);
    return { ...s, name: `${s.name} (${seen.get(s.name)})` };
  });
}

/**
 * Why a joint cannot be tested with what is showing, or undefined if it can: it
 * needs a part that moves and something to move against.
 *
 * @param solids The solids showing (`solidsShowing`).
 */
export function whyNoJointTest(solids: TestShape[]): string | undefined {
  return solids.length >= 2 ? undefined : "Show at least two solids to test a joint: the part that moves, and what it moves against.";
}

/**
 * The middle of the box around a mesh: where the line is put to start with.
 *
 * @param mesh The solid's triangles.
 */
export function centerOf(mesh: MeshData): Vec3 {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], mesh.positions[i]);
    hi[i % 3] = Math.max(hi[i % 3], mesh.positions[i]);
  }
  return [0, 1, 2].map((k) => Math.round(((lo[k] + hi[k]) / 2) * 100) / 100) as Vec3;
}

/**
 * What to say about a sweep: where the part turns freely, and where it is
 * blocked, as stretches of angles.
 *
 * @param steps What the sweep found, in order of angle.
 */
export function describeSweep(steps: SwingStep[]): string {
  if (!steps.length) return "nothing to test";
  const from = steps[0].angle;
  const to = steps[steps.length - 1].angle;
  if (steps.every((s) => !s.overlap)) return `turns freely from ${from}° to ${to}°`;
  if (steps.every((s) => s.overlap)) return `overlaps at every angle from ${from}° to ${to}°: the parts overlap before it turns, so check where the line is`;
  /** The stretches of consecutive angles with an overlap. */
  const stretches: SwingStep[][] = [];
  for (const [i, s] of steps.entries()) {
    if (!s.overlap) continue;
    if (i > 0 && steps[i - 1].overlap) stretches[stretches.length - 1].push(s);
    else stretches.push([s]);
  }
  const say = stretches.map((r) => (r[0].angle === r[r.length - 1].angle ? `${r[0].angle}°` : `${r[0].angle}° to ${r[r.length - 1].angle}°`));
  return `blocked at ${say.join(", ")}; free elsewhere in ${from}° to ${to}°`;
}

/** What "moves against" holds for everything else */
const EVERYTHING_ELSE = "everything";

/**
 * Which solids the moving one is tested against, and which to leave plain on
 * screen: the one picked, or all the others.
 *
 * @param shapes The solids showing.
 * @param moving The place, in `shapes`, of the one that moves.
 * @param against The place of the one it is tested against, or `everything`
 *                for all the others.
 * @returns The places of the solids it is tested against, and the places of
 *          the shapes to leave plain (undefined: all of them).
 */
export function testedAgainst(shapes: TestShape[], moving: number, against: string): { stills: number[]; plain: number[] | undefined } {
  if (against === EVERYTHING_ELSE) return { stills: shapes.map((_, i) => i).filter((i) => i !== moving), plain: undefined };
  const still = Number(against);
  return { stills: [still], plain: [shapes[moving].index, shapes[still].index] };
}

/**
 * What the panel's boxes say: the line to turn about and the range of angles,
 * or undefined if they do not say one (a box is empty or not a number, or the
 * last angle is not more than the first).
 *
 * @param axis Which way the line goes.
 * @param texts What is in the boxes: the line's x, y and z, then the first
 *              angle and the last.
 */
export function readSweep(axis: TurnAxis, texts: string[]): { swing: Swing; from: number; to: number } | undefined {
  const numbers = texts.map((t) => (t.trim() === "" ? NaN : Number(t)));
  if (numbers.length !== 5 || numbers.some((n) => !Number.isFinite(n))) return undefined;
  const [x, y, z, from, to] = numbers;
  if (!(from < to)) return undefined;
  return { swing: { axis, through: [x, y, z] }, from, to };
}

/** A number box, in the panel's style */
function numberBox(value: string, width: number): HTMLInputElement {
  const box = el("input", `width:${width}px;padding:3px 6px;border:1px solid ${LINE};border-radius:5px;background:${INPUT_BG};color:${INK};font:14px sans-serif`);
  box.type = "number";
  box.step = "any";
  box.value = value;
  return box;
}

/** A drop-down list, in the panel's style */
function dropDown(): HTMLSelectElement {
  return el("select", `max-width:200px;padding:3px;border:1px solid ${LINE};border-radius:5px;background:${INPUT_BG};color:${INK};font:14px sans-serif`);
}

/** A small button, in the panel's style */
function smallButton(label: string, color = QUIET_BUTTON): HTMLButtonElement {
  return el("button", `padding:3px 12px;border:1px solid #00000030;border-radius:5px;background:${color};color:${INK};cursor:pointer;font:14px sans-serif`, label);
}

/**
 * The joint test panel, hidden until `open`. Its methods use the panel they
 * are called on, so to hand one to code that calls it on its own, wrap it:
 * `() => jointTest.close()`.
 */
export class JointTest {
  /** The page element to put over the view */
  readonly element: HTMLElement;
  /** The solids on show now */
  private shapes: TestShape[] = [];
  /** The last sweep, while its part is turned on screen */
  private swept: { steps: SwingStep[]; swing: Swing; index: number } | undefined;
  /** Which sweep is the latest, so an answer that comes late (after a change) is ignored */
  private sweepNumber = 0;
  /** Is the panel open? */
  private isOpen = false;

  /**
   * Make the panel.
   *
   * @param host What it asks of the page.
   */
  constructor(private readonly host: JointTestHost) {
    this.element = el("div", `position:absolute;left:10px;bottom:10px;z-index:6;box-sizing:border-box;width:400px;max-width:calc(100% - 20px);padding:10px 12px;border-radius:8px;background:#1d2a44;border:1px solid #3a4a70;box-shadow:0 4px 14px #0008;color:#d8e2f5;font:14px/1.4 sans-serif;display:none`);
  }

  /** Open the panel for these solids (at least two). Does nothing for fewer. */
  open(next: TestShape[]) {
    if (next.length < 2) return;
    this.close();
    this.shapes = next;
    this.isOpen = true;
    this.draw();
  }

  /** Close the panel, and put everything back where it was */
  close() {
    this.sweepNumber++;
    if (this.isOpen) {
      this.unturn();
      this.host.showAxis(undefined);
      this.host.fadeExcept(undefined);
    }
    this.isOpen = false;
    this.element.style.display = "none";
    this.element.replaceChildren();
    this.shapes = [];
  }

  /** Put the turned part back. */
  private unturn() {
    if (this.swept) this.host.turn(this.swept.index, this.swept.swing, 0, false);
    this.swept = undefined;
  }

  /** Draw the panel for the solids. */
  private draw() {
    const { host, element } = this;
    element.style.display = "";
    element.replaceChildren();
    const title = el("div", "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px");
    title.appendChild(el("b", "", "Test a joint"));
    const close = smallButton("×");
    close.title = "Close, and put the part back";
    close.onclick = () => this.close();
    title.appendChild(close);

    const mover = dropDown();
    this.shapes.forEach((s, i) => mover.appendChild(new Option(s.name, String(i))));
    const other = dropDown();
    const axisChoice = dropDown();
    for (const a of Object.values(TurnAxis)) axisChoice.appendChild(new Option(a, a));
    const through = [numberBox("0", 64), numberBox("0", 64), numberBox("0", 64)];
    /** Each "through" box with its letter. The one along the line turns is hidden: it says nothing about where the line is. */
    const throughLabeled = through.map((b, i) => {
      const w = el("span", "display:inline-flex;align-items:center;gap:4px");
      w.append(el("span", `color:${MUTED}`, "xyz"[i]), b);
      return w;
    });
    const showThrough = () => throughLabeled.forEach((w, i) => (w.style.display = i === Object.values(TurnAxis).findIndex((a) => a === axisChoice.value) ? "none" : "inline-flex"));
    const from = numberBox("-90", 64);
    const to = numberBox("90", 64);
    const run = smallButton("Sweep", ACCENT);
    const result = el("div", `margin-top:6px;color:${MUTED}`);
    const sliderRow = el("div", "display:none;align-items:center;gap:8px;margin-top:6px");
    const slider = el("input", `flex:1;accent-color:${ACCENT}`);
    slider.type = "range";
    slider.step = "1";
    const where = el("span", "min-width:130px;text-align:right");
    sliderRow.append(slider, where);

    /** The place, in the solids, of the one that moves. */
    const moving = () => Number(mover.value);
    /** Fill "moves against" with everything but the mover, and everything else. */
    const fillOther = () => {
      other.replaceChildren();
      this.shapes.forEach((s, i) => i !== moving() && other.appendChild(new Option(s.name, String(i))));
      if (this.shapes.length > 2) other.appendChild(new Option("everything else", EVERYTHING_ELSE));
    };

    /** What the boxes say, or undefined if they do not say a line and a range. */
    const reading = () => {
      const axis = turnAxisNamed(axisChoice.value);
      return axis && readSweep(axis, [...through, from, to].map((b) => b.value));
    };

    /** Show which solids are meant, and where the line is. */
    const showChoice = () => {
      host.fadeExcept(testedAgainst(this.shapes, moving(), other.value).plain);
      host.showAxis(reading()?.swing);
    };

    /** The choice or the line or the range changed: what was swept is out of date. */
    const changed = () => {
      this.sweepNumber++;
      this.unturn();
      sliderRow.style.display = "none";
      result.style.color = MUTED;
      const r = reading();
      run.disabled = !r;
      result.textContent = r ? "" : "give a number for each box, with the last angle more than the first";
      showChoice();
    };

    /** A different part moves: the line starts in the middle of it. */
    const moverChanged = () => {
      fillOther();
      const c = centerOf(this.shapes[moving()].mesh);
      through.forEach((b, i) => (b.value = String(c[i])));
      changed();
    };
    mover.onchange = moverChanged;
    other.onchange = changed;
    axisChoice.onchange = () => {
      showThrough();
      changed();
    };
    for (const b of [...through, from, to]) b.oninput = changed;

    /** Turn the part to the angle the slider is at, and say what is found there. */
    const showStep = () => {
      const step = this.swept!.steps[Number(slider.value)];
      where.textContent = `${step.angle}°${step.overlap ? ` overlap ${step.overlap.toFixed(1)} mm³` : ""}`;
      where.style.color = step.overlap ? ERROR_TEXT : GOOD_TEXT;
      host.turn(this.swept!.index, this.swept!.swing, step.angle, step.overlap > 0);
    };
    slider.oninput = showStep;

    run.onclick = () => {
      const r = reading();
      if (!r) return;
      const mine = ++this.sweepNumber;
      const mover = moving();
      const stills = testedAgainst(this.shapes, mover, other.value).stills;
      run.disabled = true;
      result.style.color = MUTED;
      result.textContent = "sweeping...";
      host.sweep(stills.map((i) => this.shapes[i].mesh), this.shapes[mover].mesh, r.swing, r.from, r.to).then(
        (steps) => {
          if (mine !== this.sweepNumber) return; // something changed meanwhile
          this.swept = { steps, swing: r.swing, index: this.shapes[mover].index };
          run.disabled = false;
          result.style.color = steps.some((s) => s.overlap) ? WARNING_TEXT : GOOD_TEXT;
          result.textContent = describeSweep(steps);
          slider.min = "0";
          slider.max = String(steps.length - 1);
          slider.value = "0";
          sliderRow.style.display = "flex";
          showStep();
        },
        () => {
          if (mine !== this.sweepNumber) return;
          run.disabled = false;
          result.style.color = ERROR_TEXT;
          result.textContent = "the sweep was stopped or failed";
        },
      );
    };

    const row = (...parts: (string | HTMLElement)[]) => {
      const r = el("div", "display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:5px 0");
      for (const p of parts) r.appendChild(typeof p === "string" ? el("span", `color:${MUTED}`, p) : p);
      return r;
    };
    element.append(title, row("moves", mover), row("against", other), row("turns about the", axisChoice, "axis"), row("through", ...throughLabeled), row("from", from, "° to", to, "°", run), sliderRow, result);
    showThrough();
    moverChanged();
  }
}
