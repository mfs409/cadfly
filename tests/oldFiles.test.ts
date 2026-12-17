import { describe, expect, test } from "vitest";
import { validateProgram } from "blockspression/src/language/format";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { readProject, upgradeProgram } from "../src/cadfly/cad/oldFiles";
import { toText } from "../src/cadfly/cad/textLayout";
import { EXAMPLES } from "../src/cadfly/examples";

/**
 * Opening a project file of the first version, which kept the blocks inside a
 * block as one list: the parts of a solid or a loft were blocks of their own.
 * The files in these tests are written out as that version wrote them.
 */

/** A block as the first version wrote it: its parts are blocks of the one list. */
interface OldBlock {
  id: string;
  kind: string;
  args: Record<string, string | boolean>;
  inner?: OldBlock[];
  hidden?: boolean;
  disabled?: boolean;
  collapsed?: boolean;
}

/** An old block with an id, the fields it sets, and what is inside it. */
const old = (id: string, kind: string, args: Record<string, string | boolean> = {}, inner?: OldBlock[]): OldBlock => ({ id, kind, args, ...(inner ? { inner } : {}) });

/** An old program of just `build`, with these blocks. */
const oldBuild = (blocks: OldBlock[]) => [{ id: "s1", name: "build", blocks }];

/** The text of a file of the first version that holds this program. */
const fileOf = (program: unknown): string => JSON.stringify({ blocks: 1, program });

describe("a file of the first version is made into slots", () => {
  test("a solid's vertices and faces, a loft's ends and an if's else become slots, and a block among points is the form for the place", () => {
    const program = oldBuild([
      old("s", "solid", {}, [old("sv", "vertices", { show: true }, [old("v1", "vertex"), old("rv", "repeat", { times: "2", counter: "i" }, [old("v2", "vertex")])]), old("sf", "faces", { show: false }, [old("f1", "face", { corners: "1 2 3" })])]),
      old("l", "loft", {}, [old("lb", "bottom", {}, [old("r1", "rectangle")]), old("lt", "top", {}, [old("c1", "circle")])]),
      old("i", "if", { condition: "true" }, [old("b1", "box"), old("e", "else", {}, [old("b2", "box")])]),
      old("pg", "polygon", {}, [old("p1", "point"), old("rp", "repeat", { times: "2", counter: "i" }, [old("p2", "point")])]),
    ]);
    const [solid, loft, branch, polygon] = readProject(fileOf(program)).program[0].blocks;
    expect(solid.args).toMatchObject({ showVertices: true, showFaces: false });
    expect(solid.slots!.vertices.map((b) => b.kind)).toEqual(["vertex", "repeatVertex"]);
    expect(solid.slots!.vertices[1].slots!.do.map((b) => b.kind)).toEqual(["vertex"]);
    expect(solid.slots!.faces.map((b) => b.id)).toEqual(["f1"]);
    expect(Object.keys(loft.slots!)).toEqual(["bottom", "top"]);
    expect(loft.slots!.top.map((b) => b.id)).toEqual(["c1"]);
    expect(branch.slots!.then.map((b) => b.id)).toEqual(["b1"]);
    expect(branch.slots!.else.map((b) => b.id)).toEqual(["b2"]);
    expect(polygon.slots!.points.map((b) => b.kind)).toEqual(["point", "repeatPoint"]);
    expect(() => validateProgram(CAD_BLOCKS, [{ id: "s1", name: "build", blocks: [solid, loft, branch, polygon] }])).not.toThrow();
  });

  test("a sweep's one list is divided: what has a vertex in it is the path, the rest is the shape", () => {
    const sweep = old("sw", "sweep", {}, [old("c", "circle"), old("v1", "vertex"), old("r", "repeat", { times: "2", counter: "i" }, [old("v2", "vertex")]), old("rs", "repeat", { times: "2", counter: "i" }, [old("c2", "circle")])]);
    const [block] = readProject(fileOf(oldBuild([sweep]))).program[0].blocks;
    expect(block.slots!.shape.map((b) => [b.id, b.kind])).toEqual([["c", "circle"], ["rs", "repeat"]]);
    expect(block.slots!.path.map((b) => [b.id, b.kind])).toEqual([["v1", "vertex"], ["r", "repeatVertex"]]);
  });

  test("the flags of a block, and of a script, are kept", () => {
    const program = oldBuild([{ ...old("t", "transform", { x: "5" }, [old("b", "box")]), hidden: true, disabled: true, collapsed: true }]);
    Object.assign(program[0], { collapsed: true });
    const [script] = readProject(fileOf(program)).program;
    expect(script.collapsed).toBe(true);
    expect(script.blocks[0]).toMatchObject({ hidden: true, disabled: true, collapsed: true });
  });

  test("every built-in example, written out in the first version's layout, opens as the very same program", () => {
    for (const example of EXAMPLES) {
      const older = example.program.map((script) => ({ ...script, blocks: script.blocks.map(toText) }));
      const project = readProject(fileOf(older));
      expect(project.program, example.id).toEqual(example.program);
      expect(() => validateProgram(CAD_BLOCKS, project.program), example.id).not.toThrow();
    }
  });
});

describe("what is not a file of the first version", () => {
  test("the program of an older file that is not shaped like one is refused", () => {
    expect(() => upgradeProgram({})).toThrow(/not a block program file/);
    expect(() => upgradeProgram([{ id: "s1", blocks: [{ id: "b1", kind: "box", args: {}, inner: "x" }] }])).toThrow(/not a block program file/);
    expect(() => upgradeProgram([{ id: "s1", blocks: [{ id: "b1", kind: 4, args: {} }] }])).toThrow(/not a block program file/);
    expect(() => readProject(fileOf("nope"))).toThrow();
  });

  test("a block of an older file that holds what it should not is found when the program is checked, not when it is turned", () => {
    const program = oldBuild([old("b1", "box", {}, [old("b2", "box")])]);
    expect(() => readProject(fileOf(program))).toThrow(/box block has no slot/);
  });

  test("a file of the second version is read as it is, and one of an unknown version is refused", () => {
    const text = JSON.stringify({ blocks: 2, program: [{ id: "s1", name: "build", blocks: [{ id: "b", kind: "box", args: {} }] }] });
    expect(readProject(text).program[0].blocks[0].id).toBe("b");
    expect(() => readProject(JSON.stringify({ blocks: 3, program: [] }))).toThrow(/newer version/);
  });
});
