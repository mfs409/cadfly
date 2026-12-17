import { describe, expect, test } from "vitest";
import { checkDefinitions } from "blockspression/src/language/definitions";
import { COMMANDS } from "../src/cadfly/cad/blocks";
import { cadDefinitions } from "../src/cadfly/cad/definitions";

/**
 * CADFly's blocks written as block definitions: complete and consistent, and
 * the parts of a block that the table keeps as blocks of their own (the
 * vertices of a solid, the bottom of a loft) are slots.
 */

const defs = cadDefinitions();
const type = (id: string) => defs.blocks.find((b) => b.id === id)!;

describe("CADFly's block definitions", () => {
  test("they have nothing wrong with them", () => {
    expect(checkDefinitions(defs)).toEqual([]);
  });

  test("every command is a block type, except the ones that became slots or a branch", () => {
    const folded = ["else", "vertices", "faces", "bottom", "top", "base", "clear", "fill"];
    const expected = COMMANDS.map((c) => c.id).filter((id) => !folded.includes(id));
    expect(defs.blocks.map((b) => b.id).filter((id) => expected.includes(id))).toEqual(expected);
    for (const id of folded) expect(defs.blocks.some((b) => b.id === id), id).toBe(false);
  });

  test("a solid has a slot of vertices that starts with some and a slot of faces that starts empty, with a button", () => {
    const [vertices, faces] = type("solid").slots!;
    expect([vertices.id, faces.id]).toEqual(["vertices", "faces"]);
    expect(vertices.accepts).toEqual(["vertex", "setVertex", "repeatVertex", "ifVertex"]);
    expect(faces.accepts).toEqual(["face"]);
    expect(vertices.fill!.length).toBeGreaterThanOrEqual(4);
    expect(vertices.fill!.every((b) => b.kind === "vertex")).toBe(true);
    expect(faces.fill).toBeUndefined();
    expect(faces.button?.id).toBe("hull");
  });

  test("a loft has a bottom and a top, an if has a then and an else, and a sweep has a shape and a path", () => {
    expect(type("loft").slots!.map((s) => s.id)).toEqual(["bottom", "top"]);
    expect(type("if").slots!.map((s) => s.id)).toEqual(["then", "else"]);
    expect(type("sweep").slots!.map((s) => s.id)).toEqual(["shape", "path"]);
  });

  test("a repeat, an if and a set are one palette entry with a block type for each kind of place", () => {
    for (const kind of ["set", "repeat", "if"]) {
      expect(defs.palette.find((e) => e.id === kind)!.variants).toEqual([kind, `${kind}Point`, `${kind}Vertex`]);
    }
    expect(type("repeatPoint").slots![0].accepts).toEqual(["point", "setPoint", "repeatPoint", "ifPoint"]);
    expect(type("polygon").slots![0].accepts).toEqual(["point", "setPoint", "repeatPoint", "ifPoint"]);
  });

  test("a script holds blocks for shapes, and a global script holds only set", () => {
    expect(defs.rules.accepts).toContain("repeat");
    expect(defs.rules.accepts).not.toContain("repeatPoint");
    expect(defs.rules.accepts).not.toContain("vertex");
    expect(defs.rules.globals).toEqual(["set"]);
  });
});
