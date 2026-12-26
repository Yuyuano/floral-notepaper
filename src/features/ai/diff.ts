export type DiffRowType = "equal" | "delete" | "insert";

export interface DiffRow {
  type: DiffRowType;
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface DiffSummary {
  added: number;
  removed: number;
}

export type DiffViewItem =
  | { kind: "row"; row: DiffRow; key: string }
  | { kind: "fold"; key: string; runStart: number; hiddenCount: number };

type DiffOp = { type: DiffRowType; text: string };

// 避免对超长/完全改写的文章分配过大的 Myers 轨迹表
const MAX_DIFF_TOTAL_LINES = 3000;
const MAX_DIFF_EDIT_DISTANCE = 1200;

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

function splitLines(text: string, stripTrailingEmpty: boolean): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (stripTrailingEmpty && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function replaceBlock(a: string[], b: string[]): DiffOp[] {
  return [
    ...a.map((text): DiffOp => ({ type: "delete", text })),
    ...b.map((text): DiffOp => ({ type: "insert", text })),
  ];
}

function diffMiddle(a: string[], b: string[]): DiffOp[] {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((text): DiffOp => ({ type: "insert", text }));
  if (m === 0) return a.map((text): DiffOp => ({ type: "delete", text }));
  if (n + m > MAX_DIFF_TOTAL_LINES) return replaceBlock(a, b);

  const max = n + m;
  const offset = max;
  const v = new Int32Array(2 * max + 1);
  const trace: Int32Array[] = [];
  let foundAt = -1;

  const limit = Math.min(max, MAX_DIFF_EDIT_DISTANCE);
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        foundAt = d;
        break;
      }
    }
    if (foundAt >= 0) break;
  }

  if (foundAt < 0) return replaceBlock(a, b);

  const ops: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = foundAt; d >= 0; d--) {
    const snapshot = trace[d];
    const k = x - y;
    let prevK: number;
    if (k === -d || (k !== d && snapshot[offset + k - 1] < snapshot[offset + k + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = snapshot[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: "equal", text: a[x - 1] });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === prevX) {
        ops.push({ type: "insert", text: b[y - 1] });
        y--;
      } else {
        ops.push({ type: "delete", text: a[x - 1] });
        x--;
      }
    }
  }
  ops.reverse();
  return ops;
}

function computeOperations(a: string[], b: string[]): DiffOp[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const middle = diffMiddle(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix));
  return [
    ...a.slice(0, prefix).map((text): DiffOp => ({ type: "equal", text })),
    ...middle,
    ...a.slice(a.length - suffix).map((text): DiffOp => ({ type: "equal", text })),
  ];
}

/** 按行比较原文与优化结果；忽略 CRLF/LF 换行符差异 */
export function diffLines(before: string, after: string): DiffRow[] {
  const oldText = normalizeNewlines(before);
  const newText = normalizeNewlines(after);
  const stripTrailingEmpty = oldText.endsWith("\n") && newText.endsWith("\n");
  const oldLines = splitLines(oldText, stripTrailingEmpty);
  const newLines = splitLines(newText, stripTrailingEmpty);
  const operations = computeOperations(oldLines, newLines);

  let oldLine = 1;
  let newLine = 1;
  const rows: DiffRow[] = [];
  for (const operation of operations) {
    if (operation.type === "equal") {
      rows.push({ type: "equal", text: operation.text, oldLine: oldLine++, newLine: newLine++ });
    } else if (operation.type === "delete") {
      rows.push({ type: "delete", text: operation.text, oldLine: oldLine++ });
    } else {
      rows.push({ type: "insert", text: operation.text, newLine: newLine++ });
    }
  }
  return rows;
}

export function summarizeDiff(rows: readonly DiffRow[]): DiffSummary {
  let added = 0;
  let removed = 0;
  for (const row of rows) {
    if (row.type === "insert") added++;
    else if (row.type === "delete") removed++;
  }
  return { added, removed };
}

/**
 * 生成用于展示的行列表：长段未改动内容默认折叠，只保留改动处上下文的若干行。
 * expandedRuns 记录已展开的折叠段起始下标。
 */
export function buildDiffViewItems(
  rows: readonly DiffRow[],
  expandedRuns: ReadonlySet<number>,
  context = 3,
): DiffViewItem[] {
  const items: DiffViewItem[] = [];
  const pushRow = (row: DiffRow, index: number) =>
    items.push({ kind: "row", row, key: `row-${index}` });

  let i = 0;
  while (i < rows.length) {
    if (rows[i].type !== "equal") {
      pushRow(rows[i], i);
      i++;
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j].type === "equal") j++;
    const length = j - i;
    if (length <= context * 2 + 1 || expandedRuns.has(i)) {
      for (let k = i; k < j; k++) pushRow(rows[k], k);
    } else {
      for (let k = i; k < i + context; k++) pushRow(rows[k], k);
      items.push({
        kind: "fold",
        key: `fold-${i}`,
        runStart: i,
        hiddenCount: length - context * 2,
      });
      for (let k = j - context; k < j; k++) pushRow(rows[k], k);
    }
    i = j;
  }
  return items;
}
