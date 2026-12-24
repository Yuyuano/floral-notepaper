import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { MarkdownPreview } from "./MarkdownPreview";

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn(),
}));

describe("MarkdownPreview", () => {
  test("marks rendered Markdown content as selectable", () => {
    const markup = renderToStaticMarkup(<MarkdownPreview content="# 花笺\n\n正文" />);

    expect(markup).toContain("markdown-selectable");
    expect(markup).toContain("<h1");
    expect(markup).toContain("花笺");
    expect(markup).toContain("正文");
  });

  test("renders CJK punctuation adjacent emphasis and ignores single tilde", () => {
    const markup = renderToStaticMarkup(<MarkdownPreview content={"**限制：**硬链接\n\n1~2 天"} />);

    expect(markup).toMatch(/<strong[^>]*>限制：<\/strong>硬链接/);
    expect(markup).toContain("1~2 天");
    expect(markup).not.toContain("<del>");
  });

  test("renders standalone img HTML with preserved width when HTML rendering is off", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview
        content={'<img src="images/a.png" alt="猫" style="width: 240px; max-width: 100%;">'}
      />,
    );

    expect(markup).toContain("<img");
    expect(markup).toContain("images/a.png");
    expect(markup).toContain("width:240px");
  });

  test("shows line numbers and collapse toolbar controls in code blocks", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview content={"```ts\nconst a = 1;\nconst b = 2;\n```"} codeBlockLineNumbers />,
    );

    expect(markup).toContain("md-code-line-number");
    expect(markup).toContain("md-code-toolbar");
    expect(markup).toContain(">1<");
    expect(markup).toContain(">2<");
  });

  test("keeps code block controls outside the horizontally scrollable pre", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview content={"```text\nvery long code line\n```"} />,
    );

    const preCloseIndex = markup.indexOf("</pre>");
    const buttonIndex = markup.indexOf("<button");

    expect(markup).toContain("markdown-code-block");
    expect(markup).toContain("markdown-code-scroll");
    expect(preCloseIndex).toBeGreaterThan(-1);
    expect(buttonIndex).toBeGreaterThan(preCloseIndex);
  });
});
