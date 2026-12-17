import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { fillFaces } from "../src/cadfly/cad/programOps";
import { BlockFlag, createBlock, insertBlocks, setArg, setFlag, setScriptFold, takeBlock, addScript, dropBlocks, moveScriptTo, removeScript, setScriptInputs, setScriptName, takeOutOfHolder, moveIntoNewHolder, unfoldTo } from "blockspression/src/language/edit";
import { allBlocks, blocksWithin, findBlock, findScript, blocksToWrap, createEmptyProgram, freshScriptName } from "blockspression/src/language/program";
import { validateProgram } from "blockspression/src/language/format";
import { runProgram } from "../src/cadfly/cad/run";
import { type Block, type Program, ScriptKind } from "blockspression/src/language/types";
import { blk, box, columns, holding, ids, oneScript, set, three } from "./helpers/slotBlocks";

/**
 * Editing a program: moving, inserting, taking, wrapping and folding blocks and
 * scripts, with every edit returning a fresh program and never changing the one
 * it was given.
 */

const k = await sharedKernel();

const sample = (): Program =>
  oneScript([
    blk("b1", "set", { name: "w", value: "10" }),
    blk("b2", "extrude", { name: "plate" }, [blk("b3", "rectangle"), blk("b4", "circle", { hole: true })]),
    blk("b5", "box", { name: "box" }),
  ]);

/** An edit that changes nothing still gives a new program: equal to the old one, but not the same object */
function sameButCopy(out: Program, before: Program) {
  expect(out).toEqual(before);
  expect(out).not.toBe(before);
}

describe("moving blocks", () => {
  test("putting a block back at the same place restores the program", () => {
    const p = sample();
    const { program, blocks } = takeBlock(p, "b2");
    expect(insertBlocks(CAD_BLOCKS, program, { scriptId: "s1", index: 1 }, blocks)).toEqual(p);
  });

  test("a block goes in front of what was at the insert point", () => {
    const { program, blocks } = takeBlock(sample(), "b5");
    const moved = insertBlocks(CAD_BLOCKS, program, { scriptId: "s1", index: 0 }, blocks);
    expect(moved[0].blocks.map((b) => b.id)).toEqual(["b5", "b1", "b2"]);
    const inside = insertBlocks(CAD_BLOCKS, program, { parentId: "b2", slotId: "inside", index: 1 }, [blk("b9", "polygon", {}, [])]);
    expect(inside[0].blocks[1].slots!.inside.map((b) => b.id)).toEqual(["b3", "b9", "b4"]);
  });

  test("an insert point in a block that is not there is an error", () => {
    expect(() => insertBlocks(CAD_BLOCKS, sample(), { parentId: "zz", slotId: "inside", index: 0 }, [blk("b9", "box")])).toThrow(/no such block/);
  });
});

describe("changing a field", () => {
  test("only that field of that block, on a copy", () => {
    const p = sample();
    const next = setArg(p, "b4", "hole", false);
    expect(findBlock(next, "b4")!.block.args.hole).toBe(false);
    expect(findBlock(p, "b4")!.block.args.hole).toBe(true);
    expect(setArg(p, "nope", "x", "1")).toEqual(p);
  });
});

describe("making a new block", () => {
  test("it has a fresh id, and no caption until someone adds one", () => {
    const p = oneScript([blk("b1", "box", { name: "plate" })]);
    const made = createBlock(CAD_BLOCKS, p, "box");
    expect(made.id).toBe("b2");
    expect(made.args.name).toBe("");
  });

  test("a sketch block starts with a piece inside it, with its own id", () => {
    const made = createBlock(CAD_BLOCKS, oneScript([blk("b1", "box", { name: "box" })]), "extrude");
    expect(made.id).toBe("b2");
    expect(made.slots!.inside.map((b) => [b.id, b.kind])).toEqual([["b3", "rectangle"]]);
    const ring = createBlock(CAD_BLOCKS, [], "revolve");
    expect(ring.slots!.inside[0].args).toMatchObject({ u: "2", v: "0", w: "3", h: "10" });
    const poly = createBlock(CAD_BLOCKS, [], "polygon");
    expect(poly.slots!.points.map((b) => b.kind)).toEqual(["point", "point", "point"]);
    expect(new Set(blocksWithin([poly]).map((b) => b.id)).size).toBe(4);
  });

  test("every kind of block can be made, and a program of them is valid", () => {
    // a block that belongs inside another one is left out: it is not valid at the top of a script
    let p: Program = [];
    for (const def of CAD_BLOCKS.types.filter((t) => CAD_BLOCKS.acceptsInScript(ScriptKind.Build, t.id))) {
      p = insertBlocks(CAD_BLOCKS, p, { end: true }, [createBlock(CAD_BLOCKS, p, def.id)]);
    }
    validateProgram(CAD_BLOCKS, p);
    expect(p).toHaveLength(1);
    expect(new Set(allBlocks(p).map((b) => b.id)).size).toBe(allBlocks(p).length);
    expect(createBlock(CAD_BLOCKS, p, "rectangle").kind).toBe("rectangle");
  });

  test("blocks dropped from the palette make a program that runs", () => {
    let p: Program = [];
    for (const kind of ["box", "extrude", "revolve", "cylinder"]) p = insertBlocks(CAD_BLOCKS, p, { end: true }, [createBlock(CAD_BLOCKS, p, kind)]);
    const r = runProgram(k, p);
    expect(r.problem).toBeUndefined();
    expect(r.shapes.map((s) => s.name)).toEqual(["box", "extrude", "revolve", "cylinder"]); // nothing is named, so each is called what it is
  });
});

describe("folding", () => {
  const p = oneScript([blk("b1", "transform", {}, [blk("b2", "box")]), blk("b3", "box")]);

  test("setFlag folds and opens a block, leaving everything else as it was", () => {
    const folded = setFlag(p, "b1", BlockFlag.Collapsed, true);
    const [first, second] = folded[0].blocks;
    expect(first.collapsed).toBe(true);
    expect(first.inner).toEqual(p[0].blocks[0].inner);
    expect(second).toEqual(p[0].blocks[1]);
    expect(p[0].blocks[0].collapsed).toBeUndefined(); // the original is untouched
    const open = setFlag(folded, "b1", BlockFlag.Collapsed, false);
    expect(open).toEqual(p); // not even a "collapsed: false" is left behind
    expect("collapsed" in open[0].blocks[0]).toBe(false);
  });

  test("a block inside another can be folded, and an unknown id changes nothing", () => {
    const nested = oneScript([blk("b1", "union", {}, [blk("b2", "transform", {}, [blk("b3", "box")])])]);
    expect(setFlag(nested, "b2", BlockFlag.Collapsed, true)[0].blocks[0].slots!.inside[0].collapsed).toBe(true);
    expect(setFlag(p, "zz", BlockFlag.Collapsed, true)).toEqual(p);
  });

  test("folding does not change what the program builds", async () => {
    const run = (prog: Program) => runProgram(k, prog).combined?.volume();
    expect(run(setFlag(p, "b1", BlockFlag.Collapsed, true))).toBeCloseTo(run(p)!);
  });

  test("the file format checks the flag", () => {
    expect(() => validateProgram(CAD_BLOCKS, [{ id: "s1", name: "build", blocks: [{ id: "a", kind: "transform", args: {}, inner: [{ id: "b", kind: "box", args: {} }], collapsed: true }] }])).not.toThrow();
    expect(() => validateProgram(CAD_BLOCKS, [{ id: "s1", name: "build", blocks: [{ id: "a", kind: "transform", args: {}, inner: [], collapsed: "yes" }] }])).toThrow(/collapsed must be true or false/);
  });
});

describe("carrying blocks out of a script", () => {
  const floating = (): Program => [{ id: "s1", name: "build", collapsed: true, blocks: [blk("b1", "box"), blk("b2", "union", {}, [])] }];

  test("blocks taken out and put into a holder keep nothing of the script they came from, so the program is valid", () => {
    const { program, blocks } = takeBlock(floating(), "b1");
    const next = insertBlocks(CAD_BLOCKS, program, { parentId: "b2", slotId: "inside", index: 0 }, blocks);
    expect(findBlock(next, "b1")!.block).toEqual(blk("b1", "box"));
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
    expect(next[0]).toMatchObject({ collapsed: true }); // the script itself is as it was
  });

  test("the blocks given are not changed", () => {
    const { blocks } = takeBlock(floating(), "b1");
    const before = structuredClone(blocks);
    insertBlocks(CAD_BLOCKS, floating(), { parentId: "b2", slotId: "inside", index: 0 }, blocks);
    expect(blocks).toEqual(before);
  });

  test("picking a script up block by block and putting the blocks down again elsewhere makes a new script, and leaves build empty", () => {
    const first = takeBlock(floating(), "b1");
    const second = takeBlock(first.program, "b2");
    expect(second.program).toEqual([{ id: "s1", name: "build", collapsed: true, blocks: [] }]); // build stays, empty
    const placed = insertBlocks(CAD_BLOCKS, second.program, { newScript: true }, [...first.blocks, ...second.blocks]);
    expect(placed[1]).toEqual({ id: "s2", name: "script1", blocks: [blk("b1", "box"), blk("b2", "union", {}, [])] }); // shapes need a named script
  });
});

describe("putting down no blocks", () => {
  test("gives back the program as it was, wherever it would have gone", () => {
    const p = sample();
    sameButCopy(insertBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, []), p);
    sameButCopy(insertBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 0 }, []), p);
    sameButCopy(insertBlocks(CAD_BLOCKS, p, { parentId: "b2", slotId: "inside", index: 0 }, []), p);
    sameButCopy(insertBlocks(CAD_BLOCKS, p, { newScript: true }, []), p);
    expect(insertBlocks(CAD_BLOCKS, [], { newScript: true }, [])).toEqual([]);
  });
});

describe("a change that changes nothing still gives a new program", () => {
  const p = oneScript([blk("b1", "transform", { x: "1" }, [blk("b2", "box")]), blk("b3", "box")]);

  test("setFlag: a block that is not there, or already as asked", () => {
    sameButCopy(setFlag(p, "zz", BlockFlag.Hidden, true), p);
    sameButCopy(setFlag(p, "b3", BlockFlag.Hidden, false), p);
    const hidden = setFlag(p, "b3", BlockFlag.Hidden, true);
    expect(hidden).not.toBe(p);
    sameButCopy(setFlag(hidden, "b3", BlockFlag.Hidden, true), hidden);
    expect(p[0].blocks[1].hidden).toBeUndefined();
  });

  test("setFlag: every setting, on and off", () => {
    for (const flag of Object.values(BlockFlag)) {
      const on = setFlag(p, "b1", flag, true);
      expect(on[0].blocks[0][flag]).toBe(true);
      expect(flag in setFlag(on, "b1", flag, false)[0].blocks[0]).toBe(false);
    }
  });

  test("setArg: a block that is not there, or a field that already holds that", () => {
    sameButCopy(setArg(p, "zz", "x", "2"), p);
    sameButCopy(setArg(p, "b1", "x", "1"), p);
    expect(setArg(p, "b1", "x", "2")[0].blocks[0].args.x).toBe("2");
  });

  test("setScriptFold: a script that is not there", () => {
    sameButCopy(setScriptFold(p, "s5", true), p);
  });

  test("fillFaces: no such block, or no faces", () => {
    sameButCopy(fillFaces(p, "zz", [[1, 2, 3]]), p);
    sameButCopy(fillFaces(p, "b1", []), p);
  });

  test("takeBlock: a block that is not there", () => {
    sameButCopy(takeBlock(p, "zz").program, p);
  });
});

describe("making blocks with ids", () => {
  test("createBlock gives a block and what it starts out holding different ids, none that the program uses", () => {
    const made = createBlock(CAD_BLOCKS, sample(), "loft");
    const ids = blocksWithin([made]).map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("b6");
    expect(ids.every((id) => !allBlocks(sample()).some((b) => b.id === id))).toBe(true);
    expect(() => createBlock(CAD_BLOCKS, sample(), "nope")).toThrow(/no such block type/);
  });

  test("a kind with no starter starts out empty", () => {
    expect(createBlock(CAD_BLOCKS, [], "box").slots).toBeUndefined();
    expect(createBlock(CAD_BLOCKS, [], "union").slots).toEqual({ inside: [] });
  });
});

describe("taking and putting down scripts", () => {
  test("dropping on open space starts a new global script at the end of the program, with no place of its own", () => {
    const next = insertBlocks(CAD_BLOCKS, oneScript([box("a1")]), { newScript: true }, [set("n1"), set("n2", "d")]);
    expect(columns(next)).toEqual([["a1"], ["n1", "n2"]]);
    expect(next[1]).toEqual({ id: "s2", blocks: [set("n1"), set("n2", "d")] });
    expect(next[1].name).toBeUndefined();
  });

  test("blocks that are not all set blocks start a named script, with a name nobody has", () => {
    const next = insertBlocks(CAD_BLOCKS, oneScript([box("a1")]), { newScript: true }, [box("n1")]);
    expect(next[1]).toEqual({ id: "s2", name: "script1", blocks: [box("n1")] });
    const again = insertBlocks(CAD_BLOCKS, next, { newScript: true }, [set("g"), box("n2")]);
    expect(again[2]).toEqual({ id: "s3", name: "script2", blocks: [set("g"), box("n2")] });
    expect(() => validateProgram(CAD_BLOCKS, again)).not.toThrow();
  });

  test("a new script gets the next free id", () => {
    expect(insertBlocks(CAD_BLOCKS, createEmptyProgram(), { newScript: true }, [set("n")])[1]).toEqual({ id: "s2", blocks: [set("n")] });
  });

  test("dropping into the middle or the end of a script adds to that script", () => {
    const mid = insertBlocks(CAD_BLOCKS, three(), { scriptId: "s1", index: 1 }, [box("n")]);
    expect(columns(mid)).toEqual([["a1", "n", "a2"], ["b1"], ["c1", "c2"]]);
    const end = insertBlocks(CAD_BLOCKS, three(), { scriptId: "s1", index: 2 }, [box("n")]);
    expect(columns(end)).toEqual([["a1", "a2", "n"], ["b1"], ["c1", "c2"]]);
  });

  test("dropping above a script makes the new blocks its first, and the script keeps its place and its fold", () => {
    const next = insertBlocks(CAD_BLOCKS, setScriptFold(three(), "s2", true), { scriptId: "s2", index: 0 }, [box("n")]);
    expect(columns(next)).toEqual([["a1", "a2"], ["n", "b1"], ["c1", "c2"]]);
    expect(next[1].collapsed).toBe(true);
    expect(columns(insertBlocks(CAD_BLOCKS, three(), { scriptId: "s1", index: 0 }, [box("n")]))[0]).toEqual(["n", "a1", "a2"]);
  });

  test("a script that is not there is an error, in a program that has none or has some", () => {
    expect(() => insertBlocks(CAD_BLOCKS, [], { scriptId: "s1", index: 0 }, [box("n")])).toThrow(/no such script/);
    expect(() => insertBlocks(CAD_BLOCKS, three(), { scriptId: "s4", index: 0 }, [box("n")])).toThrow(/no such script/);
    expect(() => insertBlocks(CAD_BLOCKS, three(), { scriptId: "nope", index: 0 }, [box("n")])).toThrow(/no such script/);
  });

  test("the blocks given are copied, and the program given is not changed", () => {
    const p = three();
    const n = box("n");
    const next = insertBlocks(CAD_BLOCKS, p, { scriptId: "s3", index: 2 }, [n]);
    expect(columns(p)).toEqual([["a1", "a2"], ["b1"], ["c1", "c2"]]);
    expect(next[2].blocks[2]).toEqual(n);
    expect(next[2].blocks[2]).not.toBe(n);
  });

  test("removing the first block of a script leaves the script where it is", () => {
    const p = takeBlock(three(), "c1").program; // c1 goes
    expect(columns(p)).toEqual([["a1", "a2"], ["b1"], ["c2"]]);
    const q = takeBlock(setScriptFold(three(), "s3", true), "c1").program;
    expect(q[2].collapsed).toBe(true);
  });

  test("removing the last block of a named script leaves it, empty, and removing the last block of a global script removes it", () => {
    const p = takeBlock(three(), "b1").program;
    expect(columns(p)).toEqual([["a1", "a2"], [], ["c1", "c2"]]);
    expect(p[1]).toEqual({ id: "s2", name: "b", blocks: [] });
    expect(takeBlock(oneScript([box("only")]), "only").program).toEqual(createEmptyProgram());
    const withGlobal: Program = [{ id: "s1", blocks: [set("g")] }, ...three()];
    expect(takeBlock(withGlobal, "g").program).toEqual(three());
  });

  test("a block inside a holder can be taken without changing its script", () => {
    const p = oneScript([blk("m", "transform", {}, [box("c")])]);
    const { program, blocks } = takeBlock(p, "c");
    expect(ids(blocks)).toEqual(["c"]);
    expect(program).toHaveLength(1);
    expect(program[0].blocks[0].slots!.inside).toEqual([]);
  });

  test("{ end: true } puts blocks at the end of build, wherever build is", () => {
    const names = (p: Program) => p.map((s) => s.blocks.map((b) => b.id).join(""));
    expect(names(insertBlocks(CAD_BLOCKS, oneScript([box("a"), box("b")]), { end: true }, [box("x")]))).toEqual(["abx"]);
    expect(names(insertBlocks(CAD_BLOCKS, three(), { end: true }, [box("x")]))).toEqual(["a1a2x", "b1", "c1c2"]);
    const reordered = [...three()].reverse();
    expect(names(insertBlocks(CAD_BLOCKS, reordered, { end: true }, [box("x")]))).toEqual(["c1c2", "b1", "a1a2x"]);
  });

  test("{ end: true } in an empty build puts the blocks in it, and with no build at all makes one", () => {
    expect(insertBlocks(CAD_BLOCKS, createEmptyProgram(), { end: true }, [box("x"), box("y")])).toEqual(oneScript([box("x"), box("y")]));
    const p = insertBlocks(CAD_BLOCKS, [], { end: true }, [box("x"), box("y")]);
    expect(p).toEqual([{ id: "s1", name: "build", blocks: [box("x"), box("y")] }]);
    expect(insertBlocks(CAD_BLOCKS, three(), { end: true }, [])).toEqual(three());
  });
});

describe("making, removing and renaming named scripts", () => {
  test("addScript adds an empty named script at the end, with inputs if given", () => {
    const next = addScript(oneScript([box("a")]), "leg", " x, y ");
    expect(next).toHaveLength(2);
    expect(next[1]).toEqual({ id: "s2", name: "leg", inputs: "x, y", blocks: [] });
    expect(addScript(createEmptyProgram(), "leg")[1]).toEqual({ id: "s2", name: "leg", blocks: [] }); // no inputs
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
  });

  test("addScript refuses a name that is not a name, a reserved word, or one that is used, and inputs that are not names", () => {
    const p = three();
    expect(() => addScript(p, "2x")).toThrow(/is not a name/);
    expect(() => addScript(p, "")).toThrow(/is not a name/);
    expect(() => addScript(p, "pi")).toThrow(/built in/);
    expect(() => addScript(p, "build")).toThrow(/is the name of a script that every program has/);
    expect(() => addScript(p, "b")).toThrow(/already a script called "b"/);
    expect(() => addScript(p, "ok", "w, w")).toThrow(/used twice/);
    expect(() => addScript(p, "ok", "w, 2h")).toThrow(/is not a name/);
    expect(columns(p)).toEqual([["a1", "a2"], ["b1"], ["c1", "c2"]]); // the program given is not changed
  });

  test("removeScript removes a script with its blocks, but never build", () => {
    expect(columns(removeScript(three(), "s3"))).toEqual([["a1", "a2"], ["b1"]]);
    expect(columns(removeScript(three(), "s2"))).toEqual([["a1", "a2"], ["c1", "c2"]]);
    expect(() => removeScript(three(), "s1")).toThrow(/cannot be removed/);
    expect(() => removeScript(three(), "s4")).toThrow(/no such script/);
    expect(columns(removeScript([{ id: "g1", blocks: [set("g")] }, ...three()], "g1"))).toEqual([["a1", "a2"], ["b1"], ["c1", "c2"]]); // a global script can go
  });

  test("setScriptName renames a function, but not build, a global script, or onto a name that is used", () => {
    expect(setScriptName(three(), "s2", "leg")[1]).toEqual({ id: "s2", name: "leg", blocks: [box("b1")] });
    expect(setScriptName(three(), "s2", "b")[1].name).toBe("b"); // to the same name is fine
    expect(() => setScriptName(three(), "s2", "c")).toThrow(/already a script called "c"/);
    expect(() => setScriptName(three(), "s2", "build")).toThrow(/is the name of a script that every program has/);
    expect(() => setScriptName(three(), "s2", "1b")).toThrow(/is not a name/);
    expect(() => setScriptName(three(), "s1", "main")).toThrow(/cannot be renamed/);
    expect(() => setScriptName([{ id: "g1", blocks: [set("g")] }, ...three()], "g1", "x")).toThrow(/global script has no name/);
    expect(() => setScriptName(three(), "s8", "x")).toThrow(/no such script/);
  });

  test("setScriptInputs changes or clears a function's inputs, but build and a global script have none", () => {
    expect(setScriptInputs(three(), "s2", "x, y")[1].inputs).toBe("x, y");
    expect("inputs" in setScriptInputs(three(), "s3", "")[2]).toBe(false);
    expect(() => setScriptInputs(three(), "s2", "x, x")).toThrow(/used twice/);
    expect(() => setScriptInputs(three(), "s1", "x")).toThrow(/have no inputs/);
    expect(() => setScriptInputs([{ id: "g1", blocks: [set("g")] }, ...three()], "g1", "x")).toThrow(/global script has no inputs/);
    expect(() => setScriptInputs(three(), "s10", "x")).toThrow(/no such script/);
  });
});

describe("folding a script", () => {
  test("setScriptFold folds and opens one script, leaving everything else as it was", () => {
    const p = three();
    const folded = setScriptFold(p, "s3", true);
    expect(folded[2].collapsed).toBe(true);
    expect(folded[2].blocks).toEqual(p[2].blocks);
    expect(folded[0]).toEqual(p[0]);
    expect(p[2].collapsed).toBeUndefined(); // the original is untouched
    const open = setScriptFold(folded, "s3", false);
    expect(open).toEqual(p); // not even a "collapsed: false" is left behind
    expect("collapsed" in open[2]).toBe(false);
  });

  test("a script that is not there changes nothing, but still gives a new program", () => {
    const p = three();
    for (const n of ["nope", "s4"]) {
      const out = setScriptFold(p, n, true);
      expect(out).toEqual(p);
      expect(out).not.toBe(p);
    }
  });

  test("folding does not change what the program builds", () => {
    const run = (prog: Program) => runProgram(k, prog).combined?.volume();
    expect(run(setScriptFold(three(), "s1", true))).toBeCloseTo(run(three())!);
  });
});

describe("wrapping and unwrapping blocks in the program", () => {
  const holder = () => blk("h", "union");

  test("moveIntoNewHolder puts the holder where the first block was, in its script, and gathers the others", () => {
    const p = setScriptFold(three(), "s3", true);
    const next = moveIntoNewHolder(p, ["c1", "a2"], holder(), "inside");
    expect(columns(next)).toEqual([["a1"], ["b1"], ["h", "c2"]]);
    expect(ids(next[2].blocks[0].slots!.inside)).toEqual(["c1", "a2"]);
    expect(next[2]).toMatchObject({ collapsed: true });
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
    expect(columns(p)).toEqual([["a1", "a2"], ["b1"], ["c1", "c2"]]); // the program given is not changed
  });

  test("a named script whose only block is wrapped into a holder somewhere else stays, empty; a global script is gone", () => {
    const next = moveIntoNewHolder(three(), ["a1", "b1"], holder(), "inside");
    expect(columns(next)).toEqual([["h", "a2"], [], ["c1", "c2"]]);
    const withGlobal: Program = [{ id: "s1", blocks: [set("g")] }, ...three()];
    expect(columns(moveIntoNewHolder(withGlobal, ["a1", "g"], holder(), "inside"))).toEqual([["h", "a2"], ["b1"], ["c1", "c2"]]);
  });

  test("the new blocks go inside after the wrapped ones, and are copied", () => {
    const extra = box("x");
    const next = moveIntoNewHolder(three(), ["b1"], holder(), "inside", [extra]);
    expect(ids(next[1].blocks[0].slots!.inside)).toEqual(["b1", "x"]);
    expect(next[1].blocks[0].slots!.inside[1]).not.toBe(extra);
  });

  test("a block that is not there is an error", () => {
    expect(() => moveIntoNewHolder(three(), ["a1", "zz"], holder(), "inside")).toThrow(/no block "zz"/);
  });

  test("takeOutOfHolder puts what was inside in the holder's place, in its script", () => {
    const wrapped = moveIntoNewHolder(three(), ["c1", "c2"], holder(), "inside");
    expect(columns(wrapped)).toEqual([["a1", "a2"], ["b1"], ["h"]]);
    const next = takeOutOfHolder(wrapped, "h");
    expect(columns(next)).toEqual([["a1", "a2"], ["b1"], ["c1", "c2"]]);
    const missing = takeOutOfHolder(wrapped, "zz");
    expect(missing).toEqual(wrapped);
    expect(missing).not.toBe(wrapped);
  });

  test("taking the contents out of an empty block that was alone in a function leaves the function, and removes a global script", () => {
    const p: Program = [{ id: "s1", name: "build", blocks: [box("a")] }, { id: "s2", name: "f", blocks: [blk("h", "union")] }];
    expect(columns(takeOutOfHolder(p, "h"))).toEqual([["a"], []]);
  });
});

describe("moving a script", () => {
  const order = (p: Program) => p.map((s) => s.id);

  test("it goes before the script at that place, and nothing else changes", () => {
    const p = three();
    const next = moveScriptTo(p, "s3", 1);
    expect(order(next)).toEqual(["s1", "s3", "s2"]);
    expect(next[1]).toEqual(p[2]);
    expect(next).not.toBe(p);
    expect(order(p)).toEqual(["s1", "s2", "s3"]); // the program given is not changed
  });

  test("a place is among the scripts as they are now: 0 is first, and the number of scripts is last", () => {
    expect(order(moveScriptTo(three(), "s3", 0))).toEqual(["s3", "s1", "s2"]);
    expect(order(moveScriptTo(three(), "s1", 3))).toEqual(["s2", "s3", "s1"]);
    expect(order(moveScriptTo(three(), "s1", 2))).toEqual(["s2", "s1", "s3"]);
    expect(order(moveScriptTo(three(), "s2", 0))).toEqual(["s2", "s1", "s3"]);
  });

  test("a place just before or just after the script itself leaves it where it is", () => {
    for (const index of [1, 2]) expect(order(moveScriptTo(three(), "s2", index))).toEqual(["s1", "s2", "s3"]);
  });

  test("a script that is not there leaves a copy", () => {
    const p = three();
    const same = moveScriptTo(p, "s10", 1);
    expect(same).toEqual(p);
    expect(same).not.toBe(p);
  });

  test("the result is a valid program, and it builds the same shapes", () => {
    const moved = moveScriptTo(three(), "s3", 0);
    expect(() => validateProgram(CAD_BLOCKS, moved)).not.toThrow();
    expect(runProgram(k, moved).shapes.map((s) => s.id)).toEqual(runProgram(k, three()).shapes.map((s) => s.id));
  });
});

describe("making, renaming and removing scripts the way the editor does", () => {
  test("a new script is called script1, then script2, and skips a name that is taken", () => {
    expect(freshScriptName(createEmptyProgram())).toBe("script1");
    const one = addScript(createEmptyProgram(), freshScriptName(createEmptyProgram()));
    expect(freshScriptName(one)).toBe("script2");
    const gap = addScript(addScript(createEmptyProgram(), "script2"), "other");
    expect(freshScriptName(gap)).toBe("script1");
    expect(freshScriptName(addScript(gap, "script1"))).toBe("script3");
  });

  test("a new script is empty, has no place of its own, and is valid", () => {
    const p = addScript(three(), freshScriptName(three()));
    expect(p[p.length - 1]).toEqual({ id: "s4", name: "script1", blocks: [] });
    expect(() => validateProgram(CAD_BLOCKS, p)).not.toThrow();
  });

  test("renaming, then changing the inputs, then removing: each is one change of the program, and the others are untouched", () => {
    const made = addScript(three(), "script1");
    const renamed = setScriptName(made, "s4", "leg");
    expect(renamed[3].name).toBe("leg");
    const withInputs = setScriptInputs(renamed, "s4", "w, h");
    expect(withInputs[3]).toEqual({ id: "s4", name: "leg", inputs: "w, h", blocks: [] });
    const gone = removeScript(withInputs, "s4");
    expect(gone).toEqual(three());
  });

  test("a name or inputs that will not do change nothing and say why", () => {
    const p = three();
    expect(() => setScriptName(p, "s2", "c")).toThrow(/already a script called "c"/);
    expect(() => setScriptName(p, "s2", "1a")).toThrow(/not a name/);
    expect(() => setScriptName(p, "s2", "")).toThrow(/not a name/);
    expect(() => setScriptName(p, "s1", "main")).toThrow(/cannot be renamed/);
    expect(() => setScriptInputs(p, "s2", "w, w")).toThrow(/twice/);
    expect(() => setScriptInputs(p, "s1", "w")).toThrow(/no inputs/);
    expect(() => removeScript(p, "s1")).toThrow(/cannot be removed/);
    expect(p).toEqual(three());
  });

  test("a script is found by its id, so removing or adding scripts before it does not change which one an edit means", () => {
    const without = removeScript(three(), "s2"); // "c" is the second script now, no longer the third
    expect(without.map((s) => s.id)).toEqual(["s1", "s3"]);
    expect(setScriptName(without, "s3", "leg")[1].name).toBe("leg");
    expect(setScriptInputs(without, "s3", "x")[1].inputs).toBe("x");
    expect(setScriptFold(without, "s3", true)[1].collapsed).toBe(true);
    expect(moveScriptTo(without, "s3", 0).map((s) => s.id)).toEqual(["s3", "s1"]);
    expect(columns(insertBlocks(CAD_BLOCKS, without, { scriptId: "s3", index: 0 }, [box("n")]))).toEqual([["a1", "a2"], ["n", "c1", "c2"]]);
    expect(columns(removeScript(without, "s3"))).toEqual([["a1", "a2"]]);
    // an id that was removed is not a script any more, and is not given to another one that is still there
    expect(() => removeScript(without, "s2")).toThrow(/no such script/);
    const added = addScript(without, "leg");
    expect(added.map((s) => s.id)).toEqual(["s1", "s3", "s4"]);
    expect(addScript(removeScript(added, "s4"), "again").map((s) => s.id)).toEqual(["s1", "s3", "s4"]); // the last one went, so its id is free
  });

  test("the editor finds the script it just added as the last one, by its id", () => {
    const p = addScript(three(), "extra");
    const added = p[p.length - 1];
    expect(added.name).toBe("extra");
    expect(findScript(p, added.id)).toBe(p.length - 1);
    expect(p.filter((s) => s.id === added.id)).toHaveLength(1);
  });

  test("a rename does not touch a use block that names the old name, which then says so when it runs", () => {
    const user: Program = [
      { id: "s1", name: "build", blocks: [blk("u", "use", { name: "leg", values: "" })] },
      { id: "s2", name: "leg", blocks: [box("a")] },
    ];
    expect(runProgram(k, user).problem).toBeUndefined();
    const renamed = setScriptName(user, "s2", "post");
    expect(renamed[0].blocks[0].args.name).toBe("leg");
    expect(runProgram(k, renamed).problem?.message).toMatch(/no script called "leg"/);
  });
});

describe("dropping an empty holder above blocks wraps them", () => {
  const holder = (id = "h", kind = "transform") => blk(id, kind);
  const three3 = (): Program => [{ id: "s1", name: "build", collapsed: true, blocks: [box("a"), box("b"), box("c")] }];

  test("in the middle of a script, the holder takes the blocks from there to the end", () => {
    const p = three3();
    const next = dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [holder()]);
    expect(ids(next[0].blocks)).toEqual(["a", "h"]);
    expect(ids(next[0].blocks[1].slots!.inside)).toEqual(["b", "c"]);
    expect(ids(blocksToWrap(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [holder()]))).toEqual(["b", "c"]);
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
    expect(p[0].blocks).toHaveLength(3); // the program given is not changed
  });

  test("at the start of a script it holds the whole script, which keeps its place and fold", () => {
    const next = dropBlocks(CAD_BLOCKS, three3(), { scriptId: "s1", index: 0 }, [holder()]);
    expect(ids(next[0].blocks)).toEqual(["h"]);
    expect(ids(next[0].blocks[0].slots!.inside)).toEqual(["a", "b", "c"]);
    expect(next[0].collapsed).toBe(true);
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
  });

  test("inside a holder it wraps the rest of that list only", () => {
    const p = oneScript([blk("outer", "union", {}, [box("i1"), box("i2"), box("i3")]), box("z")]);
    const next = dropBlocks(CAD_BLOCKS, p, { parentId: "outer", slotId: "inside", index: 1 }, [holder()]);
    expect(ids(next[0].blocks)).toEqual(["outer", "z"]);
    expect(ids(next[0].blocks[0].slots!.inside)).toEqual(["i1", "h"]);
    expect(ids(findBlock(next, "h")!.block.slots!.inside)).toEqual(["i2", "i3"]);
    expect(() => validateProgram(CAD_BLOCKS, next)).not.toThrow();
  });

  test("with nothing after the drop point, it is a plain insert", () => {
    const p = three3();
    expect(blocksToWrap(CAD_BLOCKS, p, { scriptId: "s1", index: 3 }, [holder()])).toEqual([]);
    const next = dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 3 }, [holder()]);
    expect(ids(next[0].blocks)).toEqual(["a", "b", "c", "h"]);
    expect(next[0].blocks[3].slots!.inside).toEqual([]);
  });

  test("a holder that already has blocks, or several blocks, or another kind of block, is a plain insert", () => {
    const p = three3();
    const full = blk("h", "union", {}, [box("x")]);
    expect(ids(dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [full])[0].blocks)).toEqual(["a", "h", "b", "c"]);
    expect(ids(dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [holder("h1"), holder("h2")])[0].blocks)).toEqual(["a", "h1", "h2", "b", "c"]);
    expect(ids(dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [box("n")])[0].blocks)).toEqual(["a", "n", "b", "c"]);
  });

  test("when a block after the point cannot go inside the holder, it is a plain insert", () => {
    // an extrude holds flat shapes, so a box after the drop point cannot go inside it
    const p = oneScript([blk("r", "rectangle", { w: "5", h: "5" }), box("b"), blk("c", "circle", { r: "2" })]);
    const h = holder("h", "extrude");
    expect(blocksToWrap(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [h])).toEqual([]);
    expect(ids(dropBlocks(CAD_BLOCKS, p, { scriptId: "s1", index: 1 }, [h])[0].blocks)).toEqual(["r", "h", "b", "c"]);
    // but the flat shapes alone can
    expect(ids(blocksToWrap(CAD_BLOCKS, p, { scriptId: "s1", index: 2 }, [h]))).toEqual(["c"]);
  });

  test("the vertices and the faces of a solid are never wrapped by a holder dropped above them", () => {
    const p = oneScript([holding("s", "solid", {}, { vertices: [blk("v", "vertex")], faces: [blk("f", "face")] })]);
    expect(blocksToWrap(CAD_BLOCKS, p, { parentId: "s", slotId: "vertices", index: 0 }, [holder()])).toEqual([]);
    expect(blocksToWrap(CAD_BLOCKS, p, { parentId: "s", slotId: "faces", index: 0 }, [holder()])).toEqual([]);
  });

  test("a new script, the end of the program, or a global script is never wrapped", () => {
    expect(blocksToWrap(CAD_BLOCKS, three3(), { newScript: true }, [holder()])).toEqual([]);
    expect(blocksToWrap(CAD_BLOCKS, three3(), { end: true }, [holder()])).toEqual([]);
    expect(dropBlocks(CAD_BLOCKS, createEmptyProgram(), { scriptId: "s1", index: 0 }, [holder()])).toEqual([{ id: "s1", name: "build", blocks: [holder()] }]);
    const withGlobal: Program = [{ id: "s1", blocks: [set("g1"), set("g2", "d")] }, ...three3()];
    expect(blocksToWrap(CAD_BLOCKS, withGlobal, { scriptId: "s1", index: 0 }, [holder()])).toEqual([]);
  });

  test("a holder that was carried out of the program can be dropped to wrap too", () => {
    const p = oneScript([box("a"), holder("h"), box("b"), box("c")]);
    const taken = takeBlock(p, "h");
    const next = dropBlocks(CAD_BLOCKS, taken.program, { scriptId: "s1", index: 1 }, taken.blocks);
    expect(ids(next[0].blocks)).toEqual(["a", "h"]);
    expect(ids(next[0].blocks[1].slots!.inside)).toEqual(["b", "c"]);
  });
});

describe("unfoldTo", () => {
  test("opens the script folded over the block, the block's holders, and the block", () => {
    const p = sample();
    p[0].collapsed = true;
    p[0].blocks[1].collapsed = true;
    p[0].blocks[1].slots!.inside[0].collapsed = true;
    const next = unfoldTo(p, "b3");
    expect(next[0].collapsed).toBeUndefined();
    expect(next[0].blocks[1].collapsed).toBeUndefined();
    expect(next[0].blocks[1].slots!.inside[0].collapsed).toBeUndefined();
    expect(p[0].collapsed).toBe(true); // the program given is not changed
  });

  test("leaves a folded script alone when the block shown is its first", () => {
    const p = sample();
    p[0].collapsed = true;
    expect(unfoldTo(p, "b1")[0].collapsed).toBe(true);
  });

  test("changes nothing for a block that is not there", () => {
    const p = sample();
    p[0].collapsed = true;
    expect(unfoldTo(p, "zz")).toEqual(p);
  });
});
