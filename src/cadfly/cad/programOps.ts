import { RESERVED } from "blockspression/src/language/expr";
import { inputNames, splitValues } from "blockspression/src/language/names";
import { blocksWithin, canHold, canHoldInScript, childLists, findBlock, findBuildIndex, freshScriptId, idCounter, isGlobalScript } from "blockspression/src/language/program";
import { BUILD, type Block, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "./blocks";
import { CAD_BLOCKS } from "./definitions";
import { baseKind } from "./flow";

/**
 * The operations on a program that depend on what CADFly's blocks mean (what a
 * `use` runs, what a `set` or a `measure` names, which fields name files), and
 * so are not the editor's. Each returns a fresh program and leaves the one it
 * was given as it was.
 */

/** What `inlineUse` did: the new program, or why it was not done */
export type InlinedProgram = { program: Program; renamed: Record<string, string> } | { refused: string };

/** The ends of the names that a `measure` block sets (`part_w`, `part_x0`, ...) */
const MEASURE_ENDS = ["w", "d", "h", "x0", "x1", "y0", "y1", "z0", "z1"];

/** Matches a word in an expression, whatever it is a name of */
const WORD_IN_EXPRESSION = /(?<![\w.])[A-Za-z_]\w*(?!\w)/g;

/** The names a `measure` block with this name sets: the name itself, and the name with each end */
function measureNames(prefix: string): string[] {
  return [prefix, ...MEASURE_ENDS.map((end) => `${prefix}_${end}`)];
}

/**
 * Give every block, the ones inside others too, a new id.
 *
 * @param blocks The blocks, which are changed in place.
 * @param nextId Gives a new id each time it is called.
 */
function renumber(blocks: Block[], nextId: () => string): void {
  for (const block of blocks) {
    block.id = nextId();
    for (const list of childLists(block)) renumber(list, nextId);
  }
}

/**
 * Every word in an expression that is the name of a variable: not a number's
 * letter (`1e3`), not a function being called (`max(`), not a word that has a
 * meaning of its own (`pi`, `and`).
 *
 * @param text The expression.
 */
function variableWords(text: string): string[] {
  return [...text.matchAll(WORD_IN_EXPRESSION)].filter((m) => !RESERVED.has(m[0]) && text[m.index + m[0].length] !== "(").map((m) => m[0]);
}

/**
 * Change the names in an expression: the variables for which `to` has a new
 * name.
 *
 * @param text The expression.
 * @param to The new name of each variable that is renamed.
 */
function renameInExpression(text: string, to: ReadonlyMap<string, string>): string {
  return text.replace(WORD_IN_EXPRESSION, (word, offset: number) => (to.has(word) && !RESERVED.has(word) && text[offset + word.length] !== "(" ? to.get(word)! : word));
}

/** What `rewriteNames` does to each kind of field that holds names */
interface NameRewrite {
  /** Given the text of an expression field, the text to put there */
  expression: (text: string) => string;
  /** Given the name in a field that names a variable, the name to put there */
  variable: (name: string) => string;
  /** Given the name of a script (the name field of a `use`), the name to put there */
  script: (name: string) => string;
}

/**
 * Visit every field of the blocks (and the blocks inside them) that holds a
 * name, and give it a new value.
 *
 * @param blocks The blocks, which are changed in place.
 * @param how What to do to the text of each kind of field that holds names.
 */
function rewriteNames(blocks: Block[], how: NameRewrite): void {
  for (const block of blocks) {
    const kind = baseKind(block.kind);
    for (const param of BLOCKS.command(kind)?.params ?? []) {
      const value = block.args[param.id];
      if (typeof value !== "string") continue;
      if (param.type.kind === "expr") block.args[param.id] = how.expression(value);
      // a measure block's name is the start of the names it makes, not a variable
      else if (param.type.kind === "var" && kind !== "measure") block.args[param.id] = how.variable(value);
      else if (kind === "use" && param.id === "name") block.args[param.id] = how.script(value);
      else if (kind === "use" && param.id === "values") block.args[param.id] = how.expression(value);
    }
    for (const list of childLists(block)) rewriteNames(list, how);
  }
}

/**
 * Every variable name the blocks mention, in expressions and in the fields that
 * hold a name, and every name a `measure` in them sets.
 *
 * @param blocks The blocks (not changed), with the blocks inside them.
 * @param definedOnly Give only the names the blocks give a value to (a `set`,
 *                    a counter, a `measure`), not the names they only read.
 */
function namesIn(blocks: Block[], definedOnly = false): Set<string> {
  const names = new Set<string>();
  // the visit only reads: each callback hands back what it was given
  const copy = structuredClone(blocks);
  rewriteNames(copy, { expression: (t) => (definedOnly || variableWords(t).forEach((w) => names.add(w)), t), variable: (n) => (names.add(n), n), script: (n) => n });
  for (const b of blocksWithin(copy)) if (b.kind === "measure" && typeof b.args.name === "string") measureNames(b.args.name).forEach((n) => names.add(n));
  return names;
}

/** The names of the global variables a program sets: the `set` blocks of its global scripts */
function globalNames(program: Program): string[] {
  return program.filter(isGlobalScript).flatMap((s) => s.blocks.filter((b) => b.kind === "set").map((b) => String(b.args.name)));
}

/**
 * The first name of the form `base2`, `base3`, ... that is not taken.
 *
 * @param base The name it starts from.
 * @param taken The names that cannot be used.
 */
function freeName(base: string, taken: ReadonlySet<string>): string {
  let n = 2;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/**
 * The name for the script that holds an added program's `build`: the name of
 * the program with anything that is not a letter or digit turned into `_`
 * ("Dowel joint" is `dowel_joint`).
 *
 * @param title What the added program is called.
 */
function scriptNameFor(title: string): string {
  const words = title.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(words) ? words : `part_${words}`.replace(/_$/, "");
}

/**
 * Take the place of a `use` block with the blocks of the script it uses, which
 * is what the "Make" button on a `use` does. The blocks come in a cluster, in
 * the same place, and the cluster starts with a `set` for each input of the
 * script, with the value (as written, an expression) that the `use` gave it.
 * The script itself is left as it is.
 *
 * A `use` runs its script where it sees only the global variables, and the
 * cluster runs among the variables of the script that held the `use`, so a
 * name could mean something else after the change. Everything the cluster
 * gives a value to (the inputs, the variables its `set` blocks make, the names
 * its `measure` blocks make) keeps its name unless the script that held the
 * `use`, a global variable or the `use`'s own values already mention it, and
 * is then renamed (`width` to `width2`) everywhere in the cluster. A counter of
 * a `repeat` needs no renaming, since it exists only inside its `repeat`.
 * Nothing is done where that cannot be enough, so that the result always makes
 * what the `use` made:
 *
 * - The script reads a global variable that the script holding the `use` gives
 *   a value of its own (which the `use` did not see).
 * - The script gives a value to a variable that is also a global one.
 * - The blocks of the script cannot go where the `use` is (inside a block that
 *   takes only some kinds).
 * - The script has no blocks and no inputs.
 *
 * A `use` makes one shape of what its script makes, and the cluster does not:
 * at the top of `build` it makes the shapes as separate parts, as the `use`
 * already showed them. A hidden `use` makes a cluster that is hidden.
 *
 * @param program The program (not changed).
 * @param useId The id of the `use` block.
 * @returns The new program, and the names that were changed (old to new), or
 *          why nothing was done.
 */
export function inlineUse(program: Program, useId: string): InlinedProgram {
  const next = structuredClone(program);
  const found = findBlock(next, useId);
  if (!found || found.block.kind !== "use") return { refused: "there is no use block here" };
  const use = found.block;
  const scriptName = String(use.args.name ?? "");
  const script = next.find((s) => s.name === scriptName && s.name !== BUILD);
  if (!script) return { refused: `there is no script called "${scriptName}" to put here` };
  let inputs: string[];
  try {
    inputs = inputNames(script.inputs ?? "");
  } catch (e) {
    return { refused: `the inputs of the script ${scriptName} are not right: ${e instanceof Error ? e.message : String(e)}` };
  }
  const values = splitValues(String(use.args.values ?? ""));
  if (values.length !== inputs.length) return { refused: `${scriptName} needs ${inputs.length} value${inputs.length === 1 ? "" : "s"} but this use gives ${values.length}` };
  const body = structuredClone(script.blocks);
  if (!body.length && !inputs.length) return { refused: `the script ${scriptName} has nothing in it` };

  // what the cluster gives a value to, and what it only reads
  const sets = new Set(blocksWithin(body).filter((b) => baseKind(b.kind) === "set" && typeof b.args.name === "string").map((b) => String(b.args.name)));
  const measures = new Set(blocksWithin(body).filter((b) => b.kind === "measure" && typeof b.args.name === "string").map((b) => String(b.args.name)));
  const counters = new Set(blocksWithin(body).filter((b) => baseKind(b.kind) === "repeat" && typeof b.args.counter === "string").map((b) => String(b.args.counter)));
  const measured = new Set([...measures].flatMap(measureNames));
  const own = new Set([...inputs, ...sets, ...measured]);
  const bodyNames = namesIn(body);

  // what the use's surroundings have
  const holder = found.script;
  const holderNames = new Set([...namesIn(holder.blocks), ...(holder.inputs ? splitValues(holder.inputs) : [])]);
  const globals = new Set(globalNames(next));
  const surroundings = new Set([...holderNames, ...globals, ...namesIn(next.filter(isGlobalScript).flatMap((s) => s.blocks))]);

  // the script reads a global that the holding script has its own value for
  const holderDefines = new Set([...namesIn(holder.blocks, true), ...(holder.inputs ? splitValues(holder.inputs) : [])]);
  for (const name of bodyNames) {
    if (!own.has(name) && !counters.has(name) && !RESERVED.has(name) && holderDefines.has(name)) {
      return { refused: `the script ${scriptName} reads ${name}, a variable that this script also gives a value: after the change it would read that value instead` };
    }
  }
  for (const name of [...sets, ...measured]) {
    if (!inputs.includes(name) && globals.has(name)) return { refused: `the script ${scriptName} gives a value to ${name}, which is also a global variable: the change would hide the global one in this script` };
  }

  // rename what the surroundings already mention
  const taken = new Set<string>([...RESERVED, ...surroundings, ...bodyNames, ...inputs]);
  const renames = new Map<string, string>();
  for (const name of [...inputs, ...sets]) {
    if (!surroundings.has(name) || renames.has(name)) continue;
    const renamed = freeName(name, taken);
    taken.add(renamed);
    renames.set(name, renamed);
  }
  const measureRenames = new Map<string, string>();
  for (const prefix of measures) {
    if (!measureNames(prefix).some((n) => surroundings.has(n))) continue;
    let renamed = freeName(prefix, taken);
    while (measureNames(renamed).some((n) => taken.has(n))) renamed = freeName(renamed, taken);
    measureNames(renamed).forEach((n) => taken.add(n));
    measureRenames.set(prefix, renamed);
    for (const end of MEASURE_ENDS) renames.set(`${prefix}_${end}`, `${renamed}_${end}`);
  }
  const newName = (name: string) => renames.get(name) ?? name;
  rewriteNames(body, { expression: (t) => renameInExpression(t, renames), variable: newName, script: (n) => n });
  for (const b of blocksWithin(body)) if (b.kind === "measure" && measureRenames.has(String(b.args.name))) b.args.name = measureRenames.get(String(b.args.name))!;

  // the cluster: a set for each input, then the script's blocks, with new ids
  const nextId = idCounter(next, body);
  renumber(body, nextId);
  const cluster = [...inputs.map((name, i) => CAD_BLOCKS.with("set", nextId(), { name: newName(name), value: values[i] })), ...body];
  if (use.hidden === true) for (const b of body) if (BLOCKS.command(baseKind(b.kind))?.shape) b.hidden = true;

  const fits = found.parent && found.slotId !== null ? canHold(CAD_BLOCKS, cluster, found.parent.kind, found.slotId) : canHoldInScript(CAD_BLOCKS, cluster, holder);
  if (!fits) return { refused: `the blocks of the script ${scriptName} cannot go where this use is: the block around it does not take some of them` };

  found.siblings.splice(found.index, 1, ...cluster);
  const changed: Record<string, string> = {};
  for (const [from, to] of renames) if (inputs.includes(from) || sets.has(from)) changed[from] = to;
  for (const [from, to] of measureRenames) changed[from] = to;
  return { program: next, renamed: changed };
}

/**
 * Fill the faces of a solid with faces (each a list of vertex numbers): what
 * the "hull" button on a solid does. The faces are added after any already
 * there.
 *
 * @param program The program (not changed).
 * @param solidId The id of the solid.
 * @param faces The faces to add, each a list of vertex numbers.
 * @returns A new program (a copy of the one given, if there is no such block
 *          or no faces to add).
 */
export function fillFaces(program: Program, solidId: string, faces: number[][]): Program {
  const next = structuredClone(program);
  const found = findBlock(next, solidId);
  if (!faces.length || !found || found.block.kind !== "solid") return next;
  const nextId = idCounter(next);
  const slots = (found.block.slots ??= {});
  slots.faces = [...(slots.faces ?? []), ...faces.map((corners) => CAD_BLOCKS.with("face", nextId(), { corners: corners.join(" ") }))];
  return next;
}

/** How the blocks of an added program are put in */
export interface AddProgramOptions {
  /** What the added program is called, which names the script that holds its blocks */
  title: string;
  /**
   * Put the blocks straight at the end of `build`, not in a script of their
   * own. This is for a program that is only a `build`, added where scripts are
   * not offered; any other program is added with a script.
   */
  inline?: boolean;
  /** The STL files the project has: a program that imports one it lacks is refused */
  files?: Readonly<Record<string, string>>;
}

/**
 * Add another whole program (an example, say) to this one, so that both work
 * together and neither is disturbed:
 *
 * - Its named scripts join the program under fresh ids. One whose name the
 *   program already has is renamed (`hinge` to `hinge2`), and so is every `use`
 *   of it in the added program.
 * - Its global variables join as global scripts. One whose name is already a
 *   global of the program is renamed (`size` to `size2`) everywhere the added
 *   program says it, so the program's own variable keeps its value.
 * - Its `build` goes into a new named script, and a `use` of that script is
 *   added at the end of the program's `build`. (With `inline`, its blocks go
 *   there directly instead.)
 *
 * Every added block gets a new id. Nothing is changed unless all of it can be
 * added: it throws an Error otherwise, and the caller has the old program.
 *
 * @param program The program to add to (not changed).
 * @param other The program to add (not changed).
 * @param options What it is called, and how it goes in.
 * @returns The new program, and the name of the script that holds the added
 *          `build` if there is one.
 */
export function addProgram(program: Program, other: Program, options: AddProgramOptions): { program: Program; scriptName?: string } {
  const added = structuredClone(other);
  const missing = new Set<string>();
  for (const block of blocksWithin(added.flatMap((s) => s.blocks))) {
    for (const param of BLOCKS.command(baseKind(block.kind))?.params ?? []) {
      const value = block.args[param.id];
      if (param.type.kind === "file" && typeof value === "string" && value && !(options.files && value in options.files)) missing.add(value);
    }
  }
  if (missing.size) throw new Error(`it needs the STL file${missing.size === 1 ? "" : "s"} ${[...missing].join(", ")}, which this project does not have`);

  const build = added.find((s) => s.name === BUILD);
  const others = added.filter((s) => s !== build);
  const inline = options.inline === true && others.length === 0;

  // rename what clashes, in the added program only. First note every name the
  // added program uses (this visit only reads: each callback records what it is
  // given and hands it back unchanged), so a new name cannot collide with one.
  const used = new Set<string>(RESERVED);
  const words = (text: string) => variableWords(text).forEach((w) => used.add(w));
  for (const script of added) if (script.inputs) words(script.inputs);
  rewriteNames(added.flatMap((s) => s.blocks), { expression: (t) => (words(t), t), variable: (n) => (used.add(n), n), script: (n) => n });
  const existingGlobals = new Set(globalNames(program));
  for (const name of existingGlobals) used.add(name);
  const variableRenames = new Map<string, string>();
  for (const name of globalNames(added)) {
    if (!existingGlobals.has(name) || variableRenames.has(name)) continue;
    const renamed = freeName(name, used);
    used.add(renamed);
    variableRenames.set(name, renamed);
  }
  const takenScripts = new Set([...program, ...added].map((s) => s.name).filter((n): n is string => n !== undefined));
  const scriptRenames = new Map<string, string>();
  for (const script of others) {
    if (script.name === undefined || !program.some((s) => s.name === script.name)) continue;
    const renamed = freeName(script.name, takenScripts);
    takenScripts.add(renamed);
    scriptRenames.set(script.name, renamed);
  }
  const rename = (name: string) => scriptRenames.get(name) ?? name;
  const renameVariable = (name: string) => variableRenames.get(name) ?? name;
  for (const script of added) {
    if (script.name !== undefined && script.name !== BUILD) script.name = rename(script.name);
    if (script.inputs) script.inputs = renameInExpression(script.inputs, variableRenames);
    rewriteNames(script.blocks, { expression: (t) => renameInExpression(t, variableRenames), variable: renameVariable, script: rename });
  }

  // give everything added new ids, and put it in
  const next = structuredClone(program);
  const nextBlockId = idCounter(next, added.flatMap((s) => s.blocks));
  for (const script of added) renumber(script.blocks, nextBlockId);
  for (const script of others) {
    next.push({ ...script, id: freshScriptId(next) });
  }
  const buildBlocks = build?.blocks ?? [];
  const target = next[findBuildIndex(next)] ?? next[next.push({ id: freshScriptId(next), name: BUILD, blocks: [] }) - 1];
  if (inline) {
    target.blocks.push(...buildBlocks);
    return { program: next };
  }
  const base = scriptNameFor(options.title);
  const scriptName = takenScripts.has(base) ? freeName(base, takenScripts) : base;
  next.push({ id: freshScriptId(next), name: scriptName, blocks: buildBlocks });
  target.blocks.push(CAD_BLOCKS.with("use", nextBlockId(), { name: scriptName, values: "" }));
  return { program: next, scriptName };
}
