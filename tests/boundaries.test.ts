import { readdirSync, readFileSync } from "node:fs";
import { join, normalize, relative, dirname } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * The layers the block editor is being split into, and the rules between them.
 * The core is the block language: the program model, the block table, the edit
 * operations, block text and the file envelope. The editor is what draws and
 * edits blocks on a canvas, and the small helpers it needs. The core imports
 * nothing but itself, and the editor imports only itself and the core.
 *
 * The core does not obey that yet: it still imports the shape-making code. The
 * imports that break the rule are listed, and the list may only get shorter:
 * a new one fails, and so does one that was fixed but left on the list.
 */

/** The folder everything lives in. */
const SOURCE = join(__dirname, "..", "src", "cadfly");

/** Every source file under a folder, as paths from the source folder. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "public" ? [] : sourceFiles(path);
    return /\.(ts|vue)$/.test(entry.name) ? [relative(SOURCE, path)] : [];
  });
}

/** Every file, so that an import can be resolved to one. */
const FILES = new Set(sourceFiles(SOURCE));

/** The files a file imports, as paths from the source folder (packages it imports are not files here). */
function importsOf(file: string): string[] {
  const text = readFileSync(join(SOURCE, file), "utf8");
  const found = new Set<string>();
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']*)["']/g)) {
    const target = normalize(join(dirname(file), m[1]));
    const resolved = [`${target}.ts`, join(target, "index.ts"), target].find((c) => FILES.has(c));
    if (resolved) found.add(resolved);
  }
  return [...found].sort();
}

/** The block language. */
const inCore = (file: string) => file.startsWith("language/");

/** What draws and edits blocks on a canvas, with the helpers it uses. */
const EDITOR_HELPERS = ["canvaspoint", "dom", "gestures", "icons", "piecemath", "pool", "rules", "surface", "theme", "tokens", "wheel", "wrap"].map((name) => `ui/${name}.ts`);
const inEditor = (file: string) => file.startsWith("ui/editor/") || file.startsWith("ui/layout/") || EDITOR_HELPERS.includes(file);

/** Every import that leaves the layer of the file that has it, as "from -> to". */
function leaks(layer: (file: string) => boolean, allowed: (file: string) => boolean): string[] {
  return [...FILES].filter(layer).flatMap((file) => importsOf(file).filter((t) => !allowed(t)).map((t) => `${file} -> ${t}`)).sort();
}

/**
 * The core's imports of other layers that are still there, to be taken out and
 * removed from this list. They are of three kinds: the shape-making meaning of
 * each block kind (its `make` and `run`), the machinery that runs a program,
 * and the expression language and result types that the program model uses.
 */
const KNOWN_CORE_LEAKS: string[] = [
  "language/commands/entries/code.ts -> cad/meaning.ts",
  "language/commands/entries/combine.ts -> cad/meaning.ts",
  "language/commands/entries/combine.ts -> geometry/kernel.ts",
  "language/commands/entries/place.ts -> cad/meaning.ts",
  "language/commands/entries/place.ts -> geometry/arrange.ts",
  "language/commands/entries/place.ts -> geometry/finish.ts",
  "language/commands/entries/place.ts -> geometry/kernel.ts",
  "language/commands/entries/shapes.ts -> cad/meaning.ts",
  "language/commands/entries/shapes.ts -> geometry/kernel.ts",
  "language/commands/entries/shapes.ts -> geometry/polyhedron.ts",
  "language/commands/entries/shapes.ts -> geometry/stl.ts",
  "language/commands/entries/sketch.ts -> cad/meaning.ts",
  "language/commands/entries/sketch.ts -> geometry/fonts.ts",
  "language/commands/entries/sketch.ts -> geometry/kernel.ts",
  "language/commands/entries/sketch.ts -> geometry/sketch.ts",
  "language/commands/entries/sketch.ts -> geometry/sweep.ts",
  "language/commands/entries/sketch.ts -> geometry/vec.ts",
  "language/commands/helpers.ts -> cad/meaning.ts",
  "language/commands/helpers.ts -> geometry/fonts.ts",
  "language/commands/helpers.ts -> geometry/kernel.ts",
  "language/commands/helpers.ts -> geometry/sketch.ts",
  "language/commands/index.ts -> cad/meaning.ts",
  "language/env.ts -> cad/files.ts",
  "language/env.ts -> geometry/kernel.ts",
  "language/format.ts -> cad/files.ts",
  "language/run.ts -> cad/files.ts",
  "language/run.ts -> geometry/clearance.ts",
  "language/run.ts -> geometry/kernel.ts",
  "language/types.ts -> geometry/kernel.ts",
];

/** Does this file look up a block kind in the block set that is installed for everyone, in code (not in a comment)? */
function usesInstalledSet(file: string): boolean {
  const lines = readFileSync(join(SOURCE, file), "utf8").split("\n");
  return lines.some((l) => !/^\s*(\*|\/\/|\/\*)/.test(l) && /\b(commandById|blankBlock|blockWith)\(/.test(l));
}

/**
 * The files that still look kinds up in the installed block set, and not in the
 * set they were given. They are to be given a set, one layer at a time, and
 * removed from this list, until the installed set can go.
 */
const KNOWN_INSTALLED_SET_USERS = [
  "language/commands/entries/code.ts",
  "language/commands/entries/combine.ts",
  "language/commands/entries/shapes.ts",
  "language/commands/entries/sketch.ts",
  "language/commands/helpers.ts",
  "language/run.ts",
];

/**
 * The files outside the page's own that name CADFly's block set directly: the
 * examples, which are written for it, and the menu that adds one. The editor,
 * the layout, the edit functions and the assistant are given a set instead.
 */
const KNOWN_BLOCKS_USERS = ["assistant/workedExamples.ts", "examples/read.ts", "ui/menus.ts"];

describe("the layers of the block editor", () => {
  test("the core imports only the core, except for what is listed", () => {
    expect(leaks(inCore, inCore)).toEqual(KNOWN_CORE_LEAKS);
  });

  test("the editor imports only the editor and the core", () => {
    expect(leaks(inEditor, (t) => inEditor(t) || inCore(t))).toEqual([]);
  });

  test("the editor has no Vue components in it", () => {
    for (const file of FILES) if (inEditor(file)) expect(file.endsWith(".vue"), file).toBe(false);
  });

  test("only the files listed look kinds up in the installed block set", () => {
    const users = [...FILES].filter((f) => f !== "language/commands/lookup.ts" && usesInstalledSet(f)).sort();
    expect(users).toEqual(KNOWN_INSTALLED_SET_USERS);
  });

  test("only the page's own files, and those listed, name CADFly's block set", () => {
    const users = [...FILES].filter((f) => !f.startsWith("app/") && !f.startsWith("language/commands/") && /\bBLOCKS\b/.test(readFileSync(join(SOURCE, f), "utf8"))).sort();
    expect(users).toEqual(KNOWN_BLOCKS_USERS);
  });
});
