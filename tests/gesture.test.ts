import { describe, expect, test } from "vitest";
import {
  GestureKind,
  NO_GESTURE,
  PressEnd,
  ReleaseStep,
  TouchKind,
  type Drag,
  type Move,
  type Touched,
  aimedAt,
  beginCarrying,
  beginMoving,
  carriedTo,
  giveUp,
  markMoved,
  movedTo,
  carryingPointer,
  panScrollTarget,
  release,
  scrollsWorkspace,
  startPress,
  startedFrom,
  type Gesture,
} from "blockspression/src/ui/editor/gesture";
import { HitKind, layoutProgram, scriptSlots } from "blockspression/src/ui/layout";
import type { Program } from "blockspression/src/language/types";
import { box } from "./helpers/blocks";
import { oneScript } from "./helpers/script-helpers";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The states of a finger or the mouse on the editor (pressing, carrying, moving
 * a script) and the steps between them.
 */

/** A program with one script holding one block, a. */
const program = oneScript([box("a")]);
/** The program once the carried block has been taken out of it. */
const taken = oneScript([]);
/** A touch that landed on block a in the workspace. */
const onBlock: Touched = { kind: TouchKind.Work, hit: { kind: HitKind.Block, blockId: "a" } };
/** A drag carrying a box, as it is just after being picked up. */
const drag = (): Drag => ({ blocks: [box("b")], startedFrom: program, programWithout: taken, grabOffset: { dx: -0.6, dy: -0.28 }, pointer: { x: 4, y: 3 } });
/** Three scripts of a block each, and their layout. */
const three = (): Program => ["s1", "s2", "s3"].map((id, i) => ({ id, name: i === 0 ? "build" : id, blocks: [box(`${id}b`)] }));
const threeLayout = () => layoutProgram(BLOCKS, three(), { x: 1, y: 2, width: 8, measure: (t) => t.length * 0.1 });
/** A move of the first script, as it is just after it was grabbed. */
const move = (): Move => ({ scriptId: "s1", startedFrom: program, pointer: { x: 5, y: 4 } });
/** A new press on the block. */
const pressing = () => startPress(onBlock, { x: 5, y: 4 }, 0.5);
/** A press that has moved far enough to carry blocks. */
const carrying = () => beginCarrying(markMoved(pressing()), drag());
/** A press that has moved far enough to move a script. */
const moving = () => beginMoving(markMoved(pressing()), move());

describe("starting", () => {
  test("a press starts a gesture that has not moved, and replaces whatever was going", () => {
    const g = pressing();
    expect(g).toEqual({ kind: GestureKind.Pressing, press: { at: { x: 5, y: 4 }, touched: onBlock, moved: false, scrollStart: 0.5 } });
    expect(startPress(onBlock, { x: 1, y: 1 }, 0).kind).toBe(GestureKind.Pressing);
  });

  test("moving far enough marks the press as a drag, and changes nothing else", () => {
    const g = markMoved(pressing());
    expect(g.kind === GestureKind.Pressing && g.press.moved).toBe(true);
    expect(markMoved(NO_GESTURE)).toBe(NO_GESTURE);
    const c = carrying();
    expect(markMoved(c)).toBe(c);
  });

  test("only a press can turn into carrying blocks or moving a script", () => {
    expect(carrying().kind).toBe(GestureKind.Carrying);
    expect(moving().kind).toBe(GestureKind.MovingScript);
    expect(beginCarrying(NO_GESTURE, drag())).toBe(NO_GESTURE);
    const m = moving();
    expect(beginCarrying(m, drag())).toBe(m);
    const c = carrying();
    expect(beginMoving(c, move())).toBe(c);
  });
});

describe("while it goes on", () => {
  test("carried blocks follow the pointer and are aimed at where they would land", () => {
    const g = aimedAt(carriedTo(carrying(), { x: 7, y: 2 }), { newScript: true });
    expect(g.kind === GestureKind.Carrying && g.drag.pointer).toEqual({ x: 7, y: 2 });
    expect(g.kind === GestureKind.Carrying && g.drag.newScript).toBe(true);
    expect(g.kind === GestureKind.Carrying && g.drag.snap).toBeUndefined();
    // the blocks and the program they came from stay as they were
    expect(g.kind === GestureKind.Carrying && g.drag.startedFrom).toBe(program);
  });

  test("a step does not change the state it was given", () => {
    const c = carrying();
    carriedTo(c, { x: 9, y: 9 });
    expect(c.kind === GestureKind.Carrying && c.drag.pointer).toEqual({ x: 4, y: 3 });
  });

  test("pointer and aim steps leave a gesture that is not carrying alone", () => {
    for (const g of [NO_GESTURE, pressing(), moving()]) {
      expect(carriedTo(g, { x: 1, y: 1 })).toBe(g);
      expect(aimedAt(g, {})).toBe(g);
    }
  });

  test("a script that is moving would be put at the place nearest the pointer, with the scrolling counted", () => {
    const layout = threeLayout();
    const end = scriptSlots(layout, "s1").find((s) => s.index === 3)!.marker;
    // the pointer is on screen, and the workspace is scrolled a meter, so it is a meter lower in the workspace
    const g = movedTo(moving(), layout, { x: end.x, y: end.y - 1 }, 1);
    expect(g.kind === GestureKind.MovingScript && g.move.slot?.index).toBe(3);
    expect(g.kind === GestureKind.MovingScript && g.move.pointer).toEqual({ x: end.x, y: end.y - 1 });
    expect(movedTo(pressing(), layout, { x: 6, y: 7 }, 0).kind).toBe(GestureKind.Pressing);
  });

  test("the pointer of a gesture that carries something is known, for the view to scroll under it", () => {
    expect(carryingPointer(carrying())).toEqual({ x: 4, y: 3 });
    expect(carryingPointer(carriedTo(carrying(), { x: 1, y: 8 }))).toEqual({ x: 1, y: 8 });
    expect(carryingPointer(moving())).toEqual({ x: 5, y: 4 });
    expect(carryingPointer(movedTo(moving(), threeLayout(), { x: 6, y: 7 }, 0))).toEqual({ x: 6, y: 7 });
    // nothing carried, no pointer to scroll under
    expect(carryingPointer(NO_GESTURE)).toBeUndefined();
    expect(carryingPointer(pressing())).toBeUndefined();
  });
});

describe("where things are put", () => {
  test("a drag that carries nothing drags the workspace along with the pointer, and only from empty space or the workspace", () => {
    const press = { at: { x: 5, y: 4 }, touched: onBlock, moved: true, scrollStart: 2 };
    expect(panScrollTarget(press, { x: 5, y: 3 })).toBe(3);
    expect(panScrollTarget(press, { x: 5, y: 5 })).toBe(1);
    expect(scrollsWorkspace(press)).toBe(true);
    expect(scrollsWorkspace({ ...press, touched: { kind: TouchKind.Empty } })).toBe(true);
    expect(scrollsWorkspace({ ...press, touched: { kind: TouchKind.Palette, blockKind: "box" } })).toBe(false);
  });
});

describe("how a gesture ends", () => {
  test("carried blocks are put down, and a moved script is put down, by either kind of release", () => {
    for (const how of [PressEnd.PanStop, PressEnd.Up]) {
      expect(release(carrying(), how)).toEqual({ then: ReleaseStep.DropBlocks });
      expect(release(moving(), how)).toEqual({ then: ReleaseStep.DropScript });
    }
  });

  test("a press that never moved is a tap when the pointer comes up, and the end of a drag that moved nothing is not", () => {
    expect(release(pressing(), PressEnd.Up)).toEqual({ then: ReleaseStep.Tap, touched: onBlock });
    expect(release(markMoved(pressing()), PressEnd.Up)).toEqual({ then: ReleaseStep.Nothing }); // it moved, but carried nothing
    expect(release(pressing(), PressEnd.PanStop)).toEqual({ then: ReleaseStep.Nothing });
  });

  test("a release when nothing is going on does nothing: the engine reports the end of a drag and then the release", () => {
    expect(release(NO_GESTURE, PressEnd.PanStop)).toEqual({ then: ReleaseStep.Nothing });
    expect(release(NO_GESTURE, PressEnd.Up)).toEqual({ then: ReleaseStep.Nothing });
  });

  test("giving up goes back to nothing, from every state", () => {
    const states: Gesture[] = [NO_GESTURE, pressing(), carrying(), moving()];
    for (const g of states) expect(giveUp(), g.kind).toBe(NO_GESTURE);
  });
});

describe("the program a gesture started from", () => {
  test("only a gesture that took something out of the program has one: blocks, or a script", () => {
    expect(startedFrom(carrying())).toBe(program);
    expect(startedFrom(moving())).toBe(program);
    expect(startedFrom(pressing())).toBeUndefined();
    expect(startedFrom(NO_GESTURE)).toBeUndefined();
  });
});
