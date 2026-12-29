import { describe, expect, test } from "vitest";
import { toggleHighlightSelection } from "./highlightSelection";

describe("toggleHighlightSelection", () => {
  test("wraps selected text with highlight markers and keeps selection on content", () => {
    expect(toggleHighlightSelection("前重点后", 1, 3, "高亮文本")).toEqual({
      result: "前==重点==后",
      cursorStart: 3,
      cursorEnd: 5,
    });
  });

  test("inserts fallback text when selection is empty", () => {
    expect(toggleHighlightSelection("ab", 1, 1, "高亮文本")).toEqual({
      result: "a==高亮文本==b",
      cursorStart: 3,
      cursorEnd: 7,
    });
  });

  test("removes markers when selection already includes them", () => {
    expect(toggleHighlightSelection("前==重点==后", 1, 7, "高亮文本")).toEqual({
      result: "前重点后",
      cursorStart: 1,
      cursorEnd: 3,
    });
  });

  test("removes surrounding markers when selection covers only inner content", () => {
    expect(toggleHighlightSelection("前==重点==后", 3, 5, "高亮文本")).toEqual({
      result: "前重点后",
      cursorStart: 1,
      cursorEnd: 3,
    });
  });

  test("does not treat empty markers as removable highlight", () => {
    expect(toggleHighlightSelection("a====b", 1, 5, "高亮文本").result).toBe("a========b");
  });
});
