import { type Swing, type SwingStep, TurnAxis, turnAxisNamed } from "../../geometry/clearance";
import type { MeshData, Vec3 } from "../../geometry/kernel";
import { Mood } from "../wordlook";

/**
 * Testing a joint, as a look at a design and never a change to it: the controls
 * made here let a person pick the solid that moves and what it moves against
 * (one other solid, or everything else), say what line it turns about and
 * through what angles, and sweep it, to find the angles where it overlaps. A
 * slider then turns the part on screen, red where it overlaps. The program is
 * never touched.
 */

/** A solid showing in the view, as the test needs it. */
export interface TestShape {
  /** Its place in the list the view draws, which says which shape to turn */
  index: number;
  /**
   * What it is called, made different from the other solids' names if they are
   * the same
   */
  name: string;
  /** Its triangles */
  mesh: MeshData;
}

/** What the test asks of the page. */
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
 * What the boxes say: the line to turn about and the range of angles,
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

/** The joint test as plain data, for a page that draws its own controls */
export interface JointTestView {
  /** The solids that can move, with their places in `shapes` as values */
  shapes: { value: string; label: string }[];
  /** The value of the solid that moves */
  mover: string;
  /** What it can move against */
  others: { value: string; label: string }[];
  /** The value of what it moves against */
  against: string;
  /** The names of the axes the line can go along */
  axes: string[];
  /** The axis the line goes along */
  axis: string;
  /**
   * The boxes for where the line goes through, leaving out the one along the
   * line: the letter, its place in x, y, z, and what is typed
   */
  through: { letter: string; index: number; value: string }[];
  /** The first and the last angle, as typed */
  from: string;
  /** The last angle, as typed. */
  to: string;
  /** Can the sweep be run now? */
  canSweep: boolean;
  /** Is a sweep running? */
  running: boolean;
  /**
   * The slider that turns the part, once there is a sweep: how far it goes,
   * where it is, and what it says about that angle
   */
  slider: { max: number; at: number; label: string; overlaps: boolean } | undefined;
  /** What is said under the controls, if anything */
  status: { text: string; mood: Mood } | undefined;
}

/** What the test says about the sweep, and in what mood */
interface Status {
  /** What is said. */
  text: string;
  /** The tone it is said in. */
  mood: Mood;
}

/**
 * Where the line goes through, with the letters of the places: the boxes are in
 * this order
 */
const AXIS_LETTERS = ["x", "y", "z"];

/**
 * The joint test, which keeps what the controls say: which solid moves and what
 * it moves against, the line and the range of angles, the sweep, and where the
 * slider is, and gives it out as plain data. Its methods use the test they are
 * called on, so to hand one to code that calls it on its own, wrap it:
 * `() => jointTest.close()`.
 */
export class JointTest {
  /** The solids on show now */
  private shapes: TestShape[] = [];
  /** Is the test open? */
  private opened = false;
  /** The last sweep, while its part is turned on screen */
  private swept: { steps: SwingStep[]; swing: Swing; index: number } | undefined;
  /** Where the slider is in the sweep */
  private at = 0;
  /**
   * Which sweep is the latest, so an answer that comes late (after a change) is
   * ignored
   */
  private sweepNumber = 0;
  /** The place, in `shapes`, of the solid that moves */
  private mover = 0;
  /** What it moves against: the place of one other solid, or `everything` */
  private against = "";
  /** Which way the line goes */
  private axis: TurnAxis = TurnAxis.X;
  /** Where the line goes through (x, y, z), as typed */
  private through = ["0", "0", "0"];
  /** The first and last angle, as typed */
  private from = "-90";
  /** The last angle, as typed. */
  private to = "90";
  /** What is said under the controls */
  private status: Status = { text: "", mood: Mood.Muted };
  /** Is a sweep running? */
  private running = false;

  /**
   * Make the test.
   *
   * @param host What it asks of the page.
   * @param changed Told when what the test says has changed, so that the page
   *                shows it again.
   */
  constructor(
    private readonly host: JointTestHost,
    private readonly changed: () => void,
  ) {}

  /** Is the test open? */
  isOpen(): boolean {
    return this.opened;
  }

  /** Open the test for these solids (at least two). Does nothing for fewer. */
  open(next: TestShape[]) {
    if (next.length < 2) return;
    this.close();
    this.shapes = next;
    this.opened = true;
    this.mover = 0;
    this.axis = TurnAxis.X;
    this.from = "-90";
    this.to = "90";
    this.chooseMover(0);
  }

  /** Close the test, and put everything back where it was */
  close() {
    this.sweepNumber++;
    if (this.opened) {
      this.unturn();
      this.host.showAxis(undefined);
      this.host.fadeExcept(undefined);
    }
    this.opened = false;
    this.running = false;
    this.shapes = [];
  }

  /** Put the turned part back. */
  private unturn() {
    if (this.swept) this.host.turn(this.swept.index, this.swept.swing, 0, false);
    this.swept = undefined;
  }

  /**
   * What the other solids are, to move against: each, and everything else when
   * there are several.
   */
  private others(): { value: string; label: string }[] {
    const each = this.shapes.flatMap((s, i) => (i === this.mover ? [] : [{ value: String(i), label: s.name }]));
    return this.shapes.length > 2 ? [...each, { value: EVERYTHING_ELSE, label: "everything else" }] : each;
  }

  /** What the boxes say, or undefined if they do not say a line and a range. */
  private reading() {
    return readSweep(this.axis, [...this.through, this.from, this.to]);
  }

  /**
   * A different solid moves: what it moves against is the first of the others,
   * and the line starts in the middle of it.
   *
   * @param index The place, in the solids, of the one that moves.
   */
  chooseMover(index: number) {
    this.mover = index;
    this.against = this.others()[0].value;
    this.through = centerOf(this.shapes[index].mesh).map(String);
    this.edited();
  }

  /**
   * The choice or the line or the range changed: what was swept is out of date.
   */
  private edited() {
    this.sweepNumber++;
    this.running = false;
    this.unturn();
    this.at = 0;
    this.status = this.reading() ? { text: "", mood: Mood.Muted } : { text: "give a number for each box, with the last angle more than the first", mood: Mood.Muted };
    // show which solids are meant, and where the line is
    this.host.fadeExcept(testedAgainst(this.shapes, this.mover, this.against).plain);
    this.host.showAxis(this.reading()?.swing);
    this.changed();
  }

  /** Turn the part to the angle the slider is at. */
  private showStep() {
    const swept = this.swept;
    if (!swept) return;
    const step = swept.steps[this.at];
    this.host.turn(swept.index, swept.swing, step.angle, step.overlap > 0);
  }

  /**
   * Sweep: turn the moving solid through the range, and measure the overlap at
   * each angle. Does nothing while the boxes do not say a line and a range, or
   * while a sweep runs.
   */
  run() {
    const r = this.reading();
    if (!r || this.running) return;
    const mine = ++this.sweepNumber;
    const moving = this.mover;
    const stills = testedAgainst(this.shapes, moving, this.against).stills;
    this.running = true;
    this.status = { text: "sweeping...", mood: Mood.Muted };
    this.changed();
    this.host.sweep(stills.map((i) => this.shapes[i].mesh), this.shapes[moving].mesh, r.swing, r.from, r.to).then(
      (steps) => {
        if (mine !== this.sweepNumber) return; // something changed meanwhile
        this.swept = { steps, swing: r.swing, index: this.shapes[moving].index };
        this.running = false;
        this.at = 0;
        this.status = { text: describeSweep(steps), mood: steps.some((s) => s.overlap) ? Mood.Warning : Mood.Good };
        this.showStep();
        this.changed();
      },
      () => {
        if (mine !== this.sweepNumber) return;
        this.running = false;
        this.status = { text: "the sweep was stopped or failed", mood: Mood.Error };
        this.changed();
      },
    );
  }


  /**
   * Move against another solid, or everything else.
   *
   * @param value The place of the solid, or `everything`.
   */
  setAgainst(value: string) {
    this.against = value;
    this.edited();
  }

  /**
   * Turn about a different axis.
   *
   * @param name The axis, as the view names it. A name that is not an axis
   *             changes nothing.
   */
  setAxis(name: string) {
    this.axis = turnAxisNamed(name) ?? this.axis;
    this.edited();
  }

  /**
   * Change where the line goes through.
   *
   * @param index Which box: 0 for x, 1 for y, 2 for z.
   * @param text What is typed.
   */
  setThrough(index: number, text: string) {
    this.through[index] = text;
    this.edited();
  }

  /**
   * Change the first angle.
   *
   * @param text What is typed.
   */
  setFrom(text: string) {
    this.from = text;
    this.edited();
  }

  /**
   * Change the last angle.
   *
   * @param text What is typed.
   */
  setTo(text: string) {
    this.to = text;
    this.edited();
  }

  /**
   * Move the slider: turn the part to a step of the sweep.
   *
   * @param step Which step, from 0.
   */
  setStep(step: number) {
    if (!this.swept) return;
    this.at = Math.max(0, Math.min(this.swept.steps.length - 1, Math.round(step)));
    this.showStep();
    this.changed();
  }

  /** What the test says, as plain data, or undefined while it is closed. */
  view(): JointTestView | undefined {
    if (!this.opened) return undefined;
    const swept = this.swept;
    const step = swept?.steps[this.at];
    const thrown = Object.values(TurnAxis).findIndex((a) => a === this.axis);
    return {
      shapes: this.shapes.map((s, i) => ({ value: String(i), label: s.name })),
      mover: String(this.mover),
      others: this.others(),
      against: this.against,
      axes: Object.values(TurnAxis),
      axis: this.axis,
      through: AXIS_LETTERS.flatMap((letter, index) => (index === thrown ? [] : [{ letter, index, value: this.through[index] }])),
      from: this.from,
      to: this.to,
      canSweep: this.reading() !== undefined && !this.running,
      running: this.running,
      slider: swept && step ? { max: swept.steps.length - 1, at: this.at, label: `${step.angle}°${step.overlap ? ` overlap ${step.overlap.toFixed(1)} mm³` : ""}`, overlaps: step.overlap > 0 } : undefined,
      status: this.status.text ? { ...this.status } : undefined,
    };
  }
}
