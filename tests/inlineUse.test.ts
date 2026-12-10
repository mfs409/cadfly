import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { inlineUse } from "blockspression/src/language/edit";
import { EXAMPLES } from "../src/cadfly/examples";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { allBlocks, blocksWithin, findBlock } from "blockspression/src/language/program";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The Make button on a `use`: the blocks of the script take the use's place,
 * with a `set` for each input. The result must build what the use built (the
 * same solid, checked on the real kernel), whatever names the surroundings
 * already have, and where that cannot be promised nothing is done.
 */

const k = await sharedKernel();

/** A program from the text of its scripts (`build` and others, each with its inputs if it has any) */
function program(scripts: { name?: string; inputs?: string; text: string }[]): Program {
  const spec: ExampleSpec = { id: "t", name: "t", description: "a test program", scripts };
  return structuredClone(readExample(spec).program);
}

/** The id of the first `use` of this script in the program */
function useOf(p: Program, script: string): string {
  const found = allBlocks(p).find((b) => b.kind === "use" && b.args.name === script);
  if (!found) throw new Error(`no use of ${script}`);
  return found.id;
}

/** What a program builds: the volume and the corners of everything it shows, merged, and of each shape */
function made(p: Program) {
  const r = runProgram(k, p, {}, false);
  expect(r.problem).toBeUndefined();
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  const of = (s: { volume(): number; bounds(): { min: number[]; max: number[] } }) => ({ volume: round(s.volume()), min: s.bounds().min.map(round), max: s.bounds().max.map(round) });
  return { all: r.combined ? of(r.combined) : null, each: r.shapes.map((s) => (s.flat ? null : of(s.solid))) };
}

/** Make the use, which must be possible, and check that the result is a program that still opens */
function make(p: Program, id: string) {
  const out = inlineUse(BLOCKS, p, id);
  if ("refused" in out) throw new Error(out.refused);
  expect(validateProgram(BLOCKS, out.program)).toBeUndefined();
  const ids = allBlocks(out.program).map((b) => b.id);
  expect(new Set(ids).size).toBe(ids.length);
  return out;
}

/** Make the use and check that the program builds the same as before */
function sameAfter(p: Program, id: string) {
  const out = make(p, id);
  expect(made(out.program)).toEqual(made(p));
  return out;
}

describe("putting a script in place of its use", () => {
  const plate = { name: "plate", inputs: "w, h", text: `box name=plate w=w d=h h=2` };

  test("the use is gone, a set for each input comes first (with the value as written), and the script stays", () => {
    const p = program([{ name: BUILD, text: `use name=plate values="10, 3 + 1"` }, plate]);
    const out = make(p, useOf(p, "plate"));
    const build = out.program.find((s) => s.name === BUILD)!;
    expect(build.blocks.map((b) => b.kind)).toEqual(["set", "set", "box"]);
    expect(build.blocks.map((b) => b.args.value ?? null)).toEqual(["10", "3 + 1", null]);
    expect(build.blocks.slice(0, 2).map((b) => b.args.name)).toEqual(["w", "h"]);
    expect(out.program.find((s) => s.name === "plate")).toEqual(p.find((s) => s.name === "plate"));
    expect(out.renamed).toEqual({});
  });

  test("it builds what the use built, and the program it was given is not changed", () => {
    const p = program([{ name: BUILD, text: `use name=plate values="10, 6"` }, plate]);
    const before = structuredClone(p);
    const out = sameAfter(p, useOf(p, "plate"));
    expect(out.program).not.toBe(p);
    expect(p).toEqual(before);
  });

  test("the values are worked out where the use was: inputs swapped, and an input worked out from the same name", () => {
    const swapped = program([{ name: BUILD, text: `set name=w value=3\nset name=h value=9\nuse name=plate values="h, w"` }, plate]);
    sameAfter(swapped, useOf(swapped, "plate"));
    const own = program([{ name: BUILD, text: `set name=w value=4\nuse name=plate values="w + 1, w * 2"\nbox name=after w=w d=w h=w` }, plate]);
    const out = sameAfter(own, useOf(own, "plate"));
    // the input w took a new name, so the variable w that the box after it uses is still 4 (h is not mentioned, and stays)
    expect(out.renamed).toEqual({ w: "w2" });
  });

  test("what the script sets does not change what the script around it has", () => {
    const sets = { name: "stack", inputs: "n", text: `set name=gap value=n * 2\nbox name=a w=n d=n h=gap\nbox name=b w=gap d=gap h=1 z=gap` };
    const p = program([{ name: BUILD, text: `set name=gap value=7\nset name=n value=3\nuse name=stack values="n + 1"\nbox name=after w=gap d=n h=1 z=20` }, sets]);
    const out = sameAfter(p, useOf(p, "stack"));
    expect(out.renamed).toEqual({ n: "n2", gap: "gap2" });
  });

  test("names the surroundings do not mention keep their own, and a global counts as mentioned", () => {
    const sets = { name: "stack", inputs: "n", text: `set name=gap value=n * 2\nbox name=a w=n d=n h=gap` };
    const quiet = program([{ name: BUILD, text: `use name=stack values="3"` }, sets]);
    expect(make(quiet, useOf(quiet, "stack")).renamed).toEqual({});
    const global = program([{ text: `set name=n value=2` }, { name: BUILD, text: `use name=stack values="3"` }, sets]);
    const out = sameAfter(global, useOf(global, "stack"));
    expect(out.renamed).toEqual({ n: "n2" });
  });

  test("a counter of a repeat in the script is left alone, even when the surroundings have one of the same name", () => {
    const row = { name: "row", inputs: "n", text: `repeat times=n counter=i\n  box name=cell w=2 d=2 h=2 x=3 * i` };
    const p = program([{ name: BUILD, text: `repeat times=2 counter=i\n  transform y=10 * i\n    use name=row values="3 + i"` }, row]);
    const out = sameAfter(p, useOf(p, "row"));
    expect(out.renamed).toEqual({});
  });

  test("measure names are renamed together, the name that is set and every one that is read", () => {
    const measured = { name: "slab", inputs: "t", text: `measure name=part\n  box name=slab w=10 d=t h=t\nbox name=on w=part_w d=part_d h=1 z=part_h` };
    const p = program([{ name: BUILD, text: `measure name=part\n  box name=first w=4 d=4 h=4\nuse name=slab values="2"\nbox name=top w=part_w d=part_d h=part_h z=30` }, measured]);
    const out = sameAfter(p, useOf(p, "slab"));
    expect(out.renamed).toEqual({ part: "part2" });
    const names = out.program.find((s) => s.name === BUILD)!.blocks.filter((b) => b.kind === "measure").map((b) => b.args.name);
    expect(names).toEqual(["part", "part2"]);
  });

  test("a use inside a transform or a repeat is replaced there, and the block around it still counts as one shape", () => {
    const p = program([{ name: BUILD, text: `transform x=20\n  use name=plate values="10, 6"\nrepeat times=2 counter=j\n  transform y="20 * j + 20"\n    use name=plate values="j + 4, 4"` }, plate]);
    const first = make(p, useOf(p, "plate"));
    const holder = findBlock(first.program, allBlocks(first.program).find((b) => b.kind === "transform")!.id)!;
    expect(holder.block.inner!.map((b) => b.kind)).toEqual(["set", "set", "box"]);
    expect(made(first.program).each).toEqual(made(p).each);
    // the second use is inside two blocks, and is made in its own right
    const second = inlineUse(BLOCKS, first.program, useOf(first.program, "plate"));
    expect("refused" in second).toBe(false);
    if ("program" in second) expect(made(second.program)).toEqual(made(p));
  });

  test("a use inside the script, of another script, stays a use", () => {
    const outer = { name: "pair", inputs: "w", text: `use name=plate values="w, w"\nuse name=plate values="w * 2, 1"` };
    const p = program([{ name: BUILD, text: `use name=pair values="6"` }, outer, plate]);
    const out = sameAfter(p, useOf(p, "pair"));
    const inBuild = out.program.filter((s) => s.name === BUILD).flatMap((s) => s.blocks);
    expect(inBuild.filter((b) => b.kind === "use" && b.args.name === "plate")).toHaveLength(2);
    expect(inBuild.some((b) => b.kind === "use" && b.args.name === "pair")).toBe(false);
  });

  test("a script used by its own script is made one level, and still builds the same", () => {
    const tower = { name: "tower", inputs: "n", text: `box name=floor w=10 d=10 h=2 z=n * 2\nif condition="n < 3"\n  use name=tower values="n + 1"` };
    const p = program([{ name: BUILD, text: `use name=tower values="0"` }, tower]);
    sameAfter(p, useOf(p, "tower"));
    // made again inside the script itself, where its own names are all in the surroundings
    const inside = program([{ name: BUILD, text: `use name=tower values="0"` }, tower]);
    const out = inlineUse(BLOCKS, inside, allBlocks(inside).filter((b) => b.kind === "use" && b.args.name === "tower")[1].id);
    expect("program" in out).toBe(true);
    if ("program" in out) {
      expect(out.renamed).toEqual({ n: "n2" });
      expect(made(out.program)).toEqual(made(inside));
    }
  });

  test("a hidden use makes blocks that are hidden, and they stay out of the picture", () => {
    const p = program([{ name: BUILD, text: `box name=base w=5 d=5 h=5\nuse name=plate values="10, 6"` }, plate]);
    allBlocks(p).find((b) => b.kind === "use")!.hidden = true;
    const out = make(p, useOf(p, "plate"));
    const build = out.program.find((s) => s.name === BUILD)!;
    expect(build.blocks.filter((b) => b.kind === "box").map((b) => b.hidden)).toEqual([undefined, true]);
    expect(made(out.program)).toEqual(made(p));
  });

  test("a script with no inputs puts only its blocks", () => {
    const p = program([{ name: BUILD, text: `use name=pin` }, { name: "pin", text: `cylinder name=pin r=2 h=10` }]);
    const out = sameAfter(p, useOf(p, "pin"));
    expect(out.program.find((s) => s.name === BUILD)!.blocks.map((b) => b.kind)).toEqual(["cylinder"]);
  });

  test("each use of a script can be made in turn, even when the first made names the second must not take", () => {
    const sets = { name: "stack", inputs: "n", text: `set name=gap value=n * 2\nbox name=a w=n d=n h=gap` };
    const p = program([{ name: BUILD, text: `use name=stack values="3"\nuse name=stack values="5"` }, sets]);
    const once = make(p, allBlocks(p).filter((b) => b.kind === "use")[0].id);
    const twice = make(once.program, useOf(once.program, "stack"));
    expect(made(twice.program)).toEqual(made(p));
    expect(twice.renamed).toEqual({ n: "n2", gap: "gap2" });
  });
});

describe("where it is not done", () => {
  const plate = { name: "plate", inputs: "w, h", text: `box name=plate w=w d=h h=2` };

  test("no such block, a block that is not a use, no such script, or the wrong number of values", () => {
    const p = program([{ name: BUILD, text: `box name=b\nuse name=nothing values="1"\nuse name=plate values="1"` }, plate]);
    const refused = (id: string) => {
      const out = inlineUse(BLOCKS, p, id);
      expect("refused" in out).toBe(true);
      return out;
    };
    refused("zz");
    refused(allBlocks(p).find((b) => b.kind === "box")!.id);
    refused(useOf(p, "nothing"));
    refused(useOf(p, "plate"));
    // build is not a script that can be used
    const self = program([{ name: BUILD, text: `use name=build` }]);
    expect("refused" in inlineUse(BLOCKS, self, useOf(self, "build"))).toBe(true);
  });

  test("a script with nothing in it and no inputs", () => {
    const p = program([{ name: BUILD, text: `use name=empty` }, { name: "empty", text: `` }]);
    expect("refused" in inlineUse(BLOCKS, p, useOf(p, "empty"))).toBe(true);
  });

  test("a script that reads a global that the script around the use has its own value for", () => {
    const reads = { name: "reads", text: `box name=r w=size d=size h=size` };
    const p = program([{ text: `set name=size value=10` }, { name: BUILD, text: `set name=size value=3\nuse name=reads` }, reads]);
    const out = inlineUse(BLOCKS, p, useOf(p, "reads"));
    expect("refused" in out && out.refused).toMatch(/size/);
    // the same use, where the script around it leaves the global alone
    const fine = program([{ text: `set name=size value=10` }, { name: BUILD, text: `use name=reads` }, reads]);
    sameAfter(fine, useOf(fine, "reads"));
  });

  test("a script that gives a value to a name that is also a global", () => {
    const sets = { name: "sets", text: `set name=size value=3\nbox name=r w=size d=size h=size` };
    const p = program([{ text: `set name=size value=10` }, { name: BUILD, text: `use name=sets\nbox name=after w=size d=size h=size z=20` }, sets]);
    const out = inlineUse(BLOCKS, p, useOf(p, "sets"));
    expect("refused" in out && out.refused).toMatch(/size/);
  });

  test("a block around the use that cannot hold what the script has, while one that can is made", () => {
    // an extrude holds flat shapes only, so a script that makes a solid cannot go in it
    const flat = { name: "outline", inputs: "w", text: `rectangle u=0 v=0 w=w h=w` };
    const solid = { name: "block", text: `box name=b` };
    const fits = program([{ name: BUILD, text: `extrude name=e height=5\n  use name=outline values="6"` }, flat, solid]);
    sameAfter(fits, useOf(fits, "outline"));
    const wrong = program([{ name: BUILD, text: `extrude name=f height=5\n  use name=block` }, flat, solid]);
    expect("refused" in inlineUse(BLOCKS, wrong, useOf(wrong, "block"))).toBe(true);
  });
});

describe("what the examples build", () => {
  /** The examples that use scripts from `build` */
  const withUses = ["ball-stud-mount", "limited-ball-joint", "ball-and-socket", "c-socket-ball-joint", "hinge", "four-bar-linkage", "chain-links", "spur-gears"].filter((id) => EXAMPLES.some((e) => e.id === id));

  test("there are examples that use scripts to try this on", () => {
    expect(withUses.length).toBeGreaterThanOrEqual(4);
  });

  test.each(withUses)("%s: every use in build, made one after another, builds the same", (id) => {
    let p = structuredClone(EXAMPLES.find((e) => e.id === id)!.program) as Program;
    const build = () => p.find((s) => s.name === BUILD)!;
    const uses = blocksWithin(build().blocks).filter((b) => b.kind === "use" && p.some((s) => s.name === b.args.name));
    expect(uses.length).toBeGreaterThan(0);
    const before = made(p);
    for (const use of uses) {
      const out = inlineUse(BLOCKS, p, use.id);
      if ("refused" in out) throw new Error(`${id}: ${out.refused}`);
      p = out.program;
    }
    expect(validateProgram(BLOCKS, p)).toBeUndefined();
    // a use makes one shape of what its script makes, so what is merged is what is the same
    expect(made(p).all).toEqual(before.all);
  }, 120_000);
});
