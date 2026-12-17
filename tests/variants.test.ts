import { describe, expect, test } from "vitest";
import { dropBlocks, takeOutOfHolder } from "blockspression/src/language/edit";
import { validateProgram } from "blockspression/src/language/format";
import { blocksToWrap, canHold, canHoldInScript, findBlock } from "blockspression/src/language/program";
import type { Block } from "blockspression/src/language/types";
import { PartKind, acceptingPoints, layoutProgram } from "blockspression/src/ui/layout";
import { dropPlanAmong, formsOf } from "blockspression/src/ui/rules";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { baseKind } from "../src/cadfly/cad/flow";
import { blk, oneScript } from "./helpers/slotBlocks";

/**
 * A `set`, `repeat` or `if` is a different block type among shapes, among the
 * points of a polygon, and among vertices, so that every slot lists exactly what
 * it takes. These are the rules that follow: what may go where, how the blocks
 * are dropped, wrapped and numbered, and how a palette entry or a block taken
 * out picks the type that fits where it lands.
 */

/** A point of a polygon */
const pt = (id: string, u: string, v: string) => blk(id, "point", { u, v });
/** A corner of a solid or a sweep's path */
const vx = (id: string, x: string, y: string, z: string) => blk(id, "vertex", { x, y, z });
/** A repeat of the given type, `times` passes, counting with `i` */
const rep = (id: string, kind: string, times: string, inner: Block[]) => blk(id, kind, { times, counter: "i" }, inner);
/** A polygon extruded 5 high */
const slab = (polygon: Block) => blk("e", "extrude", { height: "5" }, [polygon]);
/** The ids of blocks */
const ids = (blocks: Block[]) => blocks.map((b) => b.id);
/** What a slot of a block holds, as ids */
const slot = (block: Block, id: string) => ids(block.slots![id]);

describe("the table's command behind a block type", () => {
  test("a set, repeat or if among points or vertices is the same command as among shapes, and every other kind is its own", () => {
    for (const kind of ["set", "repeat", "if"]) {
      expect(baseKind(kind)).toBe(kind);
      expect(baseKind(`${kind}Point`)).toBe(kind);
      expect(baseKind(`${kind}Vertex`)).toBe(kind);
    }
    expect(baseKind("point")).toBe("point");
    expect(baseKind("vertex")).toBe("vertex");
    expect(baseKind("box")).toBe("box");
  });
});

describe("what may go where among points", () => {
  test("a polygon takes points and the point forms of set, repeat and if, and nothing else", () => {
    for (const kind of ["point", "setPoint", "repeatPoint", "ifPoint"]) expect(CAD_BLOCKS.accepts("polygon", "points", kind), kind).toBe(true);
    for (const kind of ["set", "repeat", "if", "rectangle", "box", "vertex"]) expect(CAD_BLOCKS.accepts("polygon", "points", kind), kind).toBe(false);
  });

  test("a repeat of points takes the same, and a repeat of shapes takes shapes", () => {
    for (const kind of ["point", "setPoint", "repeatPoint", "ifPoint"]) expect(CAD_BLOCKS.accepts("repeatPoint", "do", kind), kind).toBe(true);
    for (const kind of ["rectangle", "box", "vertex", "circle", "union", "repeat"]) expect(CAD_BLOCKS.accepts("repeatPoint", "do", kind), kind).toBe(false);
    for (const kind of ["box", "set", "repeat", "if", "use", "extrude"]) expect(CAD_BLOCKS.accepts("repeat", "do", kind), kind).toBe(true);
    for (const kind of ["point", "vertex", "repeatPoint", "setVertex"]) expect(CAD_BLOCKS.accepts("repeat", "do", kind), kind).toBe(false);
  });

  test("an if has a then and an else, and both take what the if takes", () => {
    expect(CAD_BLOCKS.slotsOf("ifPoint").map((s) => s.id)).toEqual(["then", "else"]);
    for (const id of ["then", "else"]) {
      expect(CAD_BLOCKS.accepts("ifPoint", id, "point")).toBe(true);
      expect(CAD_BLOCKS.accepts("ifPoint", id, "box")).toBe(false);
    }
  });

  test("a solid's vertices and a sweep's path take vertices and the vertex forms, and a repeat of vertices nothing else", () => {
    for (const [parent, id] of [["solid", "vertices"], ["sweep", "path"]]) {
      for (const kind of ["vertex", "setVertex", "repeatVertex", "ifVertex"]) expect(CAD_BLOCKS.accepts(parent, id, kind), `${parent}: ${kind}`).toBe(true);
      for (const kind of ["point", "repeatPoint", "box"]) expect(CAD_BLOCKS.accepts(parent, id, kind), `${parent}: ${kind}`).toBe(false);
    }
    expect(CAD_BLOCKS.accepts("repeatVertex", "do", "vertex")).toBe(true);
    expect(CAD_BLOCKS.accepts("repeatVertex", "do", "point")).toBe(false);
    expect(CAD_BLOCKS.accepts("repeatVertex", "do", "box")).toBe(false);
  });

  test("a sweep carries a flat shape in a slot of its own, where a repeat of shapes may be", () => {
    expect(CAD_BLOCKS.accepts("sweep", "shape", "circle")).toBe(true);
    expect(CAD_BLOCKS.accepts("sweep", "shape", "repeat")).toBe(true);
    expect(CAD_BLOCKS.accepts("sweep", "shape", "vertex")).toBe(false);
  });

  test("everywhere else a repeat holds what it always did", () => {
    expect(CAD_BLOCKS.accepts("repeat", "do", "box")).toBe(true);
    expect(CAD_BLOCKS.accepts("repeat", "do", "point")).toBe(false);
    expect(CAD_BLOCKS.accepts("extrude", "inside", "polygon")).toBe(true);
    expect(CAD_BLOCKS.accepts("polygon", "points", "point")).toBe(true);
  });
});

describe("the loader and what fits a place", () => {
  test("the loader accepts the point forms among the points, and the vertex forms among vertices", () => {
    const polygon = blk("p", "polygon", {}, [pt("a", "0", "0"), rep("r", "repeatPoint", "3", [blk("s", "setPoint", { name: "a", value: "i" }), blk("f", "ifPoint", { condition: "true" }, [pt("b", "i", "0")])])]);
    expect(() => validateProgram(CAD_BLOCKS, oneScript([slab(polygon)]))).not.toThrow();
    const solid = blk("sd", "solid", {}, [rep("r", "repeatVertex", "4", [vx("a", "i", "0", "0")])]);
    expect(() => validateProgram(CAD_BLOCKS, oneScript([{ ...solid, slots: { vertices: [rep("r", "repeatVertex", "4", [vx("a", "i", "0", "0")])], faces: [] } }]))).not.toThrow();
  });

  test("the loader refuses shapes in a repeat of points, points in a repeat of shapes, and a repeat of points in a script", () => {
    const shapeInRepeat = blk("p", "polygon", {}, [rep("r", "repeatPoint", "3", [])]);
    shapeInRepeat.slots!.points[0].slots!.do = [blk("bx", "box", {})];
    expect(() => validateProgram(CAD_BLOCKS, oneScript([slab(shapeInRepeat)]))).toThrow(/box block cannot go in the do of a repeatPoint block/);
    const pointInShapes = rep("r", "repeat", "3", []);
    pointInShapes.slots!.do = [pt("a", "0", "0")];
    expect(() => validateProgram(CAD_BLOCKS, oneScript([pointInShapes]))).toThrow(/point block cannot go in the do of a repeat block/);
    expect(() => validateProgram(CAD_BLOCKS, oneScript([rep("r", "repeatPoint", "3", [pt("a", "0", "0")])]))).toThrow(/belongs inside another block/);
  });

  test("a repeat of points fits among points and nowhere else, and a repeat of shapes the other way round", () => {
    const points = rep("r", "repeatPoint", "3", [pt("a", "0", "0")]);
    expect(canHold(CAD_BLOCKS, [points], "polygon", "points")).toBe(true);
    expect(canHold(CAD_BLOCKS, [points], "extrude", "inside")).toBe(false);
    expect(canHoldInScript(CAD_BLOCKS, [points], { id: "s1", name: "build", blocks: [] })).toBe(false);
    const shapes = rep("r", "repeat", "3", [blk("bx", "box", {})]);
    expect(canHold(CAD_BLOCKS, [shapes], "extrude", "inside")).toBe(true);
    expect(canHold(CAD_BLOCKS, [shapes], "polygon", "points")).toBe(false);
  });

  test("what is deeper counts: a repeat inside a repeat, and an if with an else", () => {
    const deep = rep("r", "repeatPoint", "2", [rep("q", "repeatPoint", "2", [pt("a", "0", "0")])]);
    expect(canHold(CAD_BLOCKS, [deep], "polygon", "points")).toBe(true);
    const wrong = rep("r", "repeatPoint", "2", []);
    wrong.slots!.do = [rep("q", "repeat", "2", [])];
    expect(canHold(CAD_BLOCKS, [wrong], "polygon", "points")).toBe(false);
    const withElse = blk("f", "ifPoint", { condition: "true" }, [pt("a", "0", "0")]);
    withElse.slots!.else = [pt("b", "1", "0")];
    expect(canHold(CAD_BLOCKS, [withElse], "polygon", "points")).toBe(true);
    withElse.slots!.else = [blk("bx", "box", {})];
    expect(canHold(CAD_BLOCKS, [withElse], "polygon", "points")).toBe(false);
  });
});

describe("dropping, wrapping and taking out blocks among points", () => {
  const polygon = () => blk("p", "polygon", {}, [pt("a", "0", "0"), pt("b", "10", "0"), pt("c", "0", "10")]);
  const program = () => oneScript([slab(polygon())]);
  const at = (index: number) => ({ parentId: "p", slotId: "points", index });

  test("a repeat dropped among the points wraps the points after it", () => {
    const wrapped = blocksToWrap(CAD_BLOCKS, program(), at(1), [rep("r", "repeatPoint", "3", [])]);
    expect(ids(wrapped)).toEqual(["b", "c"]);
    const after = dropBlocks(CAD_BLOCKS, program(), at(1), [rep("r", "repeatPoint", "3", [])]);
    const holder = findBlock(after, "r")!;
    expect(holder.parent?.id).toBe("p");
    expect(holder.slotId).toBe("points");
    expect(slot(holder.block, "do")).toEqual(["b", "c"]);
    expect(slot(findBlock(after, "p")!.block, "points")).toEqual(["a", "r"]);
  });

  test("a repeat of shapes wraps the shapes after it, and a polygon does not (it holds points, not shapes)", () => {
    const shapes = oneScript([blk("e", "extrude", { height: "5" }, [blk("x", "rectangle", {}), blk("y", "circle", {})])]);
    expect(ids(blocksToWrap(CAD_BLOCKS, shapes, { parentId: "e", slotId: "inside", index: 0 }, [rep("r", "repeat", "3", [])]))).toEqual(["x", "y"]);
    expect(blocksToWrap(CAD_BLOCKS, shapes, { parentId: "e", slotId: "inside", index: 0 }, [blk("pp", "polygon", {})])).toEqual([]);
  });

  test("the points can be taken back out of a repeat by opening it", () => {
    const wrapped = dropBlocks(CAD_BLOCKS, program(), at(1), [rep("r", "repeatPoint", "3", [])]);
    const out = takeOutOfHolder(wrapped, "r");
    expect(findBlock(out, "r")).toBeUndefined();
    expect(slot(findBlock(out, "p")!.block, "points")).toEqual(["a", "b", "c"]);
  });

  test("an if is opened to its then and its else, in that order", () => {
    const branch = blk("f", "if", { condition: "true" }, [blk("x", "box")]);
    branch.slots!.else = [blk("y", "box")];
    const out = takeOutOfHolder(oneScript([branch]), "f");
    expect(ids(out[0].blocks)).toEqual(["x", "y"]);
  });

  test("the drop points inside a repeat of points take points, repeats and sets, and not shapes", () => {
    const withRepeat = oneScript([slab(blk("p", "polygon", {}, [rep("r", "repeatPoint", "3", [pt("a", "0", "0")])]))]);
    const layout = layoutProgram(CAD_BLOCKS, withRepeat, { x: 1, y: 2, width: 8, measure: (t) => t.length * 0.1 });
    const holders = (kinds: string[]) => new Set(acceptingPoints(CAD_BLOCKS, layout, withRepeat, kinds.map((k, i) => blk(`k${i}`, k))).map((d) => ("parentId" in d ? d.parentId : d.scriptId)));
    expect(holders(["point"])).toEqual(new Set(["p", "r"]));
    expect(holders(["repeatPoint"])).toContain("r");
    expect(holders(["box"])).not.toContain("r");
    expect(holders(["box"])).not.toContain("p");
    expect(holders(["vertex"])).toEqual(new Set());
  });
});

describe("a palette entry, or a block that is taken out, becomes the type that fits where it lands", () => {
  const polygonProgram = oneScript([slab(blk("p", "polygon", {}, [pt("a", "0", "0"), pt("b", "10", "0")]))]);
  const layoutOf = (p: ReturnType<typeof oneScript>) => layoutProgram(CAD_BLOCKS, p, { x: 1, y: 2, width: 8, measure: (t) => t.length * 0.1 });

  test("a repeat from the palette is the point form among points and the shape form among shapes", () => {
    const forms = CAD_BLOCKS.entry("repeat")!.variants.map((kind) => [blk("n", kind)]);
    const layout = layoutOf(polygonProgram);
    const inPoints = layout.dropPoints.find((d) => "parentId" in d && d.parentId === "p" && d.index === 1)!;
    const among = dropPlanAmong(CAD_BLOCKS, layout, polygonProgram, forms, { x: inPoints.x, y: inPoints.y }, true, undefined, 0.1);
    expect(among.snap).toMatchObject({ parentId: "p", slotId: "points" });
    expect(among.blocks![0].kind).toBe("repeatPoint");
    const shapes = oneScript([blk("e", "extrude", { height: "5" }, [blk("x", "rectangle", {})])]);
    const onShapesLayout = layoutOf(shapes);
    const inShapes = onShapesLayout.dropPoints.find((d) => "parentId" in d && d.parentId === "e" && d.index === 1)!;
    const onShapes = dropPlanAmong(CAD_BLOCKS, onShapesLayout, shapes, forms, { x: inShapes.x, y: inShapes.y }, true, undefined, 0.1);
    expect(onShapes.blocks![0].kind).toBe("repeat");
  });

  test("a single form is not named in the plan", () => {
    const layout = layoutOf(polygonProgram);
    const inPoints = layout.dropPoints.find((d) => "parentId" in d && d.parentId === "p" && d.index === 1)!;
    const plan = dropPlanAmong(CAD_BLOCKS, layout, polygonProgram, [[blk("n", "point")]], { x: inPoints.x, y: inPoints.y }, true, undefined, 0.1);
    expect(plan.snap).toBeDefined();
    expect("blocks" in plan).toBe(false);
  });

  test("an empty repeat taken out can be put back as the form of any place that takes one, and a full one only where its contents fit", () => {
    const empty = [rep("r", "repeat", "3", [])];
    expect(formsOf(CAD_BLOCKS, empty).map((f) => f[0].kind)).toEqual(["repeat", "repeatPoint", "repeatVertex"]);
    const full = rep("r", "repeat", "3", [blk("bx", "box")]);
    const [, asPoints] = formsOf(CAD_BLOCKS, [full]);
    // the box does not fit among points, so the point form is refused there, though it is offered
    expect(canHold(CAD_BLOCKS, asPoints, "polygon", "points")).toBe(false);
    expect(canHold(CAD_BLOCKS, [full], "polygon", "points")).toBe(false);
    expect(canHold(CAD_BLOCKS, [formsOf(CAD_BLOCKS, empty)[1][0]], "polygon", "points")).toBe(true);
  });

  test("blocks that are several, or of a kind with one form, have the one form", () => {
    expect(formsOf(CAD_BLOCKS, [blk("a", "box"), blk("b", "box")])).toHaveLength(1);
    expect(formsOf(CAD_BLOCKS, [blk("a", "box")])).toHaveLength(1);
  });
});

describe("how blocks among points are shown", () => {
  const measure = (t: string) => t.length * 0.1;
  const numbersIn = (vertices: Block[]) => {
    const program = oneScript([blk("sd", "solid", {}, vertices)]);
    return layoutProgram(CAD_BLOCKS, program, { x: 1, y: 2, width: 8, measure }).blocks.filter((b) => b.block.kind === "vertex" && b.parts.some((p) => p.kind === PartKind.Number)).length;
  };

  test("vertices are numbered by their place, until a repeat or if can make some of them", () => {
    expect(numbersIn([vx("a", "0", "0", "0"), vx("b", "1", "0", "0")])).toBe(2);
    expect(numbersIn([vx("a", "0", "0", "0"), rep("r", "repeatVertex", "2", [vx("b", "i", "0", "0")])])).toBe(0);
    expect(numbersIn([rep("r", "repeatVertex", "2", [vx("a", "i", "0", "0"), vx("b", "i", "1", "0")])])).toBe(0);
  });

  test("a solid's vertices and faces are slots with labels, drawn under the solid's header", () => {
    const program = oneScript([blk("sd", "solid", {}, [vx("a", "0", "0", "0")])]);
    const [solid] = layoutProgram(CAD_BLOCKS, program, { x: 1, y: 2, width: 8, measure }).blocks;
    expect(solid.slots.map((s) => s.slotId)).toEqual(["vertices", "faces"]);
    expect(solid.slots.map((s) => s.parts.find((p) => p.kind === PartKind.Label)?.text)).toEqual(["vertices", "faces"]);
    // the hull button is on the faces strip, while there are no faces
    expect(solid.slots[1].parts.find((p) => p.kind === PartKind.Button)).toMatchObject({ text: "hull", buttonId: "hull" });
  });

  test("a repeat among points is drawn like a repeat anywhere: it holds its points", () => {
    const program = oneScript([slab(blk("p", "polygon", {}, [rep("r", "repeatPoint", "3", [pt("a", "0", "0")])]))]);
    const layout = layoutProgram(CAD_BLOCKS, program, { x: 1, y: 2, width: 8, measure });
    const [outer, repeat, inner] = ["p", "r", "a"].map((id) => layout.blocks.find((b) => b.block.id === id)!);
    expect(repeat.bounds.y).toBeGreaterThan(outer.bounds.y);
    expect(inner.bounds.x).toBeGreaterThan(repeat.bounds.x);
    expect(repeat.footer).toBeDefined();
  });
});
