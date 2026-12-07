import type { Block, Point, Program } from "../../language/types";
import { type DropPoint, type Hit, type ProgramLayout, type ScriptSlot, nearestSlot } from "../layout";
import type { DropPlan } from "../rules";
import type { ChipAction } from "./chip";

/**
 * What a touch can land on, and what a finger or the mouse is doing, as one
 * value and the steps between values. There is only ever one gesture, so there
 * is only one state: nothing going on, a press that has not yet become a drag,
 * blocks being carried, or a script being moved. Every step is a function that
 * takes a state and gives the next one, so the rules of a gesture can be
 * checked without a screen, and a gesture that is given up leaves nothing
 * behind.
 */

/** What a touch can land on. */
export enum TouchKind {
  /** A block of the palette */
  Palette = "palette",
  /** Something in the workspace */
  Work = "work",
  /** A button of the bar over the selected block */
  Chip = "chip",
  /** Nothing */
  Empty = "empty",
}

/** What a touch landed on. */
export type Touched = { kind: TouchKind.Palette; blockKind: string } | { kind: TouchKind.Work; hit: Hit } | { kind: TouchKind.Chip; action: ChipAction; blockId: string } | { kind: TouchKind.Empty };

/** A finger (or the mouse) that is down */
export interface Press {
  /** Where it went down */
  at: Point;
  /** What it went down on */
  touched: Touched;
  /** Has it moved far enough to be a drag? */
  moved: boolean;
  /**
   * How far the workspace was scrolled when it went down: a drag that scrolls
   * is measured from there
   */
  scrollStart: number;
}

/** Blocks being carried */
export interface Drag {
  /** The blocks being carried, in order. */
  blocks: Block[];
  /**
   * The program the blocks started from, as the host had it. If the host's
   * program is no longer this one when the blocks are dropped, they would be
   * put back over a program that has changed, so the drag is given up.
   */
  startedFrom: Program;
  /** The program without the blocks: what they are being dragged over */
  programWithout: Program;
  /** Where the top left of the blocks is, relative to the pointer */
  grabOffset: { dx: number; dy: number };
  /** Where the pointer is */
  pointer: Point;
  /** The drop point the blocks would snap to if they were dropped now */
  snap?: DropPoint;
  /**
   * Dropped here they would start a new script, at this place in the workspace
   * (not near anything to join)
   */
  newScriptAt?: Point;
}

/**
 * A script being moved by its header: where in the order of the scripts it
 * would be put if it were put down now
 */
export interface Move {
  /** The id of the script */
  scriptId: string;
  /**
   * The program the move started from, as the host had it: if the host's
   * program is no longer this one when the script is put down, the move is
   * given up
   */
  startedFrom: Program;
  /**
   * Where it would be put down now: none while it is nowhere near a place
   * that would change anything.
   */
  slot?: ScriptSlot;
  /**
   * Where the pointer is: the workspace can scroll under a pointer that is held
   * still, which changes where the script would be put
   */
  pointer: Point;
}

/** What the finger or the mouse is doing */
export enum GestureKind {
  /** Nothing */
  None = "none",
  /** Down, and not yet moved far enough to be a drag */
  Pressing = "pressing",
  /** Carrying blocks */
  Carrying = "carrying",
  /** Moving a script by its header */
  MovingScript = "movingScript",
}

/** The gesture in progress */
export type Gesture =
  | { kind: GestureKind.None }
  | { kind: GestureKind.Pressing; press: Press }
  | { kind: GestureKind.Carrying; press: Press; drag: Drag }
  | { kind: GestureKind.MovingScript; press: Press; move: Move };

/** What a release is to do */
export enum ReleaseStep {
  /** Put down the carried blocks */
  DropBlocks = "dropBlocks",
  /** Put down the script that was being moved */
  DropScript = "dropScript",
  /** Answer a tap */
  Tap = "tap",
  /** Nothing */
  Nothing = "nothing",
}

/**
 * What a release is to do, and what it takes: put down blocks, put down a
 * script, answer a tap, or nothing
 */
export type Release = { then: ReleaseStep.DropBlocks } | { then: ReleaseStep.DropScript } | { then: ReleaseStep.Tap; touched: Touched } | { then: ReleaseStep.Nothing };

/** How a press ended */
export enum PressEnd {
  /** The end of a drag */
  PanStop = "panStop",
  /** The pointer coming up without ever having been a drag */
  Up = "up",
}

/**
 * No gesture: the state at the start, after one ends, and after one is given
 * up
 */
export const NO_GESTURE: Gesture = { kind: GestureKind.None };

/**
 * A finger or the mouse went down. Whatever gesture was going is replaced:
 * a press that comes while an earlier gesture is still going means that
 * gesture's release was lost (the browser took the touch, say).
 *
 * @param touched What it went down on.
 * @param at Where it went down.
 * @param scrollStart How far the workspace is scrolled.
 */
export function startPress(touched: Touched, at: Point, scrollStart: number): Gesture {
  return { kind: GestureKind.Pressing, press: { at, touched, moved: false, scrollStart } };
}

/**
 * The pointer moved far enough to be a drag: a press is no longer a tap. Other
 * states are unchanged.
 *
 * @param g The gesture now.
 */
export function markMoved(g: Gesture): Gesture {
  return g.kind === GestureKind.Pressing ? { kind: GestureKind.Pressing, press: { ...g.press, moved: true } } : g;
}

/**
 * Blocks have been picked up. Only a press can turn into this; any other state
 * is unchanged.
 *
 * @param g The gesture now.
 * @param drag The blocks being carried.
 */
export function beginCarrying(g: Gesture, drag: Drag): Gesture {
  return g.kind === GestureKind.Pressing ? { kind: GestureKind.Carrying, press: g.press, drag } : g;
}

/**
 * A script has been picked up by its header. Only a press can turn into this;
 * any other state is unchanged.
 *
 * @param g The gesture now.
 * @param move The script being moved.
 */
export function beginMoving(g: Gesture, move: Move): Gesture {
  return g.kind === GestureKind.Pressing ? { kind: GestureKind.MovingScript, press: g.press, move } : g;
}

/**
 * Carried blocks follow the pointer. Other states are unchanged.
 *
 * @param g The gesture now.
 * @param pointer Where the pointer is.
 */
export function carriedTo(g: Gesture, pointer: Point): Gesture {
  return g.kind === GestureKind.Carrying ? { ...g, drag: { ...g.drag, pointer } } : g;
}

/**
 * Carried blocks are aimed at where they would land if they were dropped now.
 * Other states are unchanged.
 *
 * @param g The gesture now.
 * @param plan Where they would land.
 */
export function aimedAt(g: Gesture, plan: DropPlan): Gesture {
  return g.kind === GestureKind.Carrying ? { ...g, drag: { ...g.drag, snap: plan.snap, newScriptAt: plan.newScriptAt } } : g;
}

/**
 * A script being moved has the pointer at a new place, so it would be put down
 * at another place in the order. Other states are unchanged.
 *
 * @param g The gesture now.
 * @param layout The layout of the program.
 * @param pointer Where the pointer is.
 * @param scrollY How far the workspace is scrolled now.
 */
export function movedTo(g: Gesture, layout: ProgramLayout, pointer: Point, scrollY: number): Gesture {
  if (g.kind !== GestureKind.MovingScript) return g;
  const slot = nearestSlot(layout, g.move.scriptId, { x: pointer.x, y: pointer.y + scrollY });
  return { ...g, move: { ...g.move, slot, pointer } };
}

/**
 * Where the pointer is, for a gesture that carries something (blocks or a
 * script): the workspace scrolls when it is near an edge, even if the pointer
 * is held still.
 *
 * @param g The gesture now.
 * @returns The pointer, or undefined when nothing is being carried.
 */
export function carryingPointer(g: Gesture): Point | undefined {
  return g.kind === GestureKind.Carrying ? g.drag.pointer : g.kind === GestureKind.MovingScript ? g.move.pointer : undefined;
}

/**
 * The program the gesture started from, if it took something out of it (blocks
 * or a script): what it must be dropped onto, unchanged.
 *
 * @param g The gesture now.
 */
export function startedFrom(g: Gesture): Program | undefined {
  return g.kind === GestureKind.Carrying ? g.drag.startedFrom : g.kind === GestureKind.MovingScript ? g.move.startedFrom : undefined;
}

/**
 * The gesture is given up: what was carried goes back where it was, a script
 * that was being moved stays in its place in the order, and nothing changes.
 */
export function giveUp(): Gesture {
  return NO_GESTURE;
}

/**
 * The gesture ended, and what it leaves to be done. The state afterwards is
 * always `NO_GESTURE`. A press that ends as the end of a drag never answers a
 * tap, even if it had not picked anything up.
 *
 * @param g The gesture now.
 * @param how The end of a drag, or the pointer coming up without one.
 */
export function release(g: Gesture, how: PressEnd): Release {
  if (g.kind === GestureKind.MovingScript) return { then: ReleaseStep.DropScript };
  if (g.kind === GestureKind.Carrying) return { then: ReleaseStep.DropBlocks };
  if (how === PressEnd.Up && g.kind === GestureKind.Pressing && !g.press.moved) return { then: ReleaseStep.Tap, touched: g.press.touched };
  return { then: ReleaseStep.Nothing };
}

/**
 * How far the workspace is scrolled when a drag that carries nothing moves the
 * pointer: the pointer drags the workspace along with it.
 *
 * @param press The press the drag began with.
 * @param p Where the pointer is.
 */
export function panScrollTarget(press: Press, p: Point): number {
  return press.scrollStart - (p.y - press.at.y);
}

/**
 * Does a drag that carries nothing scroll the workspace? Only a drag that began
 * on empty space or on the workspace does.
 *
 * @param press The press the drag began with.
 */
export function scrollsWorkspace(press: Press): boolean {
  return press.touched.kind === TouchKind.Empty || press.touched.kind === TouchKind.Work;
}
