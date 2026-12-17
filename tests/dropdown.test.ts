// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PopupHost } from "blockspression/src/ui/editor/anchor";
import { DropDown, type DropDownRequest, keepInView, listWidth, moveHighlight, planList, rowAt, typeAheadIndex } from "blockspression/src/ui/editor/dropdown";
import type { EditorContext } from "blockspression/src/ui/editor/types";

describe("the list that is chosen from", () => {
  /*
   * How the list that is chosen from behaves: the invisible element that has the
   * keyboard, what each key does, what ends the list (a choice, Escape, Tab, losing
   * the focus, another list opening), and how the wheel and the pointer move it.
   */

  /** The workspace rectangle the list opens over. */
  const RECT = { x: 1, y: 2, w: 1.5, h: 0.5 };
  /** Where the page puts the invisible element, in pixels. */
  const AT = { left: 100, top: 40, width: 150, height: 30 };
  /** Six options whose values are the labels in capitals. */
  const OPTIONS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"].map((label) => ({ value: label.toUpperCase(), label }));

  /** How often the list asked to be drawn again. */
  let changes = 0;
  /** The list being checked. */
  let list: DropDown;
  /** The host: counts redraws and places the element at AT. */
  const host: PopupHost = { changed: () => void changes++, pageRect: () => AT };

  /** A request for the options, with what was picked recorded. */
  function request(current = "ALPHA", extra: Partial<DropDownRequest> = {}) {
    const picked: string[] = [];
    const req: DropDownRequest = { options: OPTIONS, current, where: () => RECT, onPick: (v) => void picked.push(v), ...extra };
    return { req, picked };
  }

  /** The invisible element that has the focus. */
  const element = () => document.body.querySelector("[role=listbox]") as HTMLElement | null;

  /** Press a key on the list. */
  function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    element()!.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    changes = 0;
    list = new DropDown(host);
  });

  afterEach(() => {
    list.close();
    document.body.innerHTML = "";
  });

  describe("opening a list", () => {
    test("puts an invisible element on the page that has the focus, over the field", () => {
      list.open(request().req);
      const el = element()!;
      expect(document.activeElement).toBe(el);
      expect([el.style.left, el.style.top, el.style.width, el.style.height]).toEqual(["100px", "40px", "150px", "30px"]);
      expect(el.style.opacity).toBe("0");
      expect(list.isOpen()).toBe(true);
    });

    test("opens with the option that is chosen now highlighted, and says which that is", () => {
      list.open(request("GAMMA").req);
      expect(list.view()).toMatchObject({ current: 2, highlighted: 2, top: 0, anchor: RECT });
    });

    test("a value that is not among the options highlights the first and says none is chosen", () => {
      list.open(request("nothing").req);
      expect(list.view()).toMatchObject({ current: -1, highlighted: 0 });
    });

    test("has nothing to draw when no list is open", () => {
      expect(list.view()).toBeUndefined();
      expect(list.isOpen()).toBe(false);
    });

    test("opening another closes the first without choosing", () => {
      const first = request();
      list.open(first.req);
      list.open(request("BETA").req);
      expect(first.picked).toEqual([]);
      expect(document.body.querySelectorAll("[role=listbox]")).toHaveLength(1);
      expect(list.view()!.highlighted).toBe(1);
    });
  });

  describe("the keys", () => {
    test("the arrows move the highlight, and Enter chooses what is highlighted", () => {
      const { req, picked } = request();
      list.open(req);
      list.setRows(4);
      press("ArrowDown");
      press("ArrowDown");
      expect(list.view()!.highlighted).toBe(2);
      press("Enter");
      expect(picked).toEqual(["GAMMA"]);
      expect(list.isOpen()).toBe(false);
      expect(element()).toBeNull();
    });

    test("space chooses too", () => {
      const { req, picked } = request("BETA");
      list.open(req);
      press(" ");
      expect(picked).toEqual(["BETA"]);
    });

    test("Escape closes without choosing, and so does Tab", () => {
      const first = request();
      list.open(first.req);
      press("ArrowDown");
      press("Escape");
      expect(first.picked).toEqual([]);
      expect(list.isOpen()).toBe(false);
      const second = request();
      list.open(second.req);
      press("Tab");
      expect(second.picked).toEqual([]);
      expect(list.isOpen()).toBe(false);
    });

    test("the highlight scrolls the list to stay in sight", () => {
      list.open(request().req);
      list.setRows(3);
      press("End");
      expect(list.view()).toMatchObject({ highlighted: 5, top: 3 });
      press("Home");
      expect(list.view()).toMatchObject({ highlighted: 0, top: 0 });
    });

    test("typing letters goes to the option that starts with them", () => {
      list.open(request().req);
      list.setRows(6);
      press("d");
      expect(list.view()!.highlighted).toBe(3);
      press("e");
      press("l");
      expect(list.view()!.highlighted).toBe(3);
      press("z"); // "delz" is nothing
      expect(list.view()!.highlighted).toBe(3);
    });

    test("letters typed a while apart start a new word", () => {
      list.open(request().req);
      list.setRows(6);
      press("d");
      list.tick(2);
      press("z");
      expect(list.view()!.highlighted).toBe(5);
    });

    test("a space in the middle of letters being typed is part of what is looked for, so a label with a space can be found", () => {
      const options = ["new moon", "new year", "old gold"].map((label) => ({ value: label.toUpperCase(), label }));
      const { req, picked } = request("NEW MOON", { options });
      list.open(req);
      list.setRows(3);
      press("o");
      press("l");
      press("d");
      press(" ");
      press("g");
      expect(list.view()!.highlighted).toBe(2);
      expect(picked).toEqual([]);
      list.tick(2); // a while later a space is a space again
      press(" ");
      expect(picked).toEqual(["OLD GOLD"]);
    });

    test("a space chooses when no letters have been typed", () => {
      const { req, picked } = request("BETA");
      list.open(req);
      list.tick(0.1);
      press(" ");
      expect(picked).toEqual(["BETA"]);
    });

    test("a letter with Control held is not a letter to look for", () => {
      list.open(request().req);
      press("d", { ctrlKey: true });
      expect(list.view()!.highlighted).toBe(0);
    });

    test("no key is for the page, and the arrows and space do not scroll it", () => {
      list.open(request().req);
      const event = press("ArrowDown");
      expect(event.defaultPrevented).toBe(true);
      expect(press(" ").defaultPrevented).toBe(true);
    });
  });

  describe("the pointer and the wheel", () => {
    test("pointing at a row highlights it, and picking it chooses it", () => {
      const { req, picked } = request();
      list.open(req);
      list.highlight(4);
      expect(list.view()!.highlighted).toBe(4);
      list.pick(4);
      expect(picked).toEqual(["EPSILON"]);
      expect(list.isOpen()).toBe(false);
    });

    test("a number that is not an option highlights and chooses nothing", () => {
      const { req, picked } = request();
      list.open(req);
      list.highlight(-1);
      list.highlight(99);
      expect(list.view()!.highlighted).toBe(0);
      list.pick(99);
      expect(picked).toEqual([]);
      expect(list.isOpen()).toBe(true);
    });

    test("the wheel scrolls by exactly the distance it turned, part of a row included, and stops at the ends", () => {
      list.open(request().req);
      list.setRows(3);
      list.scroll(0.6);
      expect(list.view()!.top).toBeCloseTo(0.6);
      list.scroll(0.6);
      expect(list.view()!.top).toBeCloseTo(1.2);
      list.scroll(10);
      expect(list.view()!.top).toBe(3); // six options, three shown
      list.scroll(-10);
      expect(list.view()!.top).toBe(0);
    });

    test("a turn past the end is lost, and a turn back moves from the end", () => {
      list.open(request().req);
      list.setRows(3);
      list.scroll(10);
      list.scroll(0.6);
      expect(list.view()!.top).toBe(3);
      list.scroll(-0.6);
      expect(list.view()!.top).toBeCloseTo(2.4);
    });

    test("a highlighted row that is partly out of the list is scrolled into whole view", () => {
      list.open(request().req);
      list.setRows(3);
      list.scroll(1.5);
      list.highlight(1); // the second row is half out of the top
      list.setRows(3);
      expect(list.view()!.top).toBe(1);
    });
  });

  describe("what closes it", () => {
    test("a blur that comes late from an element that was already replaced does not close the new list", () => {
      list.open(request().req);
      const old = element()!;
      list.open(request("BETA").req);
      old.dispatchEvent(new Event("blur"));
      expect(list.isOpen()).toBe(true);
    });

    test("a list whose field is gone says so, and one that is not open does not", () => {
      expect(list.hasLostAnchor()).toBe(false);
      let rect: typeof RECT | undefined = RECT;
      list.open(request("ALPHA", { where: () => rect }).req);
      expect(list.hasLostAnchor()).toBe(false);
      rect = undefined;
      expect(list.hasLostAnchor()).toBe(true);
    });

    test("losing the focus closes it without choosing", () => {
      const { req, picked } = request();
      list.open(req);
      element()!.dispatchEvent(new Event("blur"));
      expect(picked).toEqual([]);
      expect(list.isOpen()).toBe(false);
    });

    test("closing twice does nothing the second time", () => {
      list.open(request().req);
      list.close();
      const before = changes;
      list.close();
      expect(changes).toBe(before);
    });

    test("choosing once chooses once, even when the element loses its focus as it goes", () => {
      const { req, picked } = request();
      list.open(req);
      list.pick(1);
      list.pick(1);
      expect(picked).toEqual(["BETA"]);
    });
  });

  describe("how wide a list is", () => {
    /** An editor in which every character is 0.1 wide, and how often text was measured. */
    function editor() {
      const measure = vi.fn((text: string) => text.length * 0.1);
      return { ctx: { measure } as unknown as EditorContext, measure }; // cast: only the measure is read
    }
    const anchor = { x: 0, y: 0, w: 1, h: 0.5 };

    test("is as wide as the widest label and its room, and never narrower than the field", () => {
      const { ctx } = editor();
      const wide = listWidth(ctx, ["a", "a long label indeed"], anchor);
      expect(wide).toBeGreaterThan(1.9);
      expect(listWidth(ctx, ["a"], { ...anchor, w: 5 })).toBe(5);
    });

    test("a list is measured once however often it is asked about, and again when the text is a different size", () => {
      const labels = Array.from({ length: 500 }, (_, i) => `label ${i}`);
      const { ctx, measure } = editor();
      listWidth(ctx, labels, anchor);
      const first = measure.mock.calls.length;
      for (let i = 0; i < 20; i++) listWidth(ctx, labels, anchor);
      expect(measure.mock.calls.length - first).toBe(20); // the probe, once for each asking
      const bigger = { measure: (text: string) => text.length * 0.2 } as unknown as EditorContext; // cast: only the measure is read
      expect(listWidth(bigger, labels, anchor)).toBeGreaterThan(listWidth(ctx, labels, anchor));
    });
  });
});

describe("the rules for a list", () => {
  /**
   * Where a drop-down list goes, which row a key or a pointer means, and what
   * typing letters does: plain numbers and words, with the sizes worked out by
   * hand.
   */

  /** The part of the workspace that is on the screen. */
  const VIEW = { top: 0, bottom: 10 };
  /** The field that the list opens from. */
  const FIELD = { x: 2, y: 4, w: 1, h: 0.5 };

  describe("where a list goes", () => {
    test("under its field, as wide as asked, with every row when there is room", () => {
      const plan = planList(FIELD, 4, 0.5, 2, VIEW, 8);
      expect(plan.above).toBe(false);
      expect(plan.rows).toBe(4);
      expect(plan.rect.x).toBe(2);
      expect(plan.rect.w).toBe(2);
      expect(plan.rect.y).toBeGreaterThan(FIELD.y + FIELD.h); // below the field, with a little room
      expect(plan.rect.h).toBe(2);
    });

    test("a long list shows only so many rows", () => {
      expect(planList(FIELD, 30, 0.5, 2, VIEW, 8).rows).toBe(8);
    });

    test("a list that does not fit below, where there is more room above, opens above, ending just over the field", () => {
      const low = { x: 2, y: 8.5, w: 1, h: 0.5 };
      const plan = planList(low, 6, 0.5, 2, VIEW, 8);
      expect(plan.above).toBe(true);
      expect(plan.rows).toBe(6);
      expect(plan.rect.y + plan.rect.h).toBeLessThan(low.y);
    });

    test("a list squeezed below, with no more room above, stays below with the rows that fit", () => {
      const tight = { x: 2, y: 8.7, w: 1, h: 0.5 };
      const plan = planList(tight, 6, 0.5, 2, { top: 8, bottom: 10 }, 8);
      expect(plan.above).toBe(false);
      expect(plan.rows).toBeLessThan(6);
      expect(plan.rect.y + plan.rect.h).toBeLessThanOrEqual(10);
    });

    test("there is always at least one row", () => {
      expect(planList({ x: 0, y: 9.9, w: 1, h: 0.5 }, 5, 0.5, 2, VIEW, 8).rows).toBeGreaterThanOrEqual(1);
    });
  });

  describe("which row a point is on", () => {
    const plan = planList(FIELD, 10, 0.5, 2, VIEW, 4);

    test("the rows run down from the top of the list, counted from the first one shown", () => {
      const y0 = plan.rect.y;
      expect(rowAt(plan, 0.5, 0, 2.5, y0 + 0.1)).toBe(0);
      expect(rowAt(plan, 0.5, 0, 2.5, y0 + 0.6)).toBe(1);
      expect(rowAt(plan, 0.5, 3, 2.5, y0 + 0.6)).toBe(4);
      // scrolled half a row, the row under a point is the one that is there
      expect(rowAt(plan, 0.5, 0.5, 2.5, y0 + 0.1)).toBe(0);
      expect(rowAt(plan, 0.5, 0.5, 2.5, y0 + 0.3)).toBe(1);
    });

    test("a point beside or beyond the list is on no row", () => {
      expect(rowAt(plan, 0.5, 0, 1.9, plan.rect.y + 0.1)).toBeUndefined();
      expect(rowAt(plan, 0.5, 0, 4.1, plan.rect.y + 0.1)).toBeUndefined();
      expect(rowAt(plan, 0.5, 0, 2.5, plan.rect.y - 0.1)).toBeUndefined();
      expect(rowAt(plan, 0.5, 0, 2.5, plan.rect.y + plan.rect.h)).toBeUndefined();
    });
  });

  describe("what a key does to the highlight", () => {
    test("arrows move one row and stop at the ends", () => {
      expect(moveHighlight("ArrowDown", 2, 5, 3)).toBe(3);
      expect(moveHighlight("ArrowDown", 4, 5, 3)).toBe(4);
      expect(moveHighlight("ArrowUp", 0, 5, 3)).toBe(0);
      expect(moveHighlight("ArrowUp", 3, 5, 3)).toBe(2);
    });

    test("Home and End go to the ends, and the page keys go a page less one row, so one row is still in sight", () => {
      expect(moveHighlight("Home", 3, 10, 4)).toBe(0);
      expect(moveHighlight("End", 3, 10, 4)).toBe(9);
      expect(moveHighlight("PageDown", 0, 10, 4)).toBe(3);
      expect(moveHighlight("PageUp", 9, 10, 4)).toBe(6);
      expect(moveHighlight("PageDown", 8, 10, 4)).toBe(9);
    });

    test("a list of one row, and any other key, do not move", () => {
      expect(moveHighlight("a", 0, 5, 3)).toBeUndefined();
      expect(moveHighlight("ArrowDown", 0, 0, 3)).toBeUndefined();
      expect(moveHighlight("PageDown", 0, 3, 1)).toBe(1); // a page of one row still moves one
    });
  });

  describe("keeping an option in sight", () => {
    test("nothing moves while the option shows", () => {
      expect(keepInView(2, 3, 4, 20)).toBe(2);
      expect(keepInView(2, 5, 4, 20)).toBe(2);
    });

    test("a row that is partly out of view is brought all the way in, by the least distance", () => {
      expect(keepInView(2.5, 2, 4, 20)).toBe(2);
      expect(keepInView(1.5, 5, 4, 20)).toBe(2);
    });

    test("an option above the first row becomes the first, and one below the last becomes the last", () => {
      expect(keepInView(5, 3, 4, 20)).toBe(3);
      expect(keepInView(0, 6, 4, 20)).toBe(3);
    });

    test("the list never starts so late that rows are left empty, or before the first option", () => {
      expect(keepInView(0, 19, 4, 20)).toBe(16);
      expect(keepInView(0, 0, 4, 2)).toBe(0);
    });
  });

  describe("what typing letters means", () => {
    const labels = ["XY", "XZ", "YZ", "Cross", "Circle"];

    test("the first option that starts with what was typed, in any case, from the highlighted one on", () => {
      expect(typeAheadIndex(labels, "y", 0)).toBe(2);
      expect(typeAheadIndex(labels, "CI", 0)).toBe(4);
      expect(typeAheadIndex(labels, "c", 4)).toBe(4); // already on one
    });

    test("it wraps round the end of the list", () => {
      expect(typeAheadIndex(labels, "x", 3)).toBe(0);
    });

    test("one letter typed again and again goes through the options that start with it", () => {
      expect(typeAheadIndex(labels, "xx", 0)).toBe(1);
      expect(typeAheadIndex(labels, "xx", 1)).toBe(0);
      expect(typeAheadIndex(labels, "cc", 3)).toBe(4);
    });

    test("nothing matches nothing", () => {
      expect(typeAheadIndex(labels, "q", 0)).toBeUndefined();
      expect(typeAheadIndex(labels, "", 0)).toBeUndefined();
      expect(typeAheadIndex([], "a", 0)).toBeUndefined();
    });
  });
});
