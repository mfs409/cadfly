/**
 * The theme and the view colors that the real style sheet describes, read
 * from its file, so that a test sees the colors the app has and writes none of
 * its own.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { type Theme, themeFromTokens } from "blockspression/src/ui/theme";
import type { Tokens } from "blockspression/src/ui/tokens";
import { type ViewColors, viewColorsFromTokens } from "../../src/cadfly/ui/view/colors";
import { CAD_BLOCKS } from "../../src/cadfly/cad/definitions";
import { tokensFromCss } from "./tokens";

/** The style sheet that holds the tokens. */
export const THEME_CSS_FILE = path.join(__dirname, "..", "..", "src", "cadfly", "web", "theme.css");

/** The text of the style sheet. */
export const themeCss = fs.readFileSync(THEME_CSS_FILE, "utf8");

/** A reader of the style sheet's tokens. */
export const tokens: Tokens = tokensFromCss(themeCss);

/** The canvas theme that the style sheet describes. */
export const theme: Theme = themeFromTokens(tokens, CAD_BLOCKS.defs.categories.map((c) => c.token));

/** The colors of the 3D view that the style sheet describes. */
export const viewColors: ViewColors = viewColorsFromTokens(tokens);
