import { describe, expect, test } from "vitest";
import { GestureRecognizer, PAN_START_PX, onGestures } from "blockspression/src/ui/gestures";

/**
 * A recognizer whose page is 100 pixels to the meter, and the things it told,
 * in order
 */
function setup() {
  const told: string[] = [];
  const at = (p: { x: number; y: number }) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  const recognizer = new GestureRecognizer(
    {
      down: (p) => void told.push(`down ${at(p)}`),
      panStart: (p) => void told.push(`panStart ${at(p)}`),
      panMove: (p) => void told.push(`panMove ${at(p)}`),
      panStop: (p) => void told.push(`panStop ${at(p)}`),
      up: (p) => void told.push(`up ${at(p)}`),
      cancel: () => void told.push("cancel"),
    },
    (x, y) => ({ x: x / 100, y: y / 100 }),
  );
  return { recognizer, told };
}

describe("a touch that does not move far", () => {
  test("is a down and an up, in meters", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 200, 300);
    recognizer.pointerUp(1, 200, 300);
    expect(told).toEqual(["down 2.00,3.00", "up 2.00,3.00"]);
  });

  test("is still a press if it wobbles by less than the distance that makes a drag", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, PAN_START_PX - 1, 0);
    recognizer.pointerMove(1, 0, -(PAN_START_PX - 1));
    recognizer.pointerUp(1, 0, 0);
    expect(told.map((t) => t.split(" ")[0])).toEqual(["down", "up"]);
  });
});

describe("a touch that moves far enough", () => {
  test("is a drag: a start where the pointer is when it is far enough, then moves, then a stop", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, 5, 0);
    recognizer.pointerMove(1, PAN_START_PX + 1, 0);
    recognizer.pointerMove(1, 50, 0);
    recognizer.pointerUp(1, 60, 0);
    expect(told).toEqual(["down 0.00,0.00", "panStart 0.11,0.00", "panMove 0.11,0.00", "panMove 0.50,0.00", "panStop 0.60,0.00"]);
  });

  test("stays a drag if it comes back to where it began", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, 40, 0);
    recognizer.pointerMove(1, 0, 0);
    recognizer.pointerUp(1, 0, 0);
    expect(told.at(-1)).toBe("panStop 0.00,0.00");
    expect(told.some((t) => t.startsWith("up"))).toBe(false);
  });

  test("is measured in distance, not along one axis", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, PAN_START_PX * 0.8, PAN_START_PX * 0.8); // about 1.13 times the distance
    expect(told.some((t) => t.startsWith("panStart"))).toBe(true);
  });
});

describe("several pointers", () => {
  test("a pointer that goes down while another is still held means the first one's end was lost: it is given up, and the new one is followed", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, 100, 0);
    recognizer.pointerDown(2, 500, 500);
    recognizer.pointerMove(1, 900, 900); // the old pointer is not followed any more
    recognizer.pointerUp(1, 900, 900);
    recognizer.pointerUp(2, 500, 500);
    expect(told).toEqual(["down 0.00,0.00", "panStart 1.00,0.00", "panMove 1.00,0.00", "cancel", "down 5.00,5.00", "up 5.00,5.00"]);
  });

  test("a press that went down again with the same pointer is a new press, and the old one is given up", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerDown(1, 50, 0);
    recognizer.pointerUp(1, 50, 0);
    expect(told).toEqual(["down 0.00,0.00", "cancel", "down 0.50,0.00", "up 0.50,0.00"]);
  });

  test("a pointer that was never down is ignored", () => {
    const { recognizer, told } = setup();
    recognizer.pointerMove(7, 40, 40);
    recognizer.pointerUp(7, 40, 40);
    expect(told).toEqual([]);
  });

  test("after one touch ends, the next begins fresh", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, 100, 0);
    recognizer.pointerUp(1, 100, 0);
    told.length = 0;
    recognizer.pointerDown(2, 300, 0);
    recognizer.pointerUp(2, 300, 0);
    expect(told).toEqual(["down 3.00,0.00", "up 3.00,0.00"]);
  });
});

describe("a pointer that is taken away", () => {
  test("is given up, with no tap and no drop, and what comes after it is ignored", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 10, 10);
    recognizer.pointerCancel(1);
    recognizer.pointerUp(1, 0, 0);
    expect(told).toEqual(["down 0.10,0.10", "cancel"]);
  });

  test("in the middle of a drag is given up, not ended where it was", () => {
    const { recognizer, told } = setup();
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerMove(1, 100, 0);
    recognizer.pointerCancel(1);
    expect(told.slice(-1)).toEqual(["cancel"]);
    expect(told.some((t) => t.startsWith("panStop") || t.startsWith("up"))).toBe(false);
  });

  test("is not a thing when it was not the one followed, or when nothing is held", () => {
    const { recognizer, told } = setup();
    recognizer.pointerCancel(3);
    recognizer.pointerDown(1, 0, 0);
    recognizer.pointerCancel(2);
    recognizer.pointerUp(1, 0, 0);
    expect(told).toEqual(["down 0.00,0.00", "up 0.00,0.00"]);
  });
});

describe("a pointer that went down elsewhere on the page", () => {
  /** A canvas that only records what it is asked to do */
  function fakeCanvas() {
    const listeners = new Map<string, (e: unknown) => void>(); // cast: the events are made by hand
    const captured: number[] = [];
    const canvas = { addEventListener: (type: string, f: (e: unknown) => void) => void listeners.set(type, f), removeEventListener: (type: string) => void listeners.delete(type), setPointerCapture: (id: number) => void captured.push(id) } as unknown as HTMLCanvasElement; // cast: only what listening reaches
    return { canvas, listeners, captured };
  }

  test("is followed by the canvas from then on, as if it had gone down there", () => {
    const { canvas, listeners, captured } = fakeCanvas();
    const told: string[] = [];
    const gestures = onGestures(canvas, (x, y) => ({ x: x / 100, y: y / 100 }), {
      down: () => void told.push("down"),
      panStart: () => void told.push("panStart"),
      panMove: () => void told.push("panMove"),
      panStop: () => void told.push("panStop"),
      up: () => void told.push("up"),
      cancel: () => void told.push("cancel"),
    });
    gestures.adopt(7, 100, 100);
    expect(captured).toEqual([7]);
    listeners.get("pointermove")!({ pointerId: 7, clientX: 100 + 5 * PAN_START_PX, clientY: 100 });
    listeners.get("pointerup")!({ pointerId: 7, clientX: 100 + 5 * PAN_START_PX, clientY: 100 });
    expect(told).toEqual(["down", "panStart", "panMove", "panStop"]);
  });

  test("stops being listened to when told to stop", () => {
    const { canvas, listeners } = fakeCanvas();
    const none = () => undefined;
    onGestures(canvas, (x, y) => ({ x, y }), { down: none, panStart: none, panMove: none, panStop: none, up: none, cancel: none }).stop();
    expect(listeners.size).toBe(0);
  });

  test("a press taken away by the system is given up, with no coordinates used", () => {
    const { canvas, listeners } = fakeCanvas();
    const told: string[] = [];
    const none = () => undefined;
    onGestures(canvas, (x, y) => ({ x, y }), { down: () => void told.push("down"), panStart: none, panMove: none, panStop: () => void told.push("panStop"), up: () => void told.push("up"), cancel: () => void told.push("cancel") });
    listeners.get("pointerdown")!({ pointerId: 1, button: 0, isPrimary: true, clientX: 5, clientY: 5 });
    listeners.get("pointercancel")!({ pointerId: 1, clientX: 0, clientY: 0 });
    expect(told).toEqual(["down", "cancel"]);
  });

  test("a press whose capture is lost, with no end reported, is given up", () => {
    const { canvas, listeners } = fakeCanvas();
    const told: string[] = [];
    const none = () => undefined;
    onGestures(canvas, (x, y) => ({ x, y }), { down: () => void told.push("down"), panStart: none, panMove: none, panStop: none, up: () => void told.push("up"), cancel: () => void told.push("cancel") });
    listeners.get("pointerdown")!({ pointerId: 1, button: 0, isPrimary: true, clientX: 5, clientY: 5 });
    listeners.get("lostpointercapture")!({ pointerId: 1 });
    expect(told).toEqual(["down", "cancel"]);
  });

  test("the capture that is let go of after a press ends normally is not a cancel", () => {
    const { canvas, listeners } = fakeCanvas();
    const told: string[] = [];
    const none = () => undefined;
    onGestures(canvas, (x, y) => ({ x, y }), { down: none, panStart: none, panMove: none, panStop: none, up: () => void told.push("up"), cancel: () => void told.push("cancel") });
    listeners.get("pointerdown")!({ pointerId: 1, button: 0, isPrimary: true, clientX: 5, clientY: 5 });
    listeners.get("pointerup")!({ pointerId: 1, clientX: 5, clientY: 5 });
    listeners.get("lostpointercapture")!({ pointerId: 1 });
    expect(told).toEqual(["up"]);
  });

  test("a second finger or a button other than the main one does not start a press", () => {
    const { canvas, listeners } = fakeCanvas();
    const told: string[] = [];
    const none = () => undefined;
    onGestures(canvas, (x, y) => ({ x, y }), { down: () => void told.push("down"), panStart: none, panMove: none, panStop: none, up: none, cancel: none });
    listeners.get("pointerdown")!({ pointerId: 2, button: 0, isPrimary: false, clientX: 5, clientY: 5 });
    listeners.get("pointerdown")!({ pointerId: 3, button: 2, isPrimary: true, clientX: 5, clientY: 5 });
    expect(told).toEqual([]);
  });
});
