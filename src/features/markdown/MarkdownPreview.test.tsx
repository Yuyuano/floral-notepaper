import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { MarkdownPreview } from "./MarkdownPreview";

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn(),
}));

describe("MarkdownPreview", () => {
  test("spaces prose and quotes without splitting verse or changing line breaks", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview
        content={"> First  \n> Second\n\nOne\n\nTwo\n\n\nThree"}
        lineHeight={1.6}
        paragraphSpacing={1}
        preserveBlankLines
      />,
    );
    expect(markup).toContain("--preview-line-height:1.6");
    expect(markup).toContain("<br");
    expect(markup.match(/margin-top:1lh/g)).toHaveLength(2);
    expect(markup).toContain("margin-top:2lh");
    expect(markup).toContain("margin-bottom:0");
  });

  test("keeps legacy defaults and supports fractional gaps with HTML enabled", () => {
    const content = "First\r\n  \r\n\r\nSecond";
    expect(renderToStaticMarkup(<MarkdownPreview content={content} />)).not.toContain(
      "margin-top:",
    );
    const markup = renderToStaticMarkup(
      <MarkdownPreview content={content} paragraphSpacing={0.5} renderHtml />,
    );
    expect(markup).toContain("margin-top:0.5lh");
  });

  test("does not insert spacing within lists or across code blocks", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview
        content={"- One\n\n  Two\n\n~~~\nx\n\ny\n~~~\n\nEnd"}
        paragraphSpacing={1}
        preserveBlankLines
      />,
    );
    expect(markup).not.toContain("margin-top:");
  });

  test("renders KaTeX math with the installed katex package", () => {
    const markup = renderToStaticMarkup(<MarkdownPreview content="$E=mc^2$" />);
    expect(markup).toContain('class="katex"');
    expect(markup).toContain("katex-html");
  });

  test("renders single line breaks as breaks only when enabled", () => {
    const off = renderToStaticMarkup(<MarkdownPreview content={"第一行\n第二行"} />);
    expect(off).not.toContain("<br");
    const on = renderToStaticMarkup(<MarkdownPreview content={"第一行\n第二行"} softLineBreaks />);
    expect(on).toContain("<br");
  });

  test("renders ==highlight== as a themed mark element", () => {
    const markup = renderToStaticMarkup(<MarkdownPreview content="前 ==重点== 后" />);

    expect(markup).toContain('<mark class="markdown-highlight">重点</mark>');
  });

  test("renders ==highlight== alongside raw <mark> in the HTML pipeline", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview content={"==重点== 与 <mark>原生</mark>"} renderHtml />,
    );

    expect(markup).toContain('<mark class="markdown-highlight">重点</mark>');
    expect(markup).toContain("<mark>原生</mark>");
  });

  test("keeps ==highlight== markers literal inside code blocks and comparison text", () => {
    const codeMarkup = renderToStaticMarkup(<MarkdownPreview content={"```text\n==x==\n```"} />);
    expect(codeMarkup).not.toContain("markdown-highlight");
    expect(codeMarkup).toContain("==x==");

    const compareMarkup = renderToStaticMarkup(<MarkdownPreview content="a == b" />);
    expect(compareMarkup).not.toContain("markdown-highlight");
    expect(compareMarkup).toContain("a == b");
  });

  test("keeps inline formatting inside ==highlight==", () => {
    const markup = renderToStaticMarkup(<MarkdownPreview content="==重点 **加粗**==" />);
    expect(markup).toContain('<mark class="markdown-highlight">');
    expect(markup).toContain("<strong");
    expect(markup).toContain("加粗");
  });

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

  test("renders task lists without bullet discs, isolates checked text, and includes copy button", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview
        content={"- [x] 父任务\n  - [ ] 未完成子任务\n- [ ] 独立待办"}
        onContentChange={() => {}}
      />,
    );

    expect(markup).toContain("contains-task-list");
    expect(markup).toContain("list-none");
    expect(markup).not.toContain("list-disc");
    expect(markup).toContain('data-task-checked="true"');
    expect(markup).toContain('data-task-checked="false"');
    expect(markup).toContain("task-list-item-text");
    expect(markup).toContain("task-copy-btn");

    const checkedTextIdx = markup.indexOf('<span class="task-list-item-text">父任务</span>');
    const nestedUlIdx = markup.indexOf('<ul class="contains-task-list', checkedTextIdx);
    expect(checkedTextIdx).toBeGreaterThan(-1);
    expect(nestedUlIdx).toBeGreaterThan(checkedTextIdx);
  });

  test("renders file links with their href preserved for navigation", () => {
    // react-markdown 会把 href 中的非 ASCII 字符百分号编码，
    // 预览点击侧再由 classifyMarkdownLink 解码
    const markup = renderToStaticMarkup(
      <MarkdownPreview content="[周报](./周报.md#概述)\n\n[官网](https://example.com)" />,
    );

    expect(markup).toContain('href="./%E5%91%A8%E6%8A%A5.md#%E6%A6%82%E8%BF%B0"');
    expect(markup).toContain('href="https://example.com"');
  });

  test("keeps file url hrefs that react-markdown would blank out by default", () => {
    const content = "[笔记](file:///D:/docs/笔记.md)";
    for (const renderHtml of [false, true]) {
      const markup = renderToStaticMarkup(
        <MarkdownPreview content={content} renderHtml={renderHtml} />,
      );
      expect(markup).toContain('href="file:///D:/docs/%E7%AC%94%E8%AE%B0.md"');
    }
  });

  test("pauses rendering for very large content until user confirms", () => {
    const markup = renderToStaticMarkup(
      <MarkdownPreview content={`# 标题\n${"a".repeat(250_001)}`} />,
    );

    expect(markup).toContain("内容较大");
    expect(markup).toContain("仍要渲染完整预览");
    expect(markup).not.toContain("<h1");
  });
});
