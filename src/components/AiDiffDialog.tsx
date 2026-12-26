import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { buildDiffViewItems, diffLines, summarizeDiff, type DiffRow } from "../features/ai/diff";

export interface AiOptimizeDiff {
  noteId: string;
  originalTitle: string | null;
  originalContent: string;
  resultTitle: string | null;
  resultContent: string;
}

interface AiDiffDialogProps {
  pending: AiOptimizeDiff | null;
  onApply: () => void;
  onCancel: () => void;
}

function DiffRowView({ row }: { row: DiffRow }) {
  const isInsert = row.type === "insert";
  const isDelete = row.type === "delete";

  return (
    <div
      className={`grid grid-cols-[2.75rem_2.75rem_1.25rem_minmax(0,1fr)] text-[12px] leading-[20px] ${
        isInsert ? "bg-bamboo-mist/50" : isDelete ? "bg-danger-bg" : ""
      }`}
    >
      <span className="px-2 text-right text-[10.5px] text-ink-ghost/60 select-none tabular-nums">
        {row.oldLine ?? ""}
      </span>
      <span className="px-2 text-right text-[10.5px] text-ink-ghost/60 select-none tabular-nums">
        {row.newLine ?? ""}
      </span>
      <span
        className={`select-none text-center font-mono ${
          isInsert ? "text-bamboo" : isDelete ? "text-red-400" : "text-transparent"
        }`}
        aria-hidden="true"
      >
        {isInsert ? "+" : isDelete ? "-" : " "}
      </span>
      <span
        className={`whitespace-pre-wrap break-words pr-3 font-mono ${
          isInsert ? "text-ink" : isDelete ? "text-ink-soft" : "text-ink-faint"
        }`}
      >
        {row.text || " "}
      </span>
    </div>
  );
}

export function AiDiffDialog({ pending, onApply, onCancel }: AiDiffDialogProps) {
  const { t } = useTranslation();
  const [expandedRuns, setExpandedRuns] = useState<Set<number>>(new Set());

  useEffect(() => {
    setExpandedRuns(new Set());
  }, [pending]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onCancel();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [pending, onCancel]);

  const rows = useMemo(
    () => (pending ? diffLines(pending.originalContent, pending.resultContent) : []),
    [pending],
  );
  const summary = useMemo(() => summarizeDiff(rows), [rows]);
  const viewItems = useMemo(() => buildDiffViewItems(rows, expandedRuns), [rows, expandedRuns]);

  if (!pending) return null;

  const titleChanged =
    pending.originalTitle !== null &&
    pending.resultTitle !== null &&
    pending.resultTitle !== pending.originalTitle;
  const contentChanged = pending.originalContent !== pending.resultContent;

  const toggleRun = (runStart: number) => {
    setExpandedRuns((current) => {
      const next = new Set(current);
      if (next.has(runStart)) next.delete(runStart);
      else next.add(runStart);
      return next;
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("ai.diff.title", { defaultValue: "AI 优化结果对比" })}
        className="w-[920px] max-w-[calc(100vw-32px)] h-[680px] max-h-[calc(100vh-48px)] flex flex-col bg-cloud border border-paper-deep/50 rounded-xl shadow-xl animate-menu-enter font-body overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 h-11 border-b border-paper-deep/25 shrink-0">
          <h2 className="text-[13px] font-display font-medium text-ink-soft">
            {t("ai.diff.title", { defaultValue: "AI 优化结果对比" })}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-ink-ghost hover:text-ink-soft hover:bg-paper-warm transition-colors cursor-pointer"
            aria-label={t("common.close", { defaultValue: "关闭" })}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <path d="M2 2l8 8M10 2l-8 8" />
            </svg>
          </button>
        </div>

        <div className="flex items-center gap-3 px-4 py-2 border-b border-paper-deep/20 bg-paper-warm/30 text-[11px] shrink-0">
          <span className="font-mono tabular-nums text-bamboo">+{summary.added}</span>
          <span className="font-mono tabular-nums text-red-400">-{summary.removed}</span>
          <span className="text-ink-faint">
            {t("ai.diff.summary", {
              added: summary.added,
              removed: summary.removed,
              defaultValue: "新增 {{added}} 行 · 删除 {{removed}} 行",
            })}
          </span>
          <span className="ml-auto flex items-center gap-3 text-[10.5px] shrink-0">
            <span className="flex items-center gap-1 text-ink-ghost">
              <span className="font-mono text-red-400">-</span>
              {t("ai.diff.original", { defaultValue: "原文" })}
            </span>
            <span className="flex items-center gap-1 text-ink-ghost">
              <span className="font-mono text-bamboo">+</span>
              {t("ai.diff.optimized", { defaultValue: "优化后" })}
            </span>
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto py-3">
          {titleChanged && (
            <section className="mx-4 mb-3 rounded-lg border border-paper-deep/30 overflow-hidden">
              <div className="px-3 py-1.5 text-[10.5px] font-mono tracking-wider text-ink-ghost bg-paper-warm/40">
                {t("ai.diff.titleLabel", { defaultValue: "标题" })}
              </div>
              <div className="flex items-start gap-2 px-3 py-1.5 bg-danger-bg text-[12px] leading-relaxed">
                <span className="font-mono text-red-400 select-none" aria-hidden="true">
                  -
                </span>
                <span className="min-w-0 break-words text-ink-soft">
                  {pending.originalTitle ||
                    t("common.untitledNote", { defaultValue: "无标题笔记" })}
                </span>
              </div>
              <div className="flex items-start gap-2 px-3 py-1.5 bg-bamboo-mist/60 text-[12px] leading-relaxed">
                <span className="font-mono text-bamboo select-none" aria-hidden="true">
                  +
                </span>
                <span className="min-w-0 break-words text-ink font-medium">
                  {pending.resultTitle}
                </span>
              </div>
            </section>
          )}

          <section className="mx-4 rounded-lg border border-paper-deep/30 overflow-hidden">
            <div className="px-3 py-1.5 text-[10.5px] font-mono tracking-wider text-ink-ghost bg-paper-warm/40">
              {t("ai.diff.contentLabel", { defaultValue: "正文" })}
            </div>
            {contentChanged ? (
              <div>
                {viewItems.map((item) =>
                  item.kind === "fold" ? (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleRun(item.runStart)}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[10.5px] text-ink-ghost hover:text-bamboo hover:bg-bamboo-mist/30 border-y border-paper-deep/20 transition-colors cursor-pointer"
                    >
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                      {t("ai.diff.fold", {
                        count: item.hiddenCount,
                        defaultValue: "展开 {{count}} 行未改动内容",
                      })}
                    </button>
                  ) : (
                    <DiffRowView key={item.key} row={item.row} />
                  ),
                )}
              </div>
            ) : (
              <div className="px-3 py-6 text-center text-[12px] text-ink-ghost">
                {t("ai.diff.noContentChange", { defaultValue: "正文没有变化" })}
              </div>
            )}
          </section>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-paper-deep/25 shrink-0">
          <span className="text-[11px] text-ink-ghost leading-snug">
            {t("ai.diff.appliedHint", {
              defaultValue: "应用后原文会自动存入「历史」，可随时查看或恢复",
            })}
          </span>
          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 h-8 rounded-lg text-[11px] text-ink-faint hover:text-ink-soft hover:bg-paper-warm transition-colors cursor-pointer"
            >
              {t("ai.diff.cancel", { defaultValue: "取消" })}
            </button>
            <button
              type="button"
              onClick={onApply}
              className="px-4 h-8 rounded-lg text-[11px] text-cloud bg-bamboo hover:bg-bamboo-light transition-colors cursor-pointer"
            >
              {t("ai.diff.apply", { defaultValue: "应用更改" })}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
