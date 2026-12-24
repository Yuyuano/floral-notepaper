// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { i18n } from "../../locales";
import { WysiwygEditor, type WysiwygEditorHandle } from "./WysiwygEditor";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `asset://${path}`,
}));

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("IntersectionObserver", ObserverStub);
vi.stubGlobal("ResizeObserver", ObserverStub);

function flush(ms = 0) {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

describe("WysiwygEditor", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  test("renders markdown, preserves source and syncs external content updates", async () => {
    const handleRef: { current: WysiwygEditorHandle | null } = { current: null };
    const onContentChange = vi.fn();
    const onUploadImage = vi.fn(async () => "images/note/1.png");

    const renderEditor = async (content: string) => {
      await act(async () => {
        root.render(
          <StrictMode>
            <I18nextProvider i18n={i18n}>
              <WysiwygEditor
                content={content}
                allowImageUpload
                zoomEnabled={false}
                codeWrap
                codeBlockLineNumbers
                handleRef={handleRef}
                onContentChange={onContentChange}
                onZoom={() => undefined}
                onUploadImage={onUploadImage}
              />
            </I18nextProvider>
          </StrictMode>,
        );
      });
      await flush(80);
    };

    const markdown = [
      "# 标题",
      "",
      "- [ ] 待办",
      "- [x] 已完成",
      "",
      "> [!NOTE]",
      "> 提示内容",
      "",
      "| 列 A | 列 B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "```ts",
      "const answer = 42;",
      "```",
      "",
      "**限制：**硬链接",
      "",
      "1~2 天",
      "",
      "$E=mc^2$",
      "",
    ].join("\n");

    await renderEditor(markdown);

    expect(container.querySelectorAll(".ProseMirror")).toHaveLength(1);
    expect(container.textContent).toContain("标题");
    expect(container.textContent).toContain("待办");
    const strongTexts = Array.from(container.querySelectorAll("strong"), (el) => el.textContent);
    expect(strongTexts).toContain("限制：");
    expect(container.querySelector("del")).toBeNull();
    expect(handleRef.current?.getMarkdown()).toBe(markdown);
    expect(onContentChange).not.toHaveBeenCalled();

    await renderEditor("更新后的内容\n");
    expect(container.textContent).toContain("更新后的内容");
    expect(handleRef.current?.getMarkdown()).toBe("更新后的内容\n");
    expect(onContentChange).not.toHaveBeenCalled();
  });
});
