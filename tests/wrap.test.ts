import { describe, expect, test } from "vitest";
import { wrapText } from "blockspression/src/ui/wrap";

/**
 * Breaking text into lines, with a measure in which every character is 0.1 wide
 * so that the lines can be worked out by hand.
 */

/** A text measure in which every character is 0.1 wide. */
const measure = (text: string) => text.length * 0.1;

describe("breaking text into lines", () => {
  test("text that fits is one line", () => {
    expect(wrapText("one two", 1, measure)).toEqual(["one two"]);
  });

  test("a line breaks at a space, and takes as many words as fit", () => {
    expect(wrapText("aaa bbb ccc ddd", 0.8, measure)).toEqual(["aaa bbb", "ccc ddd"]);
    expect(wrapText("aaa bbb ccc ddd", 0.4, measure)).toEqual(["aaa", "bbb", "ccc", "ddd"]);
  });

  test("a word that is too wide by itself is cut between letters", () => {
    expect(wrapText("abcdefghij", 0.4, measure)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("ab abcdefghij", 0.4, measure)).toEqual(["ab", "abcd", "efgh", "ij"]);
  });

  test("a break in the text is kept, and so is an empty line", () => {
    expect(wrapText("one\n\ntwo", 1, measure)).toEqual(["one", "", "two"]);
  });

  test("no line is wider than the width, whatever the text", () => {
    const text = "Use them below this block as: plate_w plate_d plate_h  plate_x0 plate_x1";
    for (const line of wrapText(text, 1.5, measure)) expect(measure(line)).toBeLessThanOrEqual(1.5 + 1e-9);
  });

  test("nothing is lost: the words come out in order", () => {
    const text = "the quick brown fox jumps over the lazy dog";
    expect(wrapText(text, 1.2, measure).join(" ")).toBe(text);
  });

  test("no text is one empty line", () => {
    expect(wrapText("", 1, measure)).toEqual([""]);
  });
});
