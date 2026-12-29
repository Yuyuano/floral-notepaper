import { describe, expect, test } from "vitest";
import { computeTabIndentEdit } from "./tabIndent";

describe("computeTabIndentEdit (spaces)", () => {
  test("inserts spaces to the next tab stop when there is no selection", () => {
    expect(computeTabIndentEdit("abc", 0, 0, 4, false)).toEqual({
      value: "    abc",
      selectionStart: 4,
      selectionEnd: 4,
    });
    expect(computeTabIndentEdit("ab", 2, 2, 4, false)).toEqual({
      value: "ab  ",
      selectionStart: 4,
      selectionEnd: 4,
    });
  });

  test("indents every line touched by a multi-line selection", () => {
    const edit = computeTabIndentEdit("a\nb\nc", 0, 3, 4, false);
    expect(edit.value).toBe("    a\n    b\nc");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(11);
  });

  test("does not indent a trailing empty line when selection ends after a newline", () => {
    expect(computeTabIndentEdit("a\nb", 0, 2, 2, false).value).toBe("  a\nb");
    expect(computeTabIndentEdit("a\nb\n", 0, 4, 2, false).value).toBe("  a\n  b\n");
  });

  test("indents a single-line non-empty selection without replacing text", () => {
    expect(computeTabIndentEdit("abc", 1, 2, 2, false)).toEqual({
      value: "  abc",
      selectionStart: 3,
      selectionEnd: 4,
    });
  });

  test("outdents spaces up to the configured width and a single tab", () => {
    expect(computeTabIndentEdit("    abc", 4, 7, 4, true)).toEqual({
      value: "abc",
      selectionStart: 0,
      selectionEnd: 3,
    });
    expect(computeTabIndentEdit("  abc", 2, 5, 4, true)).toEqual({
      value: "abc",
      selectionStart: 0,
      selectionEnd: 3,
    });
    expect(computeTabIndentEdit("\tabc", 1, 4, 4, true)).toEqual({
      value: "abc",
      selectionStart: 0,
      selectionEnd: 3,
    });
  });

  test("outdents multiple selected lines and clamps cursor inside removed spaces", () => {
    const edit = computeTabIndentEdit("    a\n  b\nc", 0, 9, 4, true);
    expect(edit.value).toBe("a\nb\nc");
    expect(edit.selectionStart).toBe(0);
    expect(edit.selectionEnd).toBe(3);

    const cursorInside = computeTabIndentEdit("    abc", 2, 2, 4, true);
    expect(cursorInside.value).toBe("abc");
    expect(cursorInside.selectionStart).toBe(0);
    expect(cursorInside.selectionEnd).toBe(0);
  });
});
