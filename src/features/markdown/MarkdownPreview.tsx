import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import type { ImgHTMLAttributes, InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import remarkBreaks from "remark-breaks";
import { openUrl } from "@tauri-apps/plugin-opener";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { Components, ExtraProps } from "react-markdown";
import "katex/dist/katex.min.css";
import rehypeParagraphSpacing from "./rehypeParagraphSpacing";
import rehypeHighlight from "./rehypeHighlight";
import rehypeTaskLists from "./rehypeTaskLists";
import { resolveExternalLocalImagePath, resolveMarkdownImageSrc } from "./imageSrc";
import { readLocalImage } from "../images/api";
import { classifyMarkdownLink, type FileLinkTarget } from "./linkTarget";
import { htmlPlugins, remarkPlugins, remarkPluginsWithHtml } from "./markdownPlugins";
import {
  getPreviewStructure,
  rehypeSourceLocations,
  sourceLocationAttributes,
  type PreviewStructure,
} from "./outline";

// 同一路径的本地图片在一次会话内只读取一次
const localImageDataUrlCache = new Map<string, string>();

function LocalImage({
  path,
  alt,
  ...props
}: { path: string; alt: string } & ImgHTMLAttributes<HTMLImageElement>) {
  const [dataUrl, setDataUrl] = useState<string | null>(
    () => localImageDataUrlCache.get(path) ?? null,
  );

  useEffect(() => {
    const cached = localImageDataUrlCache.get(path);
    if (cached) {
      setDataUrl(cached);
      return;
    }
    let cancelled = false;
    setDataUrl(null);
    readLocalImage(path)
      .then((url) => {
        localImageDataUrlCache.set(path, url);
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!dataUrl) return null;
  return <img src={dataUrl} alt={alt} loading="lazy" {...props} />;
}

// 与即时模式工具栏统一的图标（同 liveEditor/widgets.ts）。
const COPY_SVG = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);
const CHECK_SVG = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const CHEVRON_UP_SVG = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M18 15l-6-6-6 6" />
  </svg>
);
const CHEVRON_DOWN_SVG = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

// 预览代码块：右上角工具栏（语言 · 复制 · 折叠）复用即时同款 cm-md-code-* 类，实现跨视图统一。
// 自动换行由 codeWrap 控制（默认开）：开→pre-wrap 换行；关→横向滚动。
function CodeBlock({
  children,
  language,
  codeWrap,
  showLineNumbers,
  node,
}: {
  children: React.ReactNode;
  language?: string;
  codeWrap: boolean;
  showLineNumbers: boolean;
} & ExtraProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const codeText = useMemo(() => extractText(children), [children]);
  const lines = useMemo(() => codeText.split("\n"), [codeText]);

  const handleCopy = useCallback(() => {
    void navigator.clipboard.writeText(codeText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [codeText]);

  return (
    <div {...sourceLocationAttributes(node)} className="markdown-code-block my-3 relative group">
      <pre
        className={`markdown-code-scroll m-0 px-4 pt-8 pb-3 rounded bg-paper-warm/80 ${
          codeWrap ? "whitespace-pre-wrap break-words" : "overflow-x-auto"
        }`}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="block w-full text-left text-[11px] text-ink-ghost/70 select-none cursor-pointer"
          >
            {t("markdown.codeCollapsed", { defaultValue: "… 已折叠，点击展开" })}
          </button>
        ) : showLineNumbers ? (
          <code className="block text-[0.85em] font-mono text-ink-soft leading-[1.8]">
            {lines.map((line, index) => (
              <span className="md-code-line" key={index}>
                <span className="md-code-line-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="md-code-line-text">{line}</span>
              </span>
            ))}
          </code>
        ) : (
          children
        )}
      </pre>
      <span className="cm-md-code-toolbar">
        {language && <span className="cm-md-code-lang">{language}</span>}
        <button
          type="button"
          onClick={handleCopy}
          className={`cm-md-code-btn ${copied ? "is-copied" : ""}`}
          title={
            copied
              ? t("markdown.copied", { defaultValue: "已复制" })
              : t("markdown.copy", { defaultValue: "复制" })
          }
          aria-label={t("markdown.copy", { defaultValue: "复制" })}
        >
          {copied ? CHECK_SVG : COPY_SVG}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className="cm-md-code-btn"
          title={
            collapsed
              ? t("markdown.expand", { defaultValue: "展开" })
              : t("markdown.collapse", { defaultValue: "折叠" })
          }
          aria-label={
            collapsed
              ? t("markdown.expand", { defaultValue: "展开" })
              : t("markdown.collapse", { defaultValue: "折叠" })
          }
        >
          {collapsed ? CHEVRON_DOWN_SVG : CHEVRON_UP_SVG}
        </button>
      </span>
    </div>
  );
}

function extractText(node: React.ReactNode): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (node == null || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && "props" in node) {
    return extractText((node as React.ReactElement<{ children?: React.ReactNode }>).props.children);
  }
  return "";
}

interface MarkdownPreviewProps {
  content: string;
  fontSize?: number;
  lineHeight?: number;
  paragraphSpacing?: number;
  preserveBlankLines?: boolean;
  softLineBreaks?: boolean;
  renderHtml?: boolean;
  /** When false, code blocks scroll horizontally instead of wrapping (default: wrap). */
  codeWrap?: boolean;
  /** Show line numbers in fenced code blocks (default: off). */
  codeBlockLineNumbers?: boolean;
  imageBaseDir?: string;
  externalFileDir?: string;
  onContentChange?: (content: string) => void;
  // 点击指向本地文件的链接（相对/绝对路径、file:// URL）时回调，由宿主决定如何打开
  onOpenFileLink?: (target: FileLinkTarget) => void;
  onStructureChange?: (structure: PreviewStructure) => void;
}

const TaskListContext = createContext<((offset: number, checked: boolean) => void) | undefined>(
  undefined,
);

// react-markdown 默认的 urlTransform 会清空 http(s)/mailto 等以外的所有协议，
// 连本应用需要加载的 img src（粘贴的 data: 图片、file:、Tauri 的 asset:）也会被清空。
// 链接沿用默认策略；img src 只拦截可执行脚本的协议（<img> 本身不执行脚本）。
const urlTransform = (url: string, key: string): string => {
  if (key === "src") {
    return /^\s*(javascript|vbscript):/i.test(url) ? "" : url;
  }
  // react-markdown 默认会把白名单之外协议的 URL 清空，file:// 需要保留给链接跳转；
  // 其余协议仍走默认转换（javascript: 等危险协议继续被清空）
  if (key === "href" && /^file:\/\//i.test(url)) return url;
  return defaultUrlTransform(url);
};
type RehypePlugins = NonNullable<Parameters<typeof Markdown>[0]["rehypePlugins"]>;
type RemarkPlugins = NonNullable<Parameters<typeof Markdown>[0]["remarkPlugins"]>;
const rehypePluginsDefault: RehypePlugins = [
  rehypeHighlight,
  rehypeKatex,
  rehypeSlug,
  rehypeTaskLists,
];
const rehypePluginsWithHtml: RehypePlugins = [...htmlPlugins, ...rehypePluginsDefault];
const rehypePluginsWithLocations: RehypePlugins = [rehypeSourceLocations, ...rehypePluginsDefault];
const rehypeHtmlWithLocations: RehypePlugins = [...htmlPlugins, ...rehypePluginsWithLocations];

function AlertIcon({ type }: { type: string }) {
  switch (type) {
    case "note":
      return (
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
        </svg>
      );
    case "tip":
      return (
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.49a.75.75 0 0 1-1.484.211c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259-.095.115-.184.22-.268.319-.207.245-.383.453-.541.681-.208.3-.33.565-.37.847a.751.751 0 0 1-1.485-.212c.084-.593.337-1.078.621-1.489.203-.292.45-.584.673-.848.075-.088.149-.176.214-.253.56-.679.984-1.32.984-2.304 0-2.06-1.637-3.75-4-3.75ZM5.75 12h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM6 15.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z" />
        </svg>
      );
    case "important":
      return (
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" />
        </svg>
      );
    case "warning":
      return (
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.396A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.557ZM8.22 2.097a.25.25 0 0 0-.44 0L1.698 13.493a.25.25 0 0 0 .22.382h12.164a.25.25 0 0 0 .22-.382Z" />
          <path d="M8.75 5.75a.75.75 0 0 0-1.5 0v2.5a.75.75 0 0 0 1.5 0v-2.5ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" />
        </svg>
      );
    case "caution":
      return (
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
        </svg>
      );
    default:
      return null;
  }
}

function paragraphStyle(node: ExtraProps["node"]) {
  const gap = node?.data?.previewGap;
  if (typeof gap !== "number" && !node?.data?.trimPreviewBottom) return;
  return {
    marginTop: typeof gap === "number" ? `${gap}lh` : undefined,
    marginBottom: node?.data?.trimPreviewBottom ? 0 : undefined,
  };
}

function Blockquote({ children, node }: { children?: React.ReactNode } & ExtraProps) {
  const { t } = useTranslation();
  const alertType =
    ((node?.properties?.dataAlertType || node?.properties?.["data-alert-type"]) as string) ?? "";
  if (alertType) {
    const alertTitleMap: Record<string, string> = {
      note: t("markdown.alert.note", { defaultValue: "备注" }),
      tip: t("markdown.alert.tip", { defaultValue: "提示" }),
      important: t("markdown.alert.important", { defaultValue: "重要" }),
      warning: t("markdown.alert.warning", { defaultValue: "警告" }),
      caution: t("markdown.alert.caution", { defaultValue: "注意" }),
    };

    return (
      <div
        {...sourceLocationAttributes(node)}
        className={`markdown-alert markdown-alert-${alertType}`}
        role="note"
      >
        <p className="markdown-alert-title">
          <AlertIcon type={alertType} />
          {alertTitleMap[alertType] ?? alertType.toUpperCase()}
        </p>
        {children}
      </div>
    );
  }
  return (
    <blockquote
      style={paragraphStyle(node)}
      {...sourceLocationAttributes(node)}
      className="border-l-2 border-bamboo/40 pl-4 my-3 text-ink-soft/80 italic leading-[var(--preview-line-height)]"
    >
      {children}
    </blockquote>
  );
}

const staticComponents: Components = {
  h1: ({ children, id, node }) => (
    <h1
      id={id}
      {...sourceLocationAttributes(node)}
      className="text-[1.57em] font-display font-bold text-ink mt-6 mb-4 tracking-wide"
    >
      {children}
    </h1>
  ),
  h2: ({ children, id, node }) => (
    <h2
      id={id}
      {...sourceLocationAttributes(node)}
      className="text-[1.21em] font-display font-bold text-ink mt-7 mb-3 tracking-wide"
    >
      {children}
    </h2>
  ),
  h3: ({ children, id, node }) => (
    <h3
      id={id}
      {...sourceLocationAttributes(node)}
      className="text-[1.07em] font-display font-bold text-ink mt-5 mb-2 tracking-wide"
    >
      {children}
    </h3>
  ),
  h4: ({ children, id, node }) => (
    <h4
      id={id}
      {...sourceLocationAttributes(node)}
      className="text-[1em] font-display font-semibold text-ink mt-4 mb-2 tracking-wide"
    >
      {children}
    </h4>
  ),
  p: ({ children, node }) => (
    <p
      style={paragraphStyle(node)}
      {...sourceLocationAttributes(node)}
      className="text-ink-soft leading-[var(--preview-line-height)]"
    >
      {children}
    </p>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic text-bamboo-light">{children}</em>,
  blockquote: Blockquote,
  ul: ({ className, children }) => {
    const isTaskList = Boolean(className?.includes("contains-task-list"));
    return (
      <ul
        className={
          isTaskList
            ? "contains-task-list text-ink-soft leading-[var(--preview-line-height)] list-none pl-0"
            : "ml-4 text-ink-soft leading-[var(--preview-line-height)] list-disc list-outside marker:text-bamboo/40"
        }
      >
        {children}
      </ul>
    );
  },
  ol: ({ children }) => (
    <ol className="ml-4 text-ink-soft leading-[var(--preview-line-height)] list-decimal list-outside marker:text-bamboo/50 marker:font-mono marker:text-[0.85em]">
      {children}
    </ol>
  ),
  li: ListItem,
  hr: ({ node }) => (
    <hr
      {...sourceLocationAttributes(node)}
      className="my-6 border-none h-px bg-gradient-to-r from-transparent via-paper-deep to-transparent"
    />
  ),
  code: ({ className, children }) => {
    // white-space 由外层 <pre> 决定（换行/横滚由 codeWrap 控制），此处不写死。
    const isBlock = className?.startsWith("language-") || String(children).includes("\n");
    if (isBlock) {
      return (
        <code className="text-[0.85em] font-mono text-ink-soft leading-[1.8]">{children}</code>
      );
    }
    return (
      <code className="px-1.5 py-0.5 text-[0.85em] font-mono bg-paper-warm rounded text-bamboo">
        {children}
      </code>
    );
  },
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full text-[0.93em] border-collapse border border-paper-deep/50">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="text-left px-3 py-1.5 border border-paper-deep/40 font-semibold text-ink text-[0.85em] bg-paper-warm/50">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-1.5 border border-paper-deep/35 text-ink-soft">{children}</td>
  ),
  input: TaskCheckbox,
};

function TaskCopyButton({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      void navigator.clipboard?.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      });
    },
    [text],
  );

  const label = copied
    ? t("markdown.copied", { defaultValue: "已复制" })
    : t("markdown.copyTask", { defaultValue: "复制任务内容" });

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={handleCopy}
      className={`task-copy-btn absolute right-0 top-[0.28em] w-5 h-5 flex items-center justify-center rounded transition-all cursor-pointer ${
        copied
          ? "text-bamboo opacity-100"
          : "text-ink-ghost/80 hover:text-bamboo hover:bg-paper-warm/70"
      }`}
    >
      {copied ? (
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

function ListItem({
  className,
  children,
  node,
}: React.LiHTMLAttributes<HTMLLIElement> & ExtraProps) {
  const isTaskItem = Boolean(className?.includes("task-list-item"));
  if (!isTaskItem) {
    return (
      <li
        {...sourceLocationAttributes(node)}
        className="text-ink-soft leading-[var(--preview-line-height)]"
      >
        {children}
      </li>
    );
  }

  const checkedProp = node?.properties?.dataTaskChecked ?? node?.properties?.["data-task-checked"];
  const taskTextProp = node?.properties?.dataTaskText ?? node?.properties?.["data-task-text"];
  const taskText = typeof taskTextProp === "string" ? taskTextProp : "";

  return (
    <li
      {...sourceLocationAttributes(node)}
      className={`task-list-item relative text-ink-soft leading-[var(--preview-line-height)] ${taskText ? "pr-6" : ""}`}
      data-task-checked={checkedProp === "true" ? "true" : "false"}
    >
      {children}
      {taskText && <TaskCopyButton text={taskText} />}
    </li>
  );
}

function TaskCheckbox({
  node,
  checked,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & ExtraProps) {
  const onToggle = useContext(TaskListContext);
  const offset = node?.properties.dataTaskOffset;
  const interactive = typeof offset === "number" && Boolean(onToggle);
  return (
    <input
      {...props}
      checked={checked ?? false}
      disabled={!interactive}
      aria-label={props["aria-label"] ?? node?.properties.dataTaskLabel?.toString()}
      onMouseDown={(event) => event.stopPropagation()}
      onChange={(event) => {
        if (typeof offset === "number") onToggle?.(offset, event.target.checked);
      }}
      className="task-list-checkbox mr-2 accent-bamboo align-middle"
    />
  );
}

// 超大 Markdown（大量表格等）一次性解析 + 布局会阻塞主线程数秒，
// 超过阈值时先暂停自动预览，由用户确认后再渲染完整内容。
const LARGE_PREVIEW_THRESHOLD = 250_000;

export function MarkdownPreview({
  content,
  fontSize = 14,
  lineHeight = 1.9,
  paragraphSpacing = 0,
  preserveBlankLines = false,
  softLineBreaks = false,
  renderHtml = false,
  codeWrap = true,
  codeBlockLineNumbers = false,
  imageBaseDir,
  externalFileDir,
  onContentChange,
  onOpenFileLink,
  onStructureChange,
}: MarkdownPreviewProps) {
  const { t } = useTranslation();
  const previewRef = useRef<HTMLDivElement>(null);
  const [renderLargeContent, setRenderLargeContent] = useState(false);
  const isLargeContent = content.length > LARGE_PREVIEW_THRESHOLD;
  const deferLargeRender = isLargeContent && !renderLargeContent;
  useEffect(() => {
    if (!isLargeContent) setRenderLargeContent(false);
  }, [isLargeContent]);
  useEffect(() => {
    if (onStructureChange && previewRef.current) {
      onStructureChange(getPreviewStructure(previewRef.current, content));
    }
  }, [content, renderHtml, onStructureChange, deferLargeRender]);
  const rehypePluginsForContent = useMemo<RehypePlugins>(() => {
    const base = onStructureChange
      ? renderHtml
        ? rehypeHtmlWithLocations
        : rehypePluginsWithLocations
      : renderHtml
        ? rehypePluginsWithHtml
        : rehypePluginsDefault;
    if (!paragraphSpacing && !preserveBlankLines) return base;
    return [...base, [rehypeParagraphSpacing, paragraphSpacing, preserveBlankLines]];
  }, [onStructureChange, renderHtml, paragraphSpacing, preserveBlankLines]);
  const remarkPluginsForContent = useMemo<RemarkPlugins>(() => {
    const base = renderHtml ? remarkPluginsWithHtml : remarkPlugins;
    return softLineBreaks ? [...base, remarkBreaks] : base;
  }, [renderHtml, softLineBreaks]);
  const components = useMemo<Components>(
    () => ({
      ...staticComponents,
      a: ({ href, children }) => (
        <a
          href={href}
          onClick={(e) => {
            e.preventDefault();
            if (typeof href !== "string") return;
            const target = classifyMarkdownLink(href);
            if (!target) return;
            if (target.kind === "url") {
              openUrl(href);
            } else if (target.kind === "anchor") {
              document.getElementById(target.id)?.scrollIntoView({ behavior: "smooth" });
            } else if (target.kind === "file") {
              onOpenFileLink?.(target);
            }
          }}
          className="text-bamboo hover:text-bamboo-light underline underline-offset-2 cursor-pointer"
        >
          {children}
        </a>
      ),
      img: ({ src, alt, width, height, ...props }) => {
        // 带显式 width/height 的图片（多为文档里手写的 <img> 小图标）保持原尺寸内联显示；
        // 没有指定尺寸的（普通 ![]() 贴图）沿用整块居中的默认样式
        const hasExplicitSize = width != null || height != null;
        const sizeClassName = hasExplicitSize
          ? "inline-block align-middle"
          : "w-[50%] rounded my-2 mx-auto block";

        const localPath = resolveExternalLocalImagePath(src, externalFileDir);
        if (localPath) {
          return (
            <LocalImage
              path={localPath}
              alt={alt ?? ""}
              width={width}
              height={height}
              className={sizeClassName}
              {...props}
            />
          );
        }
        const resolvedSrc = resolveMarkdownImageSrc(src, imageBaseDir, convertFileSrc);
        return (
          <img
            src={resolvedSrc}
            alt={alt ?? ""}
            width={width}
            height={height}
            loading="lazy"
            className={sizeClassName}
            {...props}
          />
        );
      },
      pre: ({ children, node }) => {
        // Extract language from the <code> element's className
        let language = "";
        if (
          children != null &&
          typeof children === "object" &&
          "props" in (children as React.ReactElement)
        ) {
          const codeProps = (children as React.ReactElement<{ className?: string }>).props;
          const match = codeProps.className?.match(/language-(\S+)/);
          if (match) language = match[1];
        }

        return (
          <CodeBlock
            language={language}
            codeWrap={codeWrap}
            showLineNumbers={codeBlockLineNumbers}
            node={node}
          >
            {children}
          </CodeBlock>
        );
      },
    }),
    [imageBaseDir, externalFileDir, codeWrap, codeBlockLineNumbers, onOpenFileLink],
  );
  return (
    <TaskListContext.Provider
      value={
        onContentChange
          ? (offset, checked) => {
              if (!/^[ xX]$/.test(content[offset] ?? "")) return;
              onContentChange(
                content.slice(0, offset) + (checked ? "x" : " ") + content.slice(offset + 1),
              );
            }
          : undefined
      }
    >
      <div
        ref={previewRef}
        className="font-body editor-font markdown-selectable"
        style={
          { fontSize: `${fontSize}px`, "--preview-line-height": lineHeight } as React.CSSProperties
        }
      >
        {content.trim() ? (
          deferLargeRender ? (
            <div className="my-4 space-y-2 rounded-lg border border-paper-deep/40 bg-paper-warm/40 px-4 py-3 text-[12px] leading-relaxed text-ink-faint">
              <p>
                {t("markdown.largeContentHint", {
                  size: Math.round(content.length / 1024),
                  defaultValue: "内容较大（约 {{size}} KB），为避免界面卡顿已暂停自动预览。",
                })}
              </p>
              <button
                type="button"
                onClick={() => setRenderLargeContent(true)}
                className="h-8 px-3 rounded-lg border border-paper-deep/45 text-[11px] text-ink-faint hover:text-bamboo hover:bg-bamboo-mist/50 transition-colors cursor-pointer"
              >
                {t("markdown.renderLargeContent", { defaultValue: "仍要渲染完整预览" })}
              </button>
            </div>
          ) : (
            <Markdown
              remarkPlugins={remarkPluginsForContent}
              urlTransform={urlTransform}
              rehypePlugins={rehypePluginsForContent}
              components={components}
            >
              {content}
            </Markdown>
          )
        ) : (
          <p className="text-ink-ghost leading-[var(--preview-line-height)]">
            {t("markdown.emptyHint", { defaultValue: "预览区会显示当前笔记内容" })}
          </p>
        )}
      </div>
    </TaskListContext.Provider>
  );
}
