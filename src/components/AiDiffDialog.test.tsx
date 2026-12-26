// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AiDiffDialog, type AiOptimizeDiff } from "./AiDiffDialog";

const pending: AiOptimizeDiff = {
  noteId: "note-1",
  originalTitle: "旧标题",
  originalContent: "第一行\n旧内容\n结尾",
  resultTitle: "新标题",
  resultContent: "第一行\n新内容\n结尾",
};

describe("AiDiffDialog", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
  });

  test("shows title and line changes and handles apply/cancel", () => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    act(() => {
      root.render(<AiDiffDialog pending={pending} onApply={onApply} onCancel={onCancel} />);
    });

    expect(document.body.textContent).toContain("AI 优化结果对比");
    expect(document.body.textContent).toContain("新增 1 行 · 删除 1 行");
    expect(document.body.textContent).toContain("旧标题");
    expect(document.body.textContent).toContain("新标题");
    expect(document.body.textContent).toContain("旧内容");
    expect(document.body.textContent).toContain("新内容");

    const buttons = [...document.querySelectorAll("button")];
    const apply = buttons.find((button) => button.textContent === "应用更改");
    const cancel = buttons.find((button) => button.textContent === "取消");
    expect(apply).toBeTruthy();
    expect(cancel).toBeTruthy();

    act(() => apply?.click());
    expect(onApply).toHaveBeenCalledTimes(1);
    act(() => cancel?.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test("folds long unchanged runs and expands on click", () => {
    const before = Array.from({ length: 12 }, (_, index) => `line ${index}`).join("\n");
    const longPending: AiOptimizeDiff = {
      noteId: "note-2",
      originalTitle: null,
      originalContent: before,
      resultTitle: null,
      resultContent: `${before}\nchanged`,
    };
    act(() => {
      root.render(<AiDiffDialog pending={longPending} onApply={vi.fn()} onCancel={vi.fn()} />);
    });

    const fold = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("展开 6 行未改动内容"),
    );
    expect(fold).toBeTruthy();
    expect(document.body.textContent).not.toContain("line 5");

    act(() => fold?.click());
    expect(document.body.textContent).toContain("line 5");
  });
});
