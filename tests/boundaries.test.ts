import { readdirSync, readFileSync } from "node:fs";
import { join, normalize, relative, dirname } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * The layers the block editor is being split into, and the rules between them.
 * The core is the block language: the program model, what each kind of block
 * is, the editing operations, block text, the expression language and the file
 * envelope. The editor is what draws and edits blocks on a canvas, and the small
 * helpers it needs. The core imports nothing but itself, and the editor imports
 * only itself and the core. What a block builds, and how a program runs, is
 * CADFly's own and lives apart from both.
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

/**
 * The assistant's mechanism: block text, ops, the prompt, retries, the reply
 * schema, the model backends and the domain it is given. What it says about
 * CADFly's blocks comes in through that domain, from CADFly's side.
 */
const ASSISTANT_MECHANISM = ["assistant", "backend", "blocktext", "domain", "gemini", "ops", "prompt", "retry", "schema"].map((name) => `assistant/${name}.ts`);
const inAssistant = (file: string) => ASSISTANT_MECHANISM.includes(file);

/** Every import that leaves the layer of the file that has it, as "from -> to". */
function leaks(layer: (file: string) => boolean, allowed: (file: string) => boolean): string[] {
  return [...FILES].filter(layer).flatMap((file) => importsOf(file).filter((t) => !allowed(t)).map((t) => `${file} -> ${t}`)).sort();
}

/**
 * The files outside `app/` and `cad/` that name CADFly's block set directly:
 * the examples, which are written for it, and the menu that adds one. The editor,
 * the layout, the edit functions and the assistant are given a set instead.
 */
const KNOWN_BLOCKS_USERS = ["examples/read.ts", "ui/menus.ts"];

describe("the layers of the block editor", () => {
  test("the core imports only the core", () => {
    expect(leaks(inCore, inCore)).toEqual([]);
  });

  test("the editor imports only the editor and the core", () => {
    expect(leaks(inEditor, (t) => inEditor(t) || inCore(t))).toEqual([]);
  });

  test("the assistant's mechanism imports only itself and the core", () => {
    expect(leaks(inAssistant, (t) => inAssistant(t) || inCore(t))).toEqual([]);
  });

  test("the editor has no Vue components in it", () => {
    for (const file of FILES) if (inEditor(file)) expect(file.endsWith(".vue"), file).toBe(false);
  });

  test("only the page's own files, and those listed, name CADFly's block set", () => {
    const users = [...FILES].filter((f) => !f.startsWith("app/") && !f.startsWith("cad/") && /\bBLOCKS\b/.test(readFileSync(join(SOURCE, f), "utf8"))).sort();
    expect(users).toEqual(KNOWN_BLOCKS_USERS);
  });
});
