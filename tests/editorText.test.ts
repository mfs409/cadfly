// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PopupHost } from "blockspression/src/ui/editor/anchor";
import { CARET_W, FIELD_PAD, TextInput, type TextInputRequest, fieldGeometry, indexAt, widthBefore, wordAt } from "blockspression/src/ui/editor/text";

describe("the field that is typed in", () => {
  /*
   * How the field that is typed in behaves: the invisible input it keeps on the
   * page, what ends an edit (Enter, Escape, Tab, losing the focus, another field
   * opening), what is kept, where the caret and selection are after a tap or a
   * drag, and the blinking of the caret.
   */

  /** The workspace rectangle every field is in, and where the page puts it. */
  const RECT = { x: 1, y: 2, w: 1.5, h: 0.5 };
  /** Where the page puts the invisible input, in pixels. */
  const AT = { left: 100, top: 40, width: 150, height: 30 };

  /** How often the field asked to be drawn again. */
  let changes = 0;
  /** The field being checked. */
  let input: TextInput;

  /** The host: counts how often the field asks to be drawn again. */
  const host: PopupHost = { changed: () => void changes++, pageRect: () => AT };

  /** A request for a field holding `value`, with the results recorded. */
  function request(value: string, extra: Partial<TextInputRequest> = {}) {
    const kept: string[] = [];
    const req: TextInputRequest = { value, where: () => RECT, onCommit: (v) => void kept.push(v), ...extra };
    return { req, kept };
  }

  /** The invisible input on the page. */
  const element = () => document.body.querySelector("input") as HTMLInputElement | null;

  /** What a person does: put new text in the input and tell the page. */
  function type(text: string) {
    const el = element()!;
    el.value = text;
    el.setSelectionRange(text.length, text.length);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** Press a key in the input. */
  function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    element()!.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    changes = 0;
    input = new TextInput(host);
  });

  afterEach(() => {
    input.close(false);
    document.body.innerHTML = "";
  });

  describe("opening a field", () => {
    test("puts an invisible input on the page, focused, with its text selected so that typing replaces it", () => {
      input.open(request("width / 2").req);
      const el = element()!;
      expect(el).not.toBeNull();
      expect(document.activeElement).toBe(el);
      expect([el.selectionStart, el.selectionEnd]).toEqual([0, 9]);
      expect(el.style.opacity).toBe("0");
      expect(input.isOpen()).toBe(true);
    });

    test("keeps the input over the field, wherever the page puts it, and as wide as the field", () => {
      input.open(request("x").req);
      const el = element()!;
      expect([el.style.left, el.style.top, el.style.width, el.style.height]).toEqual(["100px", "40px", "150px", "30px"]);
    });

    test("tells the drawing what the field holds and where its selection is", () => {
      input.open(request("hello").req);
      expect(input.view()).toMatchObject({ rect: RECT, text: "hello", from: 0, to: 5 });
      type("hello!");
      expect(input.view()).toMatchObject({ text: "hello!", from: 6, to: 6, caret: 6 });
    });

    test("has nothing to draw when no field is open", () => {
      expect(input.view()).toBeUndefined();
      expect(input.isOpen()).toBe(false);
    });

    test("asks to be drawn again when the text changes", () => {
      input.open(request("a").req);
      const before = changes;
      type("ab");
      expect(changes).toBeGreaterThan(before);
    });

    test("a field that has gone from the program has a view without a place to draw", () => {
      input.open(request("a", { where: () => undefined }).req);
      expect(input.view()!.rect).toBeUndefined();
    });
  });

  describe("a field that offers suggestions", () => {
    const FONTS = ["sans", "bold", "serif", "mono"];
    const suggesting = (value = "sans") => request(value, { suggestions: FONTS });

    test("starts empty, says what it held, and offers every suggestion", () => {
      input.open(suggesting("serif").req);
      expect(input.view()).toMatchObject({ text: "", placeholder: "serif", suggestions: FONTS, highlighted: -1 });
    });

    test("keeps what it held if nothing is typed", () => {
      const { req, kept } = suggesting("serif");
      input.open(req);
      press("Enter");
      expect(kept).toEqual([]);
    });

    test("offers those that have what is typed in them, whatever the case", () => {
      input.open(suggesting().req);
      type("S");
      expect(input.view()!.suggestions).toEqual(["sans", "serif"]);
      type("ser");
      expect(input.view()!.suggestions).toEqual(["serif"]);
      type("zzz");
      expect(input.view()!.suggestions).toEqual([]);
    });

    test("keeps anything else that is typed, such as the name of a font that is not offered", () => {
      const { req, kept } = suggesting();
      input.open(req);
      type("Lobster");
      press("Enter");
      expect(kept).toEqual(["Lobster"]);
    });

    test("the arrows go through the suggestions, and Enter takes the highlighted one", () => {
      const { req, kept } = suggesting();
      input.open(req);
      press("ArrowDown");
      press("ArrowDown");
      expect(input.view()!.highlighted).toBe(1);
      press("Enter");
      expect(kept).toEqual(["bold"]);
      expect(input.isOpen()).toBe(false);
    });

    test("up from nothing goes to the last, and the arrows stop at the ends", () => {
      input.open(suggesting().req);
      press("ArrowUp");
      expect(input.view()!.highlighted).toBe(3);
      press("ArrowDown");
      expect(input.view()!.highlighted).toBe(3);
      press("ArrowUp");
      press("ArrowUp");
      press("ArrowUp");
      press("ArrowUp");
      expect(input.view()!.highlighted).toBe(0);
    });

    test("typing forgets which was highlighted, since the suggestions have changed", () => {
      input.open(suggesting().req);
      press("ArrowDown");
      type("s");
      expect(input.view()!.highlighted).toBe(-1);
    });

    test("Enter with nothing highlighted keeps what was typed", () => {
      const { req, kept } = suggesting();
      input.open(req);
      type("mo");
      press("Enter");
      expect(kept).toEqual(["mo"]);
    });

    test("a tap on a suggestion takes it and keeps it; pointing at one highlights it", () => {
      const { req, kept } = suggesting();
      input.open(req);
      input.highlightSuggestion(2);
      expect(input.view()!.highlighted).toBe(2);
      input.highlightSuggestion(9); // not a suggestion
      expect(input.view()!.highlighted).toBe(2);
      input.pickSuggestion(2);
      expect(kept).toEqual(["serif"]);
      expect(input.isOpen()).toBe(false);
    });

    test("a tap on a suggestion among those that fit is the one that fits, not the one at that place in the whole list", () => {
      const { req, kept } = suggesting();
      input.open(req);
      type("s");
      input.pickSuggestion(1); // sans, serif
      expect(kept).toEqual(["serif"]);
    });

    test("the suggestions that fit are worked out once for the same typed text, not at every look", () => {
      input.open(suggesting().req);
      type("s");
      const first = input.view()!.suggestions;
      expect(input.view()!.suggestions).toBe(first);
      type("se");
      expect(input.view()!.suggestions).not.toBe(first);
    });

    describe("when there are more than show", () => {
      /** Twenty suggestions, which is more than the field lists at once. */
      const MANY = Array.from({ length: 20 }, (_, i) => `font${i}`);
      const many = () => request("font0", { suggestions: MANY });

      test("start at the top, and scrolling moves them by the distance given, to their ends", () => {
        input.open(many().req);
        input.setRows(8);
        expect(input.view()!.top).toBe(0);
        input.scrollSuggestions(2.5);
        expect(input.view()!.top).toBe(2.5);
        input.scrollSuggestions(100);
        expect(input.view()!.top).toBe(12); // twenty, eight shown
        input.scrollSuggestions(-100);
        expect(input.view()!.top).toBe(0);
      });

      test("the arrows scroll the list to keep the highlighted one in sight, so Enter never takes one that is not shown", () => {
        const { req, kept } = many();
        input.open(req);
        input.setRows(8);
        for (let i = 0; i < 10; i++) press("ArrowDown");
        const view = input.view()!;
        expect(view.highlighted).toBe(9);
        expect(view.top).toBeLessThanOrEqual(view.highlighted);
        expect(view.highlighted).toBeLessThan(view.top + 8);
        press("Enter");
        expect(kept).toEqual(["font9"]);
      });

      test("up from none goes to the last, which is shown", () => {
        input.open(many().req);
        input.setRows(8);
        press("ArrowUp");
        expect(input.view()).toMatchObject({ highlighted: 19, top: 12 });
      });

      test("typing starts the list at the top again, and the end of the list follows the rows shown", () => {
        input.open(many().req);
        input.setRows(8);
        input.scrollSuggestions(5);
        type("font1");
        expect(input.view()!.top).toBe(0);
        input.scrollSuggestions(1.5);
        input.setRows(20); // room for them all: nothing is scrolled past
        expect(input.view()!.top).toBe(0);
      });

      test("scrolling does nothing when no field is open", () => {
        input.scrollSuggestions(3);
        expect(input.view()).toBeUndefined();
      });
    });

    test("a field that offers none has no suggestions and no placeholder", () => {
      input.open(request("x").req);
      expect(input.view()).toMatchObject({ suggestions: [], highlighted: -1 });
      expect(input.view()!.placeholder).toBeUndefined();
    });
  });

  describe("laying the blocks out with what is typed", () => {
    /**
     * A program stand-in that records the value it was made with: only what is
     * passed through matters here.
     */
    const program = [] as never; // cast: the input only hands the program to the request's preview, and never looks inside it

    test("the program is as it is when no field is open", () => {
      expect(input.preview(program)).toBe(program);
    });

    test("what was laid out is kept until the program or the text changes, so a caret that blinks does not make the program again", () => {
      let calls = 0;
      const made = [] as never; // cast: see above
      input.open(request("a", { preview: () => (calls++, made) }).req);
      expect(input.preview(program)).toBe(made);
      input.tick(0.6);
      press("ArrowLeft");
      expect(input.preview(program)).toBe(made);
      expect(calls).toBe(1);
      type("ab");
      input.preview(program);
      expect(calls).toBe(2);
      input.preview([] as never); // cast: see above
      expect(calls).toBe(3);
    });

    test("the request is asked for the program with the text typed so far", () => {
      const seen: string[] = [];
      input.open(request("a", { preview: (p, value) => (seen.push(value), p) }).req);
      type("ab");
      input.preview(program);
      expect(seen).toEqual(["ab"]);
    });

    test("a field that cannot make a preview leaves the program as it was, and a field with none does too", () => {
      input.open(request("a", { preview: () => { throw new Error("no such block"); } }).req);
      expect(input.preview(program)).toBe(program);
      input.open(request("a").req);
      expect(input.preview(program)).toBe(program);
    });

    test("once the field is closed, the program is as it is", () => {
      const other = [] as never; // cast: see above
      input.open(request("a", { preview: () => other }).req);
      expect(input.preview(program)).toBe(other);
      input.close(false);
      expect(input.preview(program)).toBe(program);
    });
  });

  describe("what ends an edit", () => {
    test("Enter keeps what was typed and closes the field", () => {
      const { req, kept } = request("old");
      input.open(req);
      type("new");
      press("Enter");
      expect(kept).toEqual(["new"]);
      expect(element()).toBeNull();
      expect(input.isOpen()).toBe(false);
    });

    test("Escape throws it away", () => {
      const { req, kept } = request("old");
      input.open(req);
      type("new");
      press("Escape");
      expect(kept).toEqual([]);
      expect(element()).toBeNull();
    });

    test("losing the focus keeps it", () => {
      const { req, kept } = request("old");
      input.open(req);
      type("new");
      element()!.dispatchEvent(new Event("blur"));
      expect(kept).toEqual(["new"]);
    });

    test("the same value is not a change, and is not handed on", () => {
      const { req, kept } = request("same");
      input.open(req);
      press("Enter");
      expect(kept).toEqual([]);
    });

    test("an emptied field is kept as empty", () => {
      const { req, kept } = request("old");
      input.open(req);
      type("");
      press("Enter");
      expect(kept).toEqual([""]);
    });

    test("opening another field closes the first, keeping what was typed in it (a tap on another field ends the edit of this one)", () => {
      const first = request("one");
      const second = request("two");
      input.open(first.req);
      type("changed");
      input.open(second.req);
      expect(first.kept).toEqual(["changed"]);
      expect(document.body.querySelectorAll("input")).toHaveLength(1);
      expect(input.view()!.text).toBe("two");
    });

    test("closing twice keeps it once", () => {
      const { req, kept } = request("old");
      input.open(req);
      type("new");
      input.close(true);
      input.close(true);
      expect(kept).toEqual(["new"]);
    });
  });

  describe("Tab", () => {
    test("keeps what was typed and asks for the next field", () => {
      const onTab = vi.fn();
      const { req, kept } = request("old", { onTab, canTab: () => true });
      input.open(req);
      type("new");
      const event = press("Tab");
      expect(kept).toEqual(["new"]);
      expect(onTab).toHaveBeenCalledWith(1);
      expect(event.defaultPrevented).toBe(true); // not the browser's own tab, which would leave the page
    });

    test("Shift+Tab asks for the previous one", () => {
      const onTab = vi.fn();
      input.open(request("old", { onTab, canTab: () => true }).req);
      press("Tab", { shiftKey: true });
      expect(onTab).toHaveBeenCalledWith(-1);
    });

    test("with no field to go to, the field stays open and nothing is kept yet", () => {
      const onTab = vi.fn();
      const { req, kept } = request("old", { onTab, canTab: () => false });
      input.open(req);
      type("new");
      press("Tab");
      expect(onTab).not.toHaveBeenCalled();
      expect(kept).toEqual([]);
      expect(input.isOpen()).toBe(true);
    });
  });

  describe("keys typed in the field", () => {
    test("are not for the rest of the page", () => {
      const seen = vi.fn();
      document.addEventListener("keydown", seen);
      input.open(request("a").req);
      press("a");
      press("Delete");
      press("Enter");
      document.removeEventListener("keydown", seen);
      expect(seen).not.toHaveBeenCalled();
    });
  });

  describe("tapping and dragging in the field", () => {
    test("a tap puts the caret at that place", () => {
      input.open(request("hello world").req);
      input.pointerDown(5, 1);
      expect(input.view()).toMatchObject({ from: 5, to: 5 });
    });

    test("dragging selects from where the pointer went down to where it is, either way", () => {
      input.open(request("hello world").req);
      input.pointerDown(3, 1);
      input.dragTo(8);
      expect(input.view()).toMatchObject({ from: 3, to: 8, caret: 8 });
      input.dragTo(1);
      expect(input.view()).toMatchObject({ from: 1, to: 3, caret: 1 });
    });

    test("moving the pointer after it came up selects nothing", () => {
      input.open(request("hello world").req);
      input.pointerDown(3, 1);
      input.pointerUp();
      input.dragTo(8);
      expect(input.view()).toMatchObject({ from: 3, to: 3 });
    });

    test("a second tap in the same place soon after selects the word", () => {
      input.open(request("hello world").req);
      input.pointerDown(8, 1);
      input.pointerUp();
      input.pointerDown(8, 1.2);
      expect(input.view()).toMatchObject({ from: 6, to: 11 });
    });

    test("a second tap long after, or somewhere else, is only another tap", () => {
      input.open(request("hello world").req);
      input.pointerDown(8, 1);
      input.pointerDown(8, 5);
      expect(input.view()).toMatchObject({ from: 8, to: 8 });
      input.pointerDown(1, 5.1);
      expect(input.view()).toMatchObject({ from: 1, to: 1 });
    });

    test("taps and drags with no field open do nothing", () => {
      expect(() => {
        input.pointerDown(1, 0);
        input.dragTo(3);
        input.pointerUp();
      }).not.toThrow();
    });
  });

  describe("what the input asks of a phone and of an input method", () => {
    test("a phone is told not to capitalize, correct or complete, and that Enter means done", () => {
      input.open(request("width").req);
      const el = element()!;
      expect([el.getAttribute("autocapitalize"), el.getAttribute("autocorrect"), el.getAttribute("enterkeyhint")]).toEqual(["off", "off", "done"]);
      expect(el.spellcheck).toBe(false);
    });

    test("Enter that confirms a candidate of an input method does not end the edit, and nor does Escape", () => {
      const { req, kept } = request("a");
      input.open(req);
      type("ab");
      const composing = press("Enter", { isComposing: true });
      expect(input.isOpen()).toBe(true);
      expect(composing.defaultPrevented).toBe(false);
      press("Escape", { isComposing: true });
      expect(input.isOpen()).toBe(true);
      press("Enter", { keyCode: 229 }); // some browsers report a key of a composition only by this
      expect(input.isOpen()).toBe(true);
      press("Enter");
      expect(kept).toEqual(["ab"]);
    });

    test("a key of a composition still does not reach the page", () => {
      input.open(request("a").req);
      let reached = false;
      document.addEventListener("keydown", () => void (reached = true), { once: true });
      press("a", { isComposing: true });
      expect(reached).toBe(false);
    });
  });

  describe("a field that has lost what it belongs to", () => {
    test("is told so, and one that is not open is not", () => {
      expect(input.hasLostAnchor()).toBe(false);
      let rect: typeof RECT | undefined = RECT;
      input.open(request("a", { where: () => rect }).req);
      expect(input.hasLostAnchor()).toBe(false);
      rect = undefined;
      expect(input.hasLostAnchor()).toBe(true);
    });

    test("a blur that comes late from an input that was already replaced does not close the new field", () => {
      input.open(request("one").req);
      const old = element()!;
      input.open(request("two").req);
      old.dispatchEvent(new Event("blur"));
      expect(input.isOpen()).toBe(true);
      expect(input.view()!.text).toBe("two");
    });

    test("the blur of the open input still ends the edit, keeping what was typed", () => {
      const { req, kept } = request("one");
      input.open(req);
      type("uno");
      element()!.dispatchEvent(new Event("blur"));
      expect(input.isOpen()).toBe(false);
      expect(kept).toEqual(["uno"]);
    });
  });

  describe("the size the text is typed at", () => {
    test("is the blocks' size unless the field says otherwise", () => {
      input.open(request("a").req);
      const blocks = input.view()!.textSize;
      input.open(request("a", { textSize: 17 }).req);
      expect(input.view()!.textSize).toBe(17);
      expect(blocks).not.toBe(17);
    });
  });

  describe("the caret", () => {
    test("blinks while time passes, and is shown again by typing", () => {
      input.open(request("a").req);
      expect(input.view()!.caretShown).toBe(true);
      input.tick(0.6);
      expect(input.view()!.caretShown).toBe(false);
      input.tick(0.6);
      expect(input.view()!.caretShown).toBe(true);
      input.tick(0.6);
      type("ab");
      expect(input.view()!.caretShown).toBe(true);
    });

    test("a little time is not a blink", () => {
      input.open(request("a").req);
      input.tick(0.1);
      expect(input.view()!.caretShown).toBe(true);
    });

    test("with no field open, time does not draw anything", () => {
      const before = changes;
      input.tick(5);
      expect(changes).toBe(before);
    });
  });
});

describe("where a caret, a selection and a tap are in a field", () => {
  /**
   * Where a caret, a selection and a tap are in a field of text, with a measure
   * in which every letter is 0.1 wide (a space too, and the bar the code adds to
   * count a trailing space) so the expected places can be worked out by hand.
   */

  /** A text measure in which every character is 0.1 wide. */
  const measure = (text: string) => text.length * 0.1;

  describe("how far along the text a caret is", () => {
    test("it is the width of what comes before it, and nothing before the first letter", () => {
      expect(widthBefore("hello", 0, measure)).toBe(0);
      expect(widthBefore("hello", 2, measure)).toBeCloseTo(0.2);
      expect(widthBefore("hello", 5, measure)).toBeCloseTo(0.5);
    });

    test("a space at the end is counted, even when measuring would ignore it", () => {
      // a measure that ignores a trailing space, as a text engine may
      const trimmed = (text: string) => text.trimEnd().length * 0.1;
      expect(widthBefore("ab  ", 4, trimmed)).toBeCloseTo(0.4);
    });
  });

  describe("which place in the text a tap is at", () => {
    test("a tap before the text is the start, and one past the end is the end", () => {
      expect(indexAt("hello", -1, measure)).toBe(0);
      expect(indexAt("hello", 0, measure)).toBe(0);
      expect(indexAt("hello", 9, measure)).toBe(5);
      expect(indexAt("", 0.3, measure)).toBe(0);
    });

    test("a tap is at the nearer of the two places beside it", () => {
      expect(indexAt("hello", 0.14, measure)).toBe(1);
      expect(indexAt("hello", 0.16, measure)).toBe(2);
      expect(indexAt("hello", 0.36, measure)).toBe(4);
    });

    test("a tap on every place gives that place back", () => {
      const text = "x = width / 2";
      for (let i = 0; i <= text.length; i++) expect(indexAt(text, widthBefore(text, i, measure), measure)).toBe(i);
    });
  });

  describe("the word a double tap selects", () => {
    test("a place inside a word selects that word", () => {
      expect(wordAt("width / 2 - edge", 2)).toEqual({ from: 0, to: 5 });
      expect(wordAt("width / 2 - edge", 14)).toEqual({ from: 12, to: 16 });
    });

    test("a place at the end of a word, or at the end of the text, selects the word before it", () => {
      expect(wordAt("width / 2", 5)).toEqual({ from: 0, to: 5 });
      expect(wordAt("width / 2", 9)).toEqual({ from: 8, to: 9 });
    });

    test("underscores and digits belong to words, and a run of other characters is selected as one", () => {
      expect(wordAt("slit_w2 + 1", 3)).toEqual({ from: 0, to: 7 });
      expect(wordAt("a  +  b", 3)).toEqual({ from: 1, to: 6 });
    });

    test("an empty field has nothing to select", () => {
      expect(wordAt("", 0)).toEqual({ from: 0, to: 0 });
    });
  });

  describe("where the parts of a field being typed in are", () => {
    test("the caret is between the letters it is after and before, and the text starts after the padding", () => {
      const g = fieldGeometry("hello", 2, 2, 2, 0.5, measure);
      expect(g.textX).toBe(FIELD_PAD);
      expect(g.caretX).toBeCloseTo(FIELD_PAD + 0.2 - CARET_W / 2);
      expect(g.selection).toBeUndefined();
    });

    test("a selection runs from its start to its end", () => {
      const g = fieldGeometry("hello", 1, 4, 4, 0.5, measure);
      expect(g.selection!.x).toBeCloseTo(FIELD_PAD + 0.1);
      expect(g.selection!.w).toBeCloseTo(0.3);
    });

    test("the field grows to fit its text, and is never narrower than the chip it replaces", () => {
      expect(fieldGeometry("", 0, 0, 0, 0.3, measure).width).toBe(0.3);
      expect(fieldGeometry("ab", 0, 0, 0, 3, measure).width).toBe(3);
      expect(fieldGeometry("abc", 0, 0, 0, 0.1, measure).width).toBeCloseTo(0.3 + 2 * FIELD_PAD);
      const long = "a-long-expression-that-does-not-fit-in-the-chip-it-came-from";
      const g = fieldGeometry(long, 0, 0, 0, 1.5, measure);
      expect(g.width).toBeCloseTo(g.textW + 2 * FIELD_PAD);
      expect(g.width).toBeGreaterThan(1.5);
    });
  });
});
