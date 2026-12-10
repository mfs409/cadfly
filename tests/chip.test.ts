import { describe, expect, test } from "vitest";
import { ChipAction, canSelect, chipActionAt, chipButtons, chipObstacles } from "blockspression/src/ui/editor/chip";
import { type BlockLayout, PartKind } from "blockspression/src/ui/layout";
import { TEST_FRAME } from "./helpers/frame";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The bar of buttons over a tapped block: which buttons it has, where they go,
 * and which one a point is on.
 */

const SIZE = 0.37;
/** A block's layout with only what the bar reads; with or without a label field. */
const layout = (labeled: boolean, bounds = { x: 1, y: 3, w: 6, h: 0.5 }) =>
  ({ bounds, rows: [bounds], parts: labeled ? [{ captionParam: { id: "name" } }] : [] }) as unknown as BlockLayout; // cast: the bar reads only the bounds, the first row and whether a part has a label

describe("the bar over a block", () => {
  test("has no Label for a block that already shows one", () => {
    const shown = { ...layout(true), parts: [{ captionParam: { id: "name" } }, { kind: PartKind.Caption }] } as unknown as BlockLayout; // cast: the bar reads only whether a part is a caption
    expect(chipButtons(shown, SIZE, 0, TEST_FRAME).map((b) => b.action)).toEqual([ChipAction.Delete]);
  });

  test("has Label and Delete for a block that can have a label, and Delete alone for one that cannot", () => {
    expect(chipButtons(layout(true), SIZE, 0, TEST_FRAME).map((b) => b.action)).toEqual([ChipAction.Label, ChipAction.Delete]);
    expect(chipButtons(layout(false), SIZE, 0, TEST_FRAME).map((b) => b.action)).toEqual([ChipAction.Delete]);
  });

  test("is just above the block and ends at its right edge, and each button is a thing to touch", () => {
    const b = layout(true);
    const buttons = chipButtons(b, SIZE, 0, TEST_FRAME);
    const last = buttons.at(-1)!.rect;
    expect(last.x + last.w).toBeCloseTo(b.bounds.x + b.bounds.w);
    for (const x of buttons) {
      expect(x.rect.y + x.rect.h).toBeLessThan(b.bounds.y);
      expect(x.rect.h).toBeGreaterThanOrEqual(SIZE);
      expect(x.rect.w).toBeGreaterThanOrEqual(SIZE);
    }
    expect(buttons[0].rect.x + buttons[0].rect.w).toBeLessThan(buttons[1].rect.x);
  });

  test("follows the block as the workspace scrolls", () => {
    const a = chipButtons(layout(true), SIZE, 0, TEST_FRAME)[0].rect.y;
    expect(chipButtons(layout(true), SIZE, 1, TEST_FRAME)[0].rect.y).toBeCloseTo(a - 1);
  });

  test("goes just below the block's header when there is no room above it, and not on top of it", () => {
    const b = layout(true, { x: 1, y: 0.1, w: 3, h: 0.5 });
    const top = chipButtons(b, SIZE, 0, TEST_FRAME);
    expect(top[0].rect.y).toBeGreaterThanOrEqual(b.bounds.y + b.bounds.h);
  });

  test("keeps off the blocks around it: with one right above, it goes below, and with one on each side it goes beside", () => {
    const b = layout(true, { x: 1, y: 3, w: 3, h: 0.5 });
    const touches = (rect: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }) => rect.x < o.x + o.w && o.x < rect.x + rect.w && rect.y < o.y + o.h && o.y < rect.y + rect.h;
    const above = { x: 1, y: 2.4, w: 3, h: 0.55 };
    const below = { x: 1, y: 3.55, w: 3, h: 0.55 };
    for (const [others, name] of [[[above], "above"], [[above, below], "both"]] as const) {
      const buttons = chipButtons(b, SIZE, 0, TEST_FRAME, [...others]);
      for (const x of buttons) {
        for (const o of others) expect(touches(x.rect, o), name).toBe(false);
        expect(touches(x.rect, b.bounds), name).toBe(false);
      }
    }
  });

  test("with no room anywhere clear, it covers the least it can", () => {
    const b = layout(true, { x: 1, y: 3, w: 3, h: 0.5 });
    const everywhere = [{ x: 0, y: 0, w: TEST_FRAME.right, h: 100 }];
    expect(() => chipButtons(b, SIZE, 0, TEST_FRAME, everywhere)).not.toThrow();
  });

  test("the blocks that hold the selected block or are inside it are not in its way", () => {
    const mine = layout(true, { x: 1, y: 3, w: 3, h: 1 });
    const inside = { bounds: { x: 1.2, y: 3.2, w: 1, h: 0.4 } };
    const holder = { bounds: { x: 0.5, y: 2.5, w: 5, h: 3 } };
    const beside = { bounds: { x: 1, y: 4.1, w: 3, h: 0.5 } };
    const layoutOf = { blocks: [mine, inside, holder, beside], scripts: [{ text: { rect: { x: 0, y: 0, w: 1, h: 0.3 } } }] } as unknown as Parameters<typeof chipObstacles>[0]; // cast: only the parts the obstacles read
    expect(chipObstacles(layoutOf, mine)).toEqual([beside.bounds, { x: 0, y: 0, w: 1, h: 0.3 }]);
  });

  test("stays inside the room when the block is far to the right", () => {
    const wide = chipButtons(layout(true, { x: 1, y: 3, w: 50, h: 0.5 }), SIZE, 0, TEST_FRAME);
    const end = wide.at(-1)!.rect;
    expect(end.x + end.w).toBeLessThanOrEqual(TEST_FRAME.right);
  });

  test("a point on a button gives its action, and a point elsewhere gives none", () => {
    const buttons = chipButtons(layout(true), SIZE, 0, TEST_FRAME);
    const mid = (i: number) => ({ x: buttons[i].rect.x + buttons[i].rect.w / 2, y: buttons[i].rect.y + buttons[i].rect.h / 2 });
    expect(chipActionAt(buttons, mid(0))).toBe(ChipAction.Label);
    expect(chipActionAt(buttons, mid(1))).toBe(ChipAction.Delete);
    expect(chipActionAt(buttons, { x: 0, y: 0 })).toBeUndefined();
  });

  test("a block that is a part of another cannot be selected, and an ordinary one can", () => {
    expect(canSelect(BLOCKS, "box")).toBe(true);
    expect(canSelect(BLOCKS, "faces")).toBe(false);
  });
});
