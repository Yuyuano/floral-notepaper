export interface TabIndentEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

interface LineRemoval {
  lineStart: number;
  removed: number;
}

function lineStartOf(value: string, index: number): number {
  return value.lastIndexOf("\n", index - 1) + 1;
}

function lineEndOf(value: string, index: number): number {
  const next = value.indexOf("\n", index);
  return next === -1 ? value.length : next;
}

function mapOffsetAfterRemovals(offset: number, removals: readonly LineRemoval[]): number {
  let removedBefore = 0;
  for (const removal of removals) {
    if (removal.removed === 0) continue;
    const removalStart = removal.lineStart;
    const removalEnd = removal.lineStart + removal.removed;
    if (offset >= removalEnd) {
      removedBefore += removal.removed;
    } else if (offset > removalStart) {
      removedBefore += offset - removalStart;
      break;
    } else {
      break;
    }
  }
  return offset - removedBefore;
}

function countLineStartsBefore(offset: number, lineStarts: readonly number[]): number {
  let count = 0;
  for (const lineStart of lineStarts) {
    if (lineStart < offset) count += 1;
  }
  return count;
}

/**
 * 计算 Tab / Shift+Tab 的纯文本改写，支持空格缩进与反缩进。
 * 不依赖 DOM，便于单测；App 层再应用到 textarea。
 */
export function computeTabIndentEdit(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  indentSize: number,
  outdent: boolean,
): TabIndentEdit {
  const size = Math.max(1, Math.min(8, Math.round(indentSize)));
  const spaces = " ".repeat(size);
  const start = Math.min(selectionStart, selectionEnd);
  const end = Math.max(selectionStart, selectionEnd);
  const selected = value.slice(start, end);
  const spansMultipleLines = selected.includes("\n");

  if (outdent) {
    const firstLineStart = lineStartOf(value, start);
    const lastLineEnd =
      spansMultipleLines && end > start && value[end - 1] === "\n"
        ? end - 1
        : lineEndOf(value, Math.max(start, end));
    const block = value.slice(firstLineStart, lastLineEnd);
    const lines = block.split("\n");
    const removals: LineRemoval[] = [];
    let cursor = firstLineStart;
    const nextLines = lines.map((line) => {
      let removeCount = 0;
      if (line.startsWith("\t")) {
        removeCount = 1;
      } else {
        while (removeCount < size && line[removeCount] === " ") {
          removeCount += 1;
        }
      }
      removals.push({ lineStart: cursor, removed: removeCount });
      cursor += line.length + 1;
      return line.slice(removeCount);
    });
    const nextValue =
      value.slice(0, firstLineStart) + nextLines.join("\n") + value.slice(lastLineEnd);
    return {
      value: nextValue,
      selectionStart: mapOffsetAfterRemovals(selectionStart, removals),
      selectionEnd: mapOffsetAfterRemovals(selectionEnd, removals),
    };
  }

  if (!spansMultipleLines && selected.length === 0) {
    const lineStart = lineStartOf(value, start);
    const column = start - lineStart;
    const remaining = size - (column % size);
    const nextValue = value.slice(0, start) + " ".repeat(remaining) + value.slice(start);
    return {
      value: nextValue,
      selectionStart: start + remaining,
      selectionEnd: start + remaining,
    };
  }

  if (!spansMultipleLines) {
    // 单行选区：给整行加缩进，保持选区仍覆盖原文本。
    const lineStart = lineStartOf(value, start);
    const nextValue = value.slice(0, lineStart) + spaces + value.slice(lineStart);
    return {
      value: nextValue,
      selectionStart: start + size,
      selectionEnd: end + size,
    };
  }

  const firstLineStart = lineStartOf(value, start);
  const lastLineEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const block = value.slice(firstLineStart, lastLineEnd);
  const lines = block.split("\n");
  const lineStarts: number[] = [];
  let cursor = firstLineStart;
  for (const line of lines) {
    lineStarts.push(cursor);
    cursor += line.length + 1;
  }
  const nextBlock = lines.map((line) => spaces + line).join("\n");
  const nextValue = value.slice(0, firstLineStart) + nextBlock + value.slice(lastLineEnd);
  const startLinesBefore = countLineStartsBefore(selectionStart, lineStarts);
  const endLinesBefore = countLineStartsBefore(selectionEnd, lineStarts);
  return {
    value: nextValue,
    selectionStart: selectionStart + startLinesBefore * size,
    selectionEnd: selectionEnd + endLinesBefore * size,
  };
}

const textareaValueSetter =
  typeof HTMLTextAreaElement === "undefined"
    ? undefined
    : Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

/** 将空格缩进结果应用到 textarea，并通过原生 input 事件同步 React 状态。 */
export function applySpaceTabIndent(
  textarea: HTMLTextAreaElement,
  indentSize: number,
  outdent: boolean,
): TabIndentEdit {
  const edit = computeTabIndentEdit(
    textarea.value,
    textarea.selectionStart,
    textarea.selectionEnd,
    indentSize,
    outdent,
  );
  textareaValueSetter?.call(textarea, edit.value);
  textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  return edit;
}
