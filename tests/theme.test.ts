import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import {
  BLOCK_COLOR_NAMES,
  FIELD_COLOR_NAMES,
  INFO_COLOR_NAMES,
  LIST_COLOR_NAMES,
  themeFromTokens,
  tokenPart,
} from "blockspression/src/ui/theme";
import { colorNumber, fullHex } from "blockspression/src/ui/tokens";
import { viewColorsFromTokens } from "../src/cadfly/ui/view/colors";
import { theme, themeCss, tokens, viewColors } from "./helpers/theme";
import { parseTokens, tokensFromCss } from "./helpers/tokens";

/*
 * The colors of the app: that the style sheet is the one place that names
 * them, that the theme and the view's colors read it, and that every color it
 * gives is a real one. What it all looks like is checked by hand, in a
 * browser.
 */

/** Every string in a theme, with the name it is under */
function colorsOf(value: unknown, path = "theme"): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => colorsOf(v, `${path}.${k}`));
}

describe("reading tokens from CSS text", () => {
  const css = `
    html { font-size: 1px; }
    /* a comment with a brace } in it, and --ignored: 1px; */
    :root {
      --size: 12px; /* trailing comment */
      --twice: var(--size);
      --chain: var(--twice);
      --family: "Some Font", sans-serif;
      color: inherit;
    }
    .later { --not-root: 3px; }
  `;

  test("only the custom properties of the :root rule are read, with the comments left out", () => {
    expect([...parseTokens(css).keys()]).toEqual(["--size", "--twice", "--chain", "--family"]);
  });

  test("a value that refers to another token has the other's value, through a chain", () => {
    const read = tokensFromCss(css);
    expect(read("--twice")).toBe("12px");
    expect(read("--chain")).toBe("12px");
    expect(read("--family")).toBe('"Some Font", sans-serif');
  });

  test("a token that is not there, a loop and a missing :root rule are errors that say which", () => {
    expect(() => tokensFromCss(css)("--nope")).toThrow("--nope");
    expect(() => parseTokens(":root { --a: var(--b); --b: var(--a); }")).toThrow("refers to itself");
    expect(() => parseTokens(":root { --a: var(--missing); }")).toThrow("--missing");
    expect(() => parseTokens("p { margin: 0; }")).toThrow(":root");
  });

  test("a color becomes the number the 3D library takes, and anything else is refused", () => {
    expect(colorNumber("#336699")).toBe(0x336699);
    expect(colorNumber("#33669980")).toBe(0x336699);
    expect(() => colorNumber("blue")).toThrow("blue");
    expect(() => colorNumber("#33669")).toThrow("#33669");
  });

  test("the short forms that the build of a style sheet writes are lengthened", () => {
    expect(fullHex("#369")).toBe("#336699");
    expect(fullHex("#3698")).toBe("#33669988");
    expect(fullHex("#ABCDEF")).toBe("#abcdef");
    expect(colorNumber("#369")).toBe(0x336699);
    expect(() => fullHex("rgb(0, 0, 0)")).toThrow("rgb");
  });
});

describe("the theme the style sheet describes", () => {
  test("every color in it is #rrggbb or #rrggbbaa", () => {
    const all = colorsOf(theme);
    expect(all.length).toBeGreaterThan(50); // the walk finds the colors, and not nothing
    for (const [name, color] of all) expect(color, name).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
  });

  test("every category of block has a color of its own", () => {
    const tokens = CAD_BLOCKS.defs.categories.map((c) => c.token);
    expect(Object.keys(theme.kinds).sort()).toEqual([...tokens].sort());
    expect(new Set(Object.values(theme.kinds)).size).toBe(tokens.length);
  });

  test("every block type and every palette tab has a color the theme knows", () => {
    for (const t of CAD_BLOCKS.types) expect(theme.kinds[CAD_BLOCKS.category(t.category)!.token], t.id).toBeDefined();
    for (const c of CAD_BLOCKS.defs.categories) expect(theme.kinds[c.token], c.id).toBeDefined();
  });

  test("the names of the theme and the canvas tokens of the style sheet are the same list", () => {
    const groups: [string, readonly string[]][] = [
      ["block", BLOCK_COLOR_NAMES],
      ["field", FIELD_COLOR_NAMES],
      ["list", LIST_COLOR_NAMES],
      ["info", INFO_COLOR_NAMES],
    ];
    const written = [...parseTokens(themeCss).keys()];
    for (const [prefix, names] of groups) {
      const wanted = names.map((name) => `--${prefix}-${tokenPart(name)}`);
      const found = written.filter((token) => token.startsWith(`--${prefix}-`));
      expect(found.sort(), prefix).toEqual(wanted.sort());
    }
  });

  test("a name becomes the lower case, dashed part of a token", () => {
    expect(tokenPart("frameFadedLine")).toBe("frame-faded-line");
    expect(tokenPart("words")).toBe("words");
  });

  test("a block kind's color that is see-through is refused, by name, since a faded block adds transparency to it", () => {
    const read = (name: string) => (name === "--cat-shapes" ? "#2f7fe080" : tokens(name));
    expect(() => themeFromTokens(read, ["cat-shapes"])).toThrow("--cat-shapes");
    expect(themeFromTokens(tokens, ["cat-shapes"]).kinds["cat-shapes"]).toMatch(/^#[0-9a-f]{6}$/);
  });

  test("a style sheet that lacks a token the theme needs is refused, by name", () => {
    expect(() => themeFromTokens(tokensFromCss(":root { --x: 1px; }"), [])).toThrow("--workspace");
  });
});

describe("the colors of the 3D view", () => {
  test("they are real colors, and the shapes have several to take turns with", () => {
    const { shapes, ...rest } = viewColors;
    expect(shapes.length).toBeGreaterThan(1);
    for (const [name, color] of Object.entries({ ...rest, ...shapes })) expect(color, name).toBeGreaterThanOrEqual(0);
  });

  test("a style sheet that lacks a color of the view is refused, by name", () => {
    expect(() => viewColorsFromTokens(tokensFromCss(":root { --x: 1px; }"))).toThrow("--view3d-");
  });
});

/** The source files of the app (not the bundled libraries) under a folder */
function appFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "public" ? [] : appFiles(path);
    return /\.(ts|vue|css|html)$/.test(name) ? [path] : [];
  });
}

/**
 * What a color written out looks like: hex, a function, or a named color as a
 * value
 */
const COLOR_LITERAL = /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b|[\s"'(:]#[0-9a-fA-F]{3,4}\b|\b0x[0-9a-fA-F]{6}\b|\b(?:rgba?|hsla?)\(|(?:fill|color|background|stroke)\s*[:=]\s*["']?(?:white|black|red|green|blue|gray|gray|transparent)\b/;

describe("where the app names a color", () => {
  const root = join(__dirname, "..", "src", "cadfly");

  test("only the :root rule of the style sheet writes a color", () => {
    const found: string[] = [];
    for (const file of appFiles(root)) {
      const text = readFileSync(file, "utf8");
      const outside = file.endsWith("theme.css") ? text.replace(/:root\s*\{[^}]*\}/, "") : text;
      outside.split("\n").forEach((line, i) => {
        if (COLOR_LITERAL.test(line)) found.push(`${relative(root, file)}:${i + 1}`);
      });
    }
    expect(found).toEqual([]);
  });

  test("the style sheet's :root rule is where the colors are", () => {
    expect(themeCss).toMatch(COLOR_LITERAL);
  });
});
