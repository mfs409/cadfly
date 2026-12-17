/**
 * The commands of the Combine tab: union, subtract, intersect and inlay.
 *
 * Each entry is the whole definition of one block, as a `CommandDef`.
 */

import type { Solid, Vec3 } from "../../geometry/kernel";
import { ProgramError } from "../env";
import { type FlatPiece, isFlat } from "../shape";
import { caption, insideOf, singlePiece, merged, mergedSolid, baseAndRest, slotOf, WhenBaseHidden } from "../helpers";
import { Category, SHAPES } from "../commandTable";
import type { CommandEntry } from "../meaning";

/**
 * The corners of a solid's triangles, as points.
 *
 * @param solid The solid.
 */
function cornersOf(solid: Solid): Vec3[] {
  const { positions } = solid.mesh();
  const points: Vec3[] = [];
  for (let i = 0; i < positions.length; i += 3) points.push([positions[i], positions[i + 1], positions[i + 2]]);
  return points;
}

/**
 * The commands of the Combine tab, in the order of the palette within the
 * tab.
 */
export const combineEntries: readonly CommandEntry[] = [
  /** Merges the shapes inside into one */
  {
    id: "union",
    hint: "merges the shapes inside into one",
    plain: true,
    short: "merges the shapes inside",
    word: "union",
    category: Category.Combine,
    params: [caption("name")],
    inner: SHAPES,
    buildsInner: true,
    make: (env, a, kids) => merged(env, a, kids),
  },
  /**
   * Cuts every shape after the first out of the first. The
   * shapes must all be flat or all 3D, and a flat shape that is cut away
   * completely is an error.
   */
  {
    id: "subtract",
    hint: "cuts every shape after the first out of the first",
    short: "cuts every shape after the first out of the first",
    word: "subtract",
    category: Category.Combine,
    params: [caption("name")],
    inner: SHAPES,
    buildsInner: true,
    baseFirst: true,
    make: (env, a, kids) => {
      const pair = baseAndRest(env, a, kids, "cut out of it", WhenBaseHidden.Nothing);
      if ("done" in pair) return pair.done;
      const { base, rest } = pair;
      const cutter = merged(env, a, rest);
      if (isFlat(base) !== isFlat(cutter)) throw new ProgramError(a.block.id, "a flat shape can only be cut from a flat shape, and a 3D shape from a 3D shape");
      if (isFlat(base) && isFlat(cutter)) {
        const left = env.kernel.flatSubtract(base.flat, cutter.flat);
        if (left.isEmpty()) throw new ProgramError(a.block.id, "what is cut out leaves nothing");
        return singlePiece(left);
      }
      return env.kernel.subtract(base as Solid, cutter as Solid);
    },
  },
  /**
   * Keeps only where the shapes inside overlap: at least two, all flat or all
   * 3D. With an eye shut on one of them it carries on with the one left.
   */
  {
    id: "intersect",
    hint: "keeps only where the shapes inside overlap",
    plain: true,
    short: "keeps only where the shapes inside overlap",
    word: "intersect",
    category: Category.Combine,
    params: [caption("name")],
    inner: SHAPES,
    buildsInner: true,
    make: (env, a, kids) => {
      if (kids.length < 2) {
        // an eye is shut on one of them
        if (insideOf(a.block).some((k) => k.hidden === true && env.commandFor(k.kind)?.shape)) return kids[0] ?? null;
        throw new ProgramError(a.block.id, "put at least two shapes inside");
      }
      if (kids.some(isFlat) !== kids.every(isFlat)) throw new ProgramError(a.block.id, "this block holds both flat shapes and 3D shapes: extrude the flat ones first");
      const k = env.kernel;
      if (isFlat(kids[0])) return singlePiece((kids as FlatPiece[]).map((f) => f.flat).reduce((x, y) => k.flatIntersect(x, y)));
      return (kids as Solid[]).reduce((x, y) => k.intersect(x, y));
    },
  },
  /**
   * Replaces a region of the base with another shape: what is in `clear` is cut
   * out of what is in `base`, and what is in `fill` is put in its place. With
   * nothing in `clear`, the region is the smallest convex solid around `fill`,
   * so a part that has a hollow in it (a socket) clears the whole of its
   * outline, hollow included, before it is set in. Everything must be 3D.
   */
  {
    id: "inlay",
    hint: "cuts clear out of base, then puts fill in its place; an empty clear is the convex hull of fill (so a hollow fill clears its whole outline first)",
    short: "base, minus clear (or the hull of fill), plus fill",
    word: "inlay",
    category: Category.Combine,
    params: [caption("name")],
    inner: ["base", "clear", "fill"],
    starter: (table, nextId) => [
      { ...table.blank("base", nextId()), inner: [table.with("box", nextId(), { w: "30", d: "30", h: "10" })] },
      table.blank("clear", nextId()),
      {
        ...table.blank("fill", nextId()),
        inner: [{ ...table.blank("subtract", nextId()), inner: [table.with("cylinder", nextId(), { r: "6", h: "10" }), table.with("cylinder", nextId(), { r: "3", h: "10" })] }],
      },
    ],
    make: (env, a) => {
      const side = (slot: string) => env.buildBlocks(slotOf(a.block, slot));
      const bases = side("base");
      const fills = side("fill");
      const clears = side("clear");
      if (!bases.length) throw new ProgramError(a.block.id, "put the shape to work on in base");
      if (!fills.length) throw new ProgramError(a.block.id, "put the shape to set in place in fill");
      const k = env.kernel;
      const base = mergedSolid(env, a, bases);
      const fill = mergedSolid(env, a, fills);
      const clear = clears.length ? mergedSolid(env, a, clears) : k.hull(cornersOf(fill));
      return k.union(k.subtract(base, clear), fill);
    },
  },
  /** The part of an inlay that is worked on; it holds the shapes */
  { id: "base", hint: "what an inlay works on", plain: true, word: "base", category: Category.Combine, piece: true, automatic: true, partOf: "an inlay", params: [], inner: SHAPES },
  /** The part of an inlay that is cut out of the base; it holds the shapes */
  { id: "clear", hint: "what an inlay cuts out of base", plain: true, word: "clear", category: Category.Combine, piece: true, automatic: true, partOf: "an inlay", params: [], inner: SHAPES },
  /** The part of an inlay that is put in where the base was cleared; it holds the shapes */
  { id: "fill", hint: "what an inlay puts in", plain: true, word: "fill", category: Category.Combine, piece: true, automatic: true, partOf: "an inlay", params: [], inner: SHAPES },
];
