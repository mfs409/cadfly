import type { Point } from "../../language/types";
import type { PiecePool, Pools } from "../pool";
import type { Frame } from "./geometry";

/**
 * Things drawn over the blocks (a field being typed in, a list of choices)
 * belong to the workspace: they are drawn with its pool, and a place on the
 * screen becomes a place in the workspace by adding how far it is scrolled.
 */

/** What the editor gives to work out things in the workspace */
export interface WorldContext {
  /** The pools of display objects that draw the workspace and the screen layer */
  pools: Pools;
  /** What the editor knows, of which only how far it is scrolled is used */
  st: { scrollY: number };
  /** The room the blocks have, as of now */
  frame(): Frame;
}

/**
 * The pool that draws things in the workspace.
 *
 * @param ctx The editor.
 */
export const worldPool = (ctx: WorldContext): PiecePool => ctx.pools.world;

/**
 * Where a place on the screen is in the workspace: moved by how far it is
 * scrolled.
 *
 * @param ctx The editor.
 * @param p A place on the screen, in meters.
 */
export const toWorld = (ctx: WorldContext, p: Point): Point => ({ x: p.x, y: p.y + ctx.st.scrollY });

/**
 * The room there is to show things in, in the workspace: the top and bottom of
 * what can be seen.
 *
 * @param ctx The editor.
 */
export function worldRoom(ctx: WorldContext): { top: number; bottom: number } {
  const frame = ctx.frame();
  return { top: ctx.st.scrollY + frame.top, bottom: ctx.st.scrollY + frame.bottom };
}
