import { describe, expect, test } from "vitest";
import { Icon, type Pen, drawIcon } from "blockspression/src/ui/icons";

/** A pen that only writes down what it is asked to do */
function recorder() {
  const points: { x: number; y: number }[] = [];
  const calls: string[] = [];
  const pen: Pen = {
    moveTo: (x, y) => (calls.push("move"), points.push({ x, y })),
    lineTo: (x, y) => (calls.push("line"), points.push({ x, y })),
    quadraticCurveTo: (cx, cy, x, y) => (calls.push("curve"), points.push({ x: cx, y: cy }, { x, y })),
    // the extremes of a circle or an arc's circle
    arc: (x, y, r) => (calls.push("arc"), points.push({ x: x - r, y: y - r }, { x: x + r, y: y + r })),
    circle: (x, y, r) => (calls.push("circle"), points.push({ x: x - r, y: y - r }, { x: x + r, y: y + r })),
    closePath: () => void calls.push("close"),
    stroke: () => void calls.push("stroke"),
    fill: () => void calls.push("fill"),
  };
  return { pen, points, calls };
}

/** The box an icon is drawn in. */
const BOX = { x: 10, y: 20, w: 40, h: 30 };

describe("the icons", () => {
  test("every icon stays inside its box, whatever the box's shape", () => {
    for (const icon of [Icon.Eye, Icon.EyeOff, Icon.Power, Icon.Trash]) {
      for (const box of [BOX, { x: 0, y: 0, w: 20, h: 60 }, { x: 5, y: 5, w: 44, h: 44 }]) {
        const { pen, points } = recorder();
        drawIcon(pen, icon, box, "#ffffff", 2);
        for (const p of points) {
          expect(p.x).toBeGreaterThanOrEqual(box.x);
          expect(p.x).toBeLessThanOrEqual(box.x + box.w);
          expect(p.y).toBeGreaterThanOrEqual(box.y);
          expect(p.y).toBeLessThanOrEqual(box.y + box.h);
        }
      }
    }
  });

  test("an icon is centered in its box", () => {
    for (const icon of [Icon.Eye, Icon.Trash]) {
      const { pen, points } = recorder();
      drawIcon(pen, icon, BOX, "#ffffff", 2);
      const left = Math.min(...points.map((p) => p.x)), right = Math.max(...points.map((p) => p.x));
      expect((left + right) / 2).toBeCloseTo(BOX.x + BOX.w / 2, 0);
    }
  });

  test("an eye is an almond with an iris, and a shut eye is the same with a line through it", () => {
    const open = recorder();
    drawIcon(open.pen, Icon.Eye, BOX, "#ffffff", 2);
    expect(open.calls).toEqual(["move", "curve", "curve", "close", "stroke", "circle", "fill"]);
    const shut = recorder();
    drawIcon(shut.pen, Icon.EyeOff, BOX, "#ffffff", 2);
    expect(shut.calls.slice(0, open.calls.length)).toEqual(open.calls);
    expect(shut.calls.slice(open.calls.length)).toEqual(["move", "line", "stroke"]);
  });

  test("the power symbol is an arc and a bar, and the trash is a lid, a handle, a body and slits", () => {
    const power = recorder();
    drawIcon(power.pen, Icon.Power, BOX, "#ffffff", 2);
    // the pen goes to where the arc begins before the arc, or the arc would be joined by a line to wherever the pen was
    expect(power.calls).toEqual(["move", "arc", "stroke", "move", "line", "stroke"]);
    const trash = recorder();
    drawIcon(trash.pen, Icon.Trash, BOX, "#ffffff", 2);
    expect(trash.calls.filter((c) => c === "stroke")).toHaveLength(4);
  });

  test("the color and its opacity, and the width, reach the pen", () => {
    const looks: { color: string; alpha: number; width: number }[] = [];
    const { pen } = recorder();
    pen.stroke = (look) => void looks.push(look);
    drawIcon(pen, Icon.Power, BOX, "#33669980", 3);
    expect(looks[0]).toMatchObject({ color: "#336699", width: 3 });
    expect(looks[0].alpha).toBeCloseTo(128 / 255);
  });
});
