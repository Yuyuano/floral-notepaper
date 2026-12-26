import { describe, expect, it } from "vitest";
import { buildDiffViewItems, diffLines, summarizeDiff } from "./diff";

describe("AI optimize diff", () => {
  it("marks identical content as equal with line numbers", () => {
    const rows = diffLines("第一行\n第二行", "第一行\n第二行");
    expect(rows).toEqual([
      { type: "equal", text: "第一行", oldLine: 1, newLine: 1 },
      { type: "equal", text: "第二行", oldLine: 2, newLine: 2 },
    ]);
    expect(summarizeDiff(rows)).toEqual({ added: 0, removed: 0 });
  });

  it("reports replaced lines as delete then insert", () => {
    const rows = diffLines("# 标题\n旧段落\n结尾", "# 标题\n新段落\n结尾");
    expect(rows.map((row) => [row.type, row.text, row.oldLine, row.newLine])).toEqual([
      ["equal", "# 标题", 1, 1],
      ["delete", "旧段落", 2, undefined],
      ["insert", "新段落", undefined, 2],
      ["equal", "结尾", 3, 3],
    ]);
    expect(summarizeDiff(rows)).toEqual({ added: 1, removed: 1 });
  });

  it("handles insertions and deletions at boundaries", () => {
    const added = diffLines("", "a\nb");
    expect(added.map((row) => row.type)).toEqual(["insert", "insert"]);
    expect(added.map((row) => row.newLine)).toEqual([1, 2]);

    const removed = diffLines("a\nb", "");
    expect(removed.map((row) => row.type)).toEqual(["delete", "delete"]);
    expect(removed.map((row) => row.oldLine)).toEqual([1, 2]);
  });

  it("ignores CRLF versus LF differences", () => {
    const rows = diffLines("a\r\nb\r\n", "a\nb\n");
    expect(rows.every((row) => row.type === "equal")).toBe(true);
    expect(summarizeDiff(rows)).toEqual({ added: 0, removed: 0 });
  });

  it("shows a trailing newline difference as an empty added line", () => {
    const rows = diffLines("a", "a\n");
    expect(rows).toEqual([
      { type: "equal", text: "a", oldLine: 1, newLine: 1 },
      { type: "insert", text: "", newLine: 2 },
    ]);
  });

  it("falls back to block replacement for very large rewrites", () => {
    const before = Array.from({ length: 1600 }, (_, i) => `old ${i}`).join("\n");
    const after = Array.from({ length: 1600 }, (_, i) => `new ${i}`).join("\n");
    const rows = diffLines(before, after);
    expect(summarizeDiff(rows)).toEqual({ added: 1600, removed: 1600 });
    expect(rows.every((row) => row.type !== "equal")).toBe(true);
  });

  it("folds long unchanged runs and expands them on request", () => {
    const before = Array.from({ length: 12 }, (_, i) => `line ${i}`).join("\n");
    const after = [before, "changed"].join("\n");
    const rows = diffLines(before, after);

    const collapsed = buildDiffViewItems(rows, new Set());
    expect(collapsed.some((item) => item.kind === "fold")).toBe(true);
    const fold = collapsed.find((item) => item.kind === "fold");
    expect(fold && fold.kind === "fold" ? fold.hiddenCount : 0).toBe(6);

    const expanded = buildDiffViewItems(rows, new Set([0]));
    expect(expanded.every((item) => item.kind === "row")).toBe(true);
    expect(expanded).toHaveLength(rows.length);
  });
});
