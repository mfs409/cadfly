import { describe, expect, test } from "vitest";
import { applyOps } from "../src/cadfly/assistant/ops";
import { buildMessages, examplesFor, systemPrompt } from "../src/cadfly/assistant/prompt";
import { WORKED_EXAMPLES } from "../src/cadfly/cad/workedExamples";
import { sharedKernel } from "./helpers/kernel";

import { BLOCKS, COMMANDS } from "../src/cadfly/cad/blocks";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { readProject } from "../src/cadfly/cad/oldFiles";
import { serializeProject } from "blockspression/src/language/format";
import { PartKind, layoutProgram } from "blockspression/src/ui/layout";
import { allowsScripts, canDropFree, hiddenEntriesUsed, offeredEntries, offers } from "blockspression/src/language/modes";
import { EVERYTHING, UI_MODES, modeByName } from "../src/cadfly/cad/modes";
import type { Block as SlotBlock } from "blockspression/src/language/types";
import { runProgram } from "../src/cadfly/cad/run";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";
import { ask } from "../src/cadfly/assistant/assistant";
import { CAD_ASSISTANT, checkerFor } from "../src/cadfly/cad/assistant";
import { ScriptedBackend } from "./helpers/scripted";
import { blk, box, oneScript, topBlocks } from "./helpers/slotBlocks";

/**
 * Modes: which blocks, switches and scripts the palette, the layout and the
 * assistant offer in each.
 */

const k = await sharedKernel();

const named = (n: string) => modeByName(n)!;
const measure = (t: string) => t.length * 0.1;

describe("the list of modes", () => {
  test("each has a unique name, and every block it names exists, once", () => {
    const names = UI_MODES.map((m) => m.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const { name, spec } of UI_MODES) {
      expect(new Set(spec.blocks).size, name).toBe(spec.blocks.length);
      for (const kind of spec.blocks) expect(BLOCKS.command(kind), `${name}: ${kind}`).toBeDefined();
    }
  });

  test("the modes grow: what an earlier mode offers, a later one offers too", () => {
    for (let i = 1; i < UI_MODES.length; i++) {
      for (const entry of offeredEntries(CAD_BLOCKS, UI_MODES[i - 1].spec)) expect(offers(CAD_BLOCKS, UI_MODES[i].spec, entry.variants[0]), `${UI_MODES[i].name}: ${entry.id}`).toBe(true);
    }
  });

  test("the last mode offers everything, and a mode can be found by name in any case", () => {
    expect(UI_MODES.at(-1)!.spec).toBe(EVERYTHING);
    expect(CAD_BLOCKS.types.every((t) => offers(CAD_BLOCKS, EVERYTHING, t.id))).toBe(true);
    expect(modeByName("  STARTER ")).toBe(named("Starter"));
    expect(modeByName("nonsense")).toBeUndefined();
  });

  test("the first mode is small, and a block it does not list is not offered", () => {
    const first = UI_MODES[0].spec;
    expect(offeredEntries(CAD_BLOCKS, first).length).toBeLessThan(offeredEntries(CAD_BLOCKS, undefined).length);
    expect(offers(CAD_BLOCKS, first, "extrude")).toBe(false);
    expect(offers(CAD_BLOCKS, undefined, "extrude")).toBe(true); // no mode: everything
  });

  test("every block a mode offers has a way to be placed: a palette tab for its category, and no piece without its holder", () => {
    for (const { name, spec } of UI_MODES) {
      if (offers(CAD_BLOCKS, spec, "polygon")) expect(offers(CAD_BLOCKS, spec, "point"), `${name}: a polygon needs points`).toBe(true);
    }
  });
});

describe("the shape of a mode", () => {
  test("the switches and scripts are settings of their own: no block kind can be mistaken for them", () => {
    const spec = { blocks: [], switches: true, scripts: true };
    expect(spec.blocks).not.toContain("scripts");
    expect(spec.blocks).not.toContain("switches");
    expect([...EVERYTHING.blocks].sort()).toEqual(COMMANDS.map((c) => c.id).sort());
    // and every entry of the palette is a block that it names
    for (const entry of CAD_BLOCKS.palette) expect(EVERYTHING.blocks, entry.id).toContain(entry.id);
  });

  test("each mode says whether it has the switches: only the first does not", () => {
    expect(UI_MODES.map((m) => [m.name, m.spec.switches])).toEqual([["First steps", false], ["Starter", true], ["Builder", true], ["Everything", true]]);
    expect(UI_MODES.map((m) => [m.name, m.spec.scripts])).toEqual([["First steps", false], ["Starter", false], ["Builder", true], ["Everything", true]]);
  });
});

describe("scripts in a mode", () => {
  test("the early modes have only build, and the later ones have scripts; with no mode there are scripts", () => {
    expect(allowsScripts(undefined)).toBe(true);
    expect(allowsScripts(named("First steps"))).toBe(false);
    expect(allowsScripts(named("Starter"))).toBe(false);
    expect(allowsScripts(named("Builder"))).toBe(true);
    expect(allowsScripts(EVERYTHING)).toBe(true);
    expect(named("Builder").scripts).toBe(true);
  });

  test("a later mode offers no define block: scripts take its place", () => {
    expect(CAD_BLOCKS.type("define")).toBeUndefined();
    for (const { spec } of UI_MODES) expect(Object.keys(spec.blocks)).not.toContain("define");
  });

  test("blocks dropped in empty space start a script only in a mode that has scripts, and only if a script takes them all", () => {
    const setBlock = blk("s", "set", { name: "w", value: "1" });
    const boxBlock = blk("b", "box");
    const vertex = blk("v", "vertex");
    for (const mode of [undefined, named("Builder"), EVERYTHING]) {
      expect(canDropFree(CAD_BLOCKS, mode, [setBlock])).toBe(true);
      expect(canDropFree(CAD_BLOCKS, mode, [setBlock, blk("t", "set")])).toBe(true);
      expect(canDropFree(CAD_BLOCKS, mode, [boxBlock])).toBe(true);
      expect(canDropFree(CAD_BLOCKS, mode, [setBlock, boxBlock])).toBe(true);
      expect(canDropFree(CAD_BLOCKS, mode, [vertex]), "a vertex belongs inside a polyhedron, not in a script of its own").toBe(false);
      expect(canDropFree(CAD_BLOCKS, mode, [])).toBe(false);
    }
    for (const mode of [named("First steps"), named("Starter")]) {
      expect(canDropFree(CAD_BLOCKS, mode, [setBlock]), "refused in an early mode, whatever the block").toBe(false);
      expect(canDropFree(CAD_BLOCKS, mode, [boxBlock])).toBe(false);
    }
  });

  test("the instructions to the model mention scripts only in a mode that has them", () => {
    expect(systemPrompt(CAD_ASSISTANT, { mode: named("First steps") })).not.toContain('"op":"script"');
    expect(systemPrompt(CAD_ASSISTANT, { mode: named("Starter") })).not.toContain("globals");
    expect(systemPrompt(CAD_ASSISTANT, { mode: named("Builder") })).toContain('"op":"script"');
    expect(systemPrompt(CAD_ASSISTANT, { mode: named("Builder"), compact: false })).toContain("Other scripts run only where a use block names them");
    expect(systemPrompt(CAD_ASSISTANT)).toContain('"op":"script"');
  });

  test("the examples that use scripts are offered only where they can be used", () => {
    const text = (mode: ReturnType<typeof named> | undefined) => JSON.stringify(examplesFor(CAD_ASSISTANT, mode).map((e) => e.ops));
    expect(text(named("Builder"))).toContain('"op":"script"');
    expect(text(named("First steps"))).not.toContain('"op":"script"');
    expect(text(named("Starter"))).not.toContain('"op":"script"');
  });
});

describe("what a block shows", () => {
  const first = named("First steps");
  const lay = (b: SlotBlock, mode?: ReturnType<typeof named>) => layoutProgram(CAD_BLOCKS, oneScript([b]), { x: 1, y: 2, width: 8, measure, mode }).blocks[0];
  const labels = (b: SlotBlock, mode?: ReturnType<typeof named>) => lay(b, mode).parts.filter((x) => x.kind === PartKind.Label).map((x) => x.text);

  test("a block that is offered shows every one of its fields, in every mode", () => {
    for (const mode of [first, named("Starter"), undefined]) expect(labels(blk("b1", "box"), mode)).toEqual(["width", "depth", "height", "at x", "y", "z"]);
  });

  test("a block of a kind the mode does not offer shows every field too: a mode never hides what is there", () => {
    expect(labels(blk("b1", "extrude"), first).length).toBeGreaterThan(1);
    expect(labels(blk("b1", "extrude"), first)).toEqual(labels(blk("b1", "extrude")));
  });

  test("a block has no chip after its fields, in any mode", () => {
    for (const mode of UI_MODES) expect(lay(blk("b1", "box"), mode.spec).parts.map((p) => p.kind)).not.toContain("more");
  });

  test("a union shows its name as a caption in every mode", () => {
    for (const mode of [first, undefined]) expect(lay(blk("b1", "union", { name: "box and pin" }, []), mode).parts.map((p) => p.kind)).toContain("caption");
  });

  test("a project saved with the old 'more' setting still loads, and does not write it back", () => {
    const old = JSON.parse(serializeProject(oneScript([box("b1")])));
    old.program[0].blocks[0].expanded = true;
    const loaded = readProject(JSON.stringify(old));
    expect("expanded" in loaded.program[0].blocks[0]).toBe(false);
    expect(serializeProject(loaded.program)).not.toContain("expanded");
  });
});

describe("layout in a mode", () => {
  const box = blk("b1", "box", { w: "40", d: "30", h: "5" });
  const lay = (blocks: SlotBlock[], mode?: ReturnType<typeof named>) => layoutProgram(CAD_BLOCKS, oneScript(blocks), { x: 1, y: 2, width: 8, measure, mode }).blocks[0];

  test("a block draws all its fields in every mode", () => {
    const labels = (mode?: ReturnType<typeof named>) => lay([box], mode).parts.filter((x) => x.kind === PartKind.Label).map((x) => x.text);
    expect(labels()).toEqual(["width", "depth", "height", "at x", "y", "z"]);
    expect(labels(named("First steps"))).toEqual(labels());
  });

  test("a block's word can be tapped to give it a caption in every mode, named or not", () => {
    const word = (b: SlotBlock, mode: ReturnType<typeof named>) => lay([b], mode).parts.find((x) => x.kind === PartKind.Word)!;
    expect(word(blk("b1", "union", {}, []), named("First steps")).captionParam?.id).toBe("name");
    expect(word(blk("b1", "union", { name: "joined" }, []), named("First steps")).captionParam?.id).toBe("name");
  });

  test("a block the mode hides is still drawn, with every field", () => {
    const l = lay([blk("b1", "extrude", {}, [])], named("First steps"));
    expect(l.parts.filter((x) => x.kind === PartKind.Label).map((x) => x.text)).toContain("twist");
  });
});

describe("the assistant in a mode", () => {
  const first = named("First steps");

  test("the instructions list only the blocks the mode offers, with all their fields", () => {
    const text = systemPrompt(CAD_ASSISTANT, { mode: first });
    expect(text).toContain("- box: ");
    expect(text).not.toContain("- extrude");
    expect(text).not.toContain("- repeat");
    expect(text).toMatch(/- box: [^\n]*w=width[^\n]*\./);
    expect(text).toMatch(/- box: [^\n]*\bx=/);
    expect(systemPrompt(CAD_ASSISTANT, { mode: first }).length).toBeLessThan(systemPrompt(CAD_ASSISTANT).length);
    expect(systemPrompt(CAD_ASSISTANT)).toContain("- extrude");
  });

  test("the worked examples are those that use only what the mode offers", () => {
    const some = examplesFor(CAD_ASSISTANT, first);
    expect(some.length).toBeGreaterThan(0);
    expect(some.length).toBeLessThan(WORKED_EXAMPLES.length);
    for (const ex of some) {
      const made = applyOps(CAD_TEXT, ex.program, ex.ops).program;
      expect(hiddenEntriesUsed(CAD_BLOCKS, made, first), ex.user).toEqual([]);
    }
    expect(examplesFor(CAD_ASSISTANT, undefined)).toBe(WORKED_EXAMPLES);
    expect(buildMessages({ domain: CAD_ASSISTANT, program: [], history: [], mode: first }, "a box").examplesOffered).toBe(some.length);
  });

  test("a block the mode hides cannot be added, and the message says what can", () => {
    expect(() => applyOps(CAD_TEXT, [], [{ op: "append", blocks: "extrude" }], { mode: first })).toThrow(/the extrude block is not available now \(the blocks you may use are .*box.*\)/);
    expect(() => applyOps(CAD_TEXT, [], [{ op: "append", blocks: "box nope=5" }], { mode: first })).toThrow(/box block has no field "nope" \(its fields are name, w, d, h, x, y, z\)/);
    expect(applyOps(CAD_TEXT, [], [{ op: "append", blocks: "box x=5" }], { mode: first }).program).toHaveLength(1);
    expect(() => applyOps(CAD_TEXT, [], [{ op: "wrap", blocks: ["b1"], holder: "extrude" }], { mode: first })).toThrow();
    expect(applyOps(CAD_TEXT, [], [{ op: "append", blocks: "box w=5" }], { mode: first }).program).toHaveLength(1);
    // with no mode, anything goes
    expect(applyOps(CAD_TEXT, [], [{ op: "append", blocks: "extrude" }]).program).toHaveLength(1);
  });

  test("a hidden block can be edited when it is already there: a mode limits what is added", () => {
    const p = oneScript([blk("b1", "extrude", { height: "5" }, [blk("b2", "rectangle")])]);
    expect(applyOps(CAD_TEXT, p, [{ op: "set", block: "b1", field: "height", value: "8" }], { mode: first }).program[0].blocks[0].args.height).toBe("8");
  });

  test("ask() holds the model to the mode: it is told, and gets a repair round", async () => {
    const backend = new ScriptedBackend([
      JSON.stringify({ ops: [{ op: "append", blocks: "extrude height=5\n  rectangle" }], reply: "Made a plate." }),
      JSON.stringify({ ops: [{ op: "append", blocks: "box w=40 d=30 h=5" }], reply: "Made a box." }),
    ]);
    const out = await ask(backend, checkerFor(k), { domain: CAD_ASSISTANT, program: [], history: [], mode: first }, "a plate");
    expect(out.ok).toBe(true);
    expect(out.attempts).toBe(2);
    expect(out.tries[0].problem?.message).toMatch(/the extrude block is not available now/);
    expect(topBlocks(out.program).map((b) => b.kind)).toEqual(["box"]);
    expect(runProgram(k, out.program).problem).toBeUndefined();
  });
});
