import { describe, expect, test } from "vitest";
import { canDisable, canHide } from "../src/cadfly/cad/commandTable";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { COMMANDS, meaningOf, BLOCKS } from "../src/cadfly/cad/blocks";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import type { Block } from "blockspression/src/language/types";
import { oneScript } from "./helpers/slotBlocks";
import { sharedKernel } from "./helpers/kernel";
import { ids } from "./helpers/slotBlocks";
import { showsEye, showsPower } from "blockspression/src/language/modes";
import { validateProgram } from "blockspression/src/language/format";

/**
 * The table of block kinds itself: every kind is complete, consistent and has
 * what its fields need.
 */

const k = await sharedKernel();

const run = (...blocks: Block[]) => runProgram(k, oneScript(blocks));
const names = (r: RunResult) => r.shapes.map((s) => s.name);

describe("the command list itself", () => {
  test("every command is well formed", () => {
    const ids = new Set<string>();
    for (const c of COMMANDS) {
      expect(ids.has(c.id), `${c.id} is listed twice`).toBe(false);
      ids.add(c.id);
      const paramIds = new Set<string>();
      for (const p of c.params) {
        expect(paramIds.has(p.id), `${c.id}.${p.id} is listed twice`).toBe(false);
        paramIds.add(p.id);
        if (p.type.kind === "flag") expect(typeof p.default).toBe("boolean");
        else expect(typeof p.default).toBe("string");
        if (p.type.kind === "choice") expect(p.type.options.map((o) => o.value)).toContain(p.default);
      }
      for (const kind of c.inner ?? []) expect(BLOCKS.command(kind), `${c.id} holds unknown ${kind}`).toBeDefined();
      // a block either does something, or makes a shape, or is a piece of a bigger block
      expect([meaningOf(c.id)?.run, meaningOf(c.id)?.make, c.piece].filter(Boolean).length, `${c.id} should have exactly one of run, make or piece`).toBe(1);
      if (c.buildsInner) expect(meaningOf(c.id)?.make && c.inner, `${c.id} builds its inner blocks, so it needs make and inner`).toBeTruthy();
    }
  });

  test("a blank block has every field at its default", () => {
    const blank = BLOCKS.blank("extrude", "x1");
    const extrude = BLOCKS.command("extrude")!;
    expect(blank).toEqual({ id: "x1", kind: "extrude", args: Object.fromEntries(extrude.params.map((p) => [p.id, p.default])), inner: [] });
    expect(Object.keys(blank.args).length).toBeGreaterThan(3);
    expect(() => BLOCKS.blank("nope", "x2")).toThrow(/no such command/);
  });

  test("a blank program built from blank blocks runs (except where something has to go inside)", () => {
    const r = runProgram(k, oneScript([CAD_BLOCKS.blank("box", "1"), CAD_BLOCKS.blank("sphere", "2"), CAD_BLOCKS.blank("cylinder", "3")]));
    expect(r.problem).toBeUndefined();
    expect(names(r)).toEqual(["box", "sphere", "cylinder"]);
  });
});

describe("which blocks may be hidden or switched off", () => {
  test("a command is marked as making a shape exactly when its meaning can build one", () => {
    for (const c of COMMANDS) expect(c.shape === true, c.id).toBe(meaningOf(c.id)?.make !== undefined);
  });

  test("only a block that makes a shape of its own may be hidden", () => {
    for (const c of COMMANDS) {
      // a piece of a bigger block never makes a shape (the check above says a command is only one of run, make, piece)
      expect(canHide(c), c.id).toBe(meaningOf(c.id)?.make !== undefined && !c.observer);
    }
    expect(COMMANDS.filter(canHide).map((c) => c.id)).toContain("box");
    for (const id of ["set", "measure", "vertex", "face", "point"]) expect(canHide(BLOCKS.command(id)!), id).toBe(false);
  });

  test("only a block that changes what is inside it may be switched off", () => {
    for (const c of COMMANDS) expect(canDisable(c), c.id).toBe(c.modifier === true);
    expect(COMMANDS.filter(canDisable).map((c) => c.id)).toContain("transform");
  });

  test("the eye, the power switch and the file format all follow the same rules", () => {
    for (const c of COMMANDS) {
      const def = CAD_BLOCKS.type(c.id);
      if (!def) continue; // the sections of a solid or a loft and the else of an if are slots, not block types
      // a block that is hidden (or disabled) always shows its switch, in any mode, so the rule is what the switch is for
      expect(showsEye(def, undefined, { id: "b1", kind: c.id, args: {}, hidden: true }), c.id).toBe(canHide(c));
      expect(showsPower(def, undefined, { id: "b1", kind: c.id, args: {}, disabled: true }), c.id).toBe(canDisable(c));
      // the format accepts the flag exactly where the rule allows it
      const flagged = (flag: "hidden" | "disabled") => () => validateProgram(CAD_BLOCKS, [{ id: "s1", name: "build", blocks: [{ id: "b1", kind: c.id, args: {}, [flag]: true }] }]);
      if (c.piece) continue; // a piece cannot be at the top of a script, which the format would say first
      if (canHide(c)) expect(flagged("hidden"), c.id).not.toThrow();
      else expect(flagged("hidden"), c.id).toThrow(/cannot be hidden/);
      if (canDisable(c)) expect(flagged("disabled"), c.id).not.toThrow();
      else expect(flagged("disabled"), c.id).toThrow(/cannot be disabled/);
    }
  });
});
