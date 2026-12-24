// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import type { Root } from "hast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import {
  findHeadingAtOffset,
  findHeadingInPreview,
  findPreviewLocation,
  getPreviewStructure,
  getSourceHeadings,
  normalizeMarkdownSource,
  readPreviewPosition,
  type PreviewStructure,
} from "./outline";

const processor = unified().use(remarkParse).use(remarkRehype);

function sourceHeadings(markdown: string) {
  const source = normalizeMarkdownSource(markdown);
  const tree = processor.runSync(processor.parse(source), source) as Root;
  return { source, headings: getSourceHeadings(tree, source) };
}

function rect(top: number, height = 20): DOMRect {
  return {
    top,
    bottom: top + height,
    left: 0,
    right: 100,
    width: 100,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function previewFixture() {
  const canvas = document.createElement("div");
  canvas.innerHTML = `
    <h1 data-markdown-offset="0" data-markdown-heading="Intro">Intro</h1>
    <p data-markdown-offset="8">Body</p>
    <h2 data-markdown-offset="20" data-markdown-heading="Details">Details</h2>
  `;
  document.body.appendChild(canvas);
  return canvas;
}

describe("outline source headings", () => {
  test("extracts heading labels, levels and source offsets", () => {
    const markdown = "# 标题\n\n正文\n\n## 二级\n";
    const { headings } = sourceHeadings(markdown);

    expect(headings.map(({ label, level }) => ({ label, level }))).toEqual([
      { label: "标题", level: 1 },
      { label: "二级", level: 2 },
    ]);
    expect(headings[0].offset).toBe(0);
    expect(headings[1].offset).toBe(markdown.indexOf("## 二级"));
  });

  test("normalizes CRLF offsets to the textarea coordinate space", () => {
    const markdown = "# A\r\n\r\n## B\r\n";
    const { source, headings } = sourceHeadings(markdown);

    expect(source).toBe("# A\n\n## B\n");
    expect(headings[1].offset).toBe(source.indexOf("## B"));
  });

  test("keeps inline text in headings", () => {
    const { headings } = sourceHeadings("# **加粗** `代码`\n");
    expect(headings).toHaveLength(1);
    expect(headings[0].label).toContain("加粗");
    expect(headings[0].label).toContain("代码");
  });
});

describe("outline preview structure", () => {
  test("collects headings and sorted source locations from rendered DOM", () => {
    const canvas = previewFixture();
    const structure = getPreviewStructure(canvas, "# Intro\n\nBody\n\n## Details");

    expect(structure.headings).toEqual([
      { label: "Intro", level: 1, offset: 0 },
      { label: "Details", level: 2, offset: 20 },
    ]);
    expect(structure.locations.map((location) => location.offset)).toEqual([0, 8, 20]);
    expect(structure.headingLocations).toHaveLength(2);
    canvas.remove();
  });

  test("finds the preceding heading and preview element for an offset", () => {
    const canvas = previewFixture();
    const structure = getPreviewStructure(canvas, "# Intro\n\nBody\n\n## Details");

    expect(findHeadingAtOffset(structure.headings, 0)).toBe(0);
    expect(findHeadingAtOffset(structure.headings, 12)).toBe(0);
    expect(findHeadingAtOffset(structure.headings, 24)).toBe(20);
    expect(findHeadingAtOffset([], 10)).toBeNull();
    expect(findPreviewLocation(structure.locations, 12)?.dataset.markdownOffset).toBe("8");
    expect(findPreviewLocation(structure.locations, -1)).toBe(structure.locations[0].element);
    canvas.remove();
  });

  test("reads preview position from element rects and the reading line", () => {
    const canvas = previewFixture();
    const structure: PreviewStructure = getPreviewStructure(
      canvas,
      "# Intro\n\nBody\n\n## Details",
    );
    const [heading, paragraph, subheading] = structure.locations;

    canvas.getBoundingClientRect = () => rect(0, 300);
    canvas.scrollTop = 100;
    heading.element.getBoundingClientRect = () => rect(-90);
    paragraph.element.getBoundingClientRect = () => rect(10);
    subheading.element.getBoundingClientRect = () => rect(90);

    // 顶部边缘附近命中 Body，滚动位置映射回正文 offset
    expect(readPreviewPosition(canvas, structure.locations)).toBe(8);
    expect(findHeadingInPreview(canvas, structure.headingLocations)).toBe(0);

    // 滚到底部时高亮最后一个标题
    Object.defineProperty(canvas, "scrollHeight", { value: 200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 120, configurable: true });
    canvas.scrollTop = 80;
    expect(findHeadingInPreview(canvas, structure.headingLocations)).toBe(20);
    canvas.remove();
  });

  test("returns zero position at the top and tolerates missing headings", () => {
    const canvas = previewFixture();
    canvas.scrollTop = 0;
    expect(readPreviewPosition(canvas, [])).toBe(0);
    expect(findHeadingInPreview(canvas, [])).toBeNull();
    canvas.remove();
  });
});
