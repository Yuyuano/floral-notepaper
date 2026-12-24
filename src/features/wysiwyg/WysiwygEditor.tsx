import { useEffect, useMemo, useRef } from "react";
import type { CSSProperties, MutableRefObject } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Crepe } from "@milkdown/crepe";
import { setCodeMirrorTheme } from "@milkdown/crepe/feature/code-mirror";
import "@milkdown/crepe/theme/common/style.css";
import "./WysiwygEditor.css";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, lineNumbers } from "@codemirror/view";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkCjkFriendlyGfmStrikethrough from "remark-cjk-friendly-gfm-strikethrough";
import { editorViewCtx, remarkPluginsCtx } from "@milkdown/kit/core";
import { listenerConfigCtx } from "@milkdown/kit/plugin/listener";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { callCommand } from "@milkdown/kit/utils";
import { resolveMarkdownImageSrc } from "../markdown/imageSrc";
import { useCtrlWheelZoom } from "../editor/editorZoom";
import { buildCrepeLocale } from "./crepeLocale";

export interface WysiwygEditorHandle {
  focus: () => void;
  undo: () => void;
  redo: () => void;
  getMarkdown: () => string;
}

export interface WysiwygEditorProps {
  content: string;
  imageBaseDir?: string;
  fontSize?: number;
  allowImageUpload: boolean;
  zoomEnabled: boolean;
  codeWrap?: boolean;
  codeBlockLineNumbers?: boolean;
  handleRef?: MutableRefObject<WysiwygEditorHandle | null>;
  onContentChange: (content: string) => void;
  onZoom: (direction: 1 | -1) => void;
  onUploadImage: (file: File) => Promise<string>;
  onError?: (message: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

interface LatestWysiwygProps {
  content: string;
  imageBaseDir?: string;
  allowImageUpload: boolean;
  ariaLabel: string;
  uploadUnsupportedMessage: string;
  codeWrap: boolean;
  codeBlockLineNumbers: boolean;
  onContentChange: (content: string) => void;
  onUploadImage: (file: File) => Promise<string>;
  onError?: (message: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

export function WysiwygEditor({
  content,
  imageBaseDir,
  fontSize = 14,
  allowImageUpload,
  zoomEnabled,
  codeWrap = true,
  codeBlockLineNumbers = false,
  handleRef,
  onContentChange,
  onZoom,
  onUploadImage,
  onError,
  onFocus,
  onBlur,
}: WysiwygEditorProps) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const crepeRef = useRef<Crepe | null>(null);
  const lastMarkdownRef = useRef(content);
  const crepeLocale = useMemo(() => buildCrepeLocale(t), [t]);
  const crepeLocaleRef = useRef(crepeLocale);
  crepeLocaleRef.current = crepeLocale;

  const ariaLabel = t("main.editor.wysiwygLabel", { defaultValue: "所见即所得编辑器" });
  const placeholder = t("main.editor.contentPlaceholder", { defaultValue: "开始写作……" });
  const placeholderRef = useRef(placeholder);
  placeholderRef.current = placeholder;
  const uploadUnsupportedMessage = t("errors.imageUploadUnsupported", {
    defaultValue: "当前文件不支持插入图片",
  });

  const latestRef = useRef<LatestWysiwygProps>({
    content,
    imageBaseDir,
    allowImageUpload,
    ariaLabel,
    uploadUnsupportedMessage,
    codeWrap,
    codeBlockLineNumbers,
    onContentChange,
    onUploadImage,
    onError,
    onFocus,
    onBlur,
  });
  latestRef.current = {
    content,
    imageBaseDir,
    allowImageUpload,
    ariaLabel,
    uploadUnsupportedMessage,
    codeWrap,
    codeBlockLineNumbers,
    onContentChange,
    onUploadImage,
    onError,
    onFocus,
    onBlur,
  };
  const applyExtensionsRef = useRef<() => void>(() => undefined);

  useCtrlWheelZoom(rootRef, true, zoomEnabled, onZoom);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    let disposed = false;
    let themeObserver: MutationObserver | null = null;
    const crepe = new Crepe({
      root,
      defaultValue: latestRef.current.content,
      preserveSource: true,
      tabIndent: true,
      ariaLabel: latestRef.current.ariaLabel,
      locale: crepeLocaleRef.current,
      featureConfigs: {
        [Crepe.Feature.ImageBlock]: {
          onUpload: async (file) => {
            if (!latestRef.current.allowImageUpload) {
              const message = latestRef.current.uploadUnsupportedMessage;
              latestRef.current.onError?.(message);
              throw new Error(message);
            }
            return latestRef.current.onUploadImage(file);
          },
          proxyDomURL: (url) =>
            resolveMarkdownImageSrc(url, latestRef.current.imageBaseDir, convertFileSrc),
        },
        [Crepe.Feature.Placeholder]: { text: placeholderRef.current },
        [Crepe.Feature.Latex]: { katexOptions: { throwOnError: false, strict: false } },
      },
    });

    // 默认 200ms 防抖会让切换笔记/保存时读到滞后的 Markdown；所见即所得模式要求
    // 每次事务同步回写内容状态。
    crepe.editor.config((ctx) => {
      ctx.update(listenerConfigCtx, (value) => ({ ...value, debounce: 0 }));
      // 与预览保持一致：CJK 标点紧邻汉字时的强调/删除线解析，以及单波浪线不误判为删除线
      ctx.update(remarkPluginsCtx, (plugins) => {
        const extra = [
          { plugin: remarkCjkFriendly, options: {} },
          {
            plugin: remarkCjkFriendlyGfmStrikethrough,
            options: { singleTilde: false },
          },
        ] as unknown as typeof plugins;
        return [...plugins, ...extra];
      });
    });

    crepe.on((listener) => {
      listener.markdownUpdated((_ctx, markdown) => {
        if (disposed) return;
        if (markdown === lastMarkdownRef.current) return;
        lastMarkdownRef.current = markdown;
        latestRef.current.onContentChange(markdown);
      });
      listener.focus(() => {
        if (!disposed) latestRef.current.onFocus?.();
      });
      listener.blur(() => {
        if (disposed) return;
        const latestMarkdown = crepe.getMarkdown();
        if (latestMarkdown !== lastMarkdownRef.current) {
          lastMarkdownRef.current = latestMarkdown;
          latestRef.current.onContentChange(latestMarkdown);
        }
        latestRef.current.onBlur?.();
      });
    });

    crepeRef.current = crepe;

    const handle: WysiwygEditorHandle = {
      focus: () => {
        if (disposed) return;
        crepe.editor.action((ctx) => {
          ctx.get(editorViewCtx).focus();
        });
      },
      undo: () => {
        if (disposed) return;
        crepe.editor.action(callCommand(undoCommand.key));
      },
      redo: () => {
        if (disposed) return;
        crepe.editor.action(callCommand(redoCommand.key));
      },
      getMarkdown: () => crepe.getMarkdown(),
    };

    const applyTheme = () => {
      if (disposed) return;
      const extensions = [
        isDarkTheme() ? oneDark : [],
        latestRef.current.codeBlockLineNumbers ? lineNumbers() : [],
        latestRef.current.codeWrap ? EditorView.lineWrapping : [],
      ];
      crepe.editor.action(setCodeMirrorTheme(extensions));
    };
    applyExtensionsRef.current = applyTheme;

    void crepe
      .create()
      .then(() => {
        if (disposed) {
          void crepe.destroy();
          return;
        }
        if (handleRef) handleRef.current = handle;
        applyTheme();
        const latestContent = latestRef.current.content;
        if (latestContent !== lastMarkdownRef.current) {
          lastMarkdownRef.current = latestContent;
          crepe.setMarkdown(latestContent);
        }
        themeObserver = new MutationObserver(applyTheme);
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });
      })
      .catch((error) => {
        console.error("failed to create WYSIWYG editor", error);
      });

    return () => {
      disposed = true;
      themeObserver?.disconnect();
      if (handleRef && handleRef.current === handle) {
        handleRef.current = null;
      }
      applyExtensionsRef.current = () => undefined;
      crepeRef.current = null;
      void crepe.destroy();
    };
  }, [handleRef]);

  useEffect(() => {
    applyExtensionsRef.current();
  }, [codeBlockLineNumbers, codeWrap]);

  useEffect(() => {
    const crepe = crepeRef.current;
    if (!crepe || content === lastMarkdownRef.current) return;
    lastMarkdownRef.current = content;
    crepe.setMarkdown(content);
  }, [content]);

  useEffect(() => {
    crepeRef.current?.setLocale(crepeLocale);
  }, [crepeLocale]);

  return (
    <div
      ref={rootRef}
      data-smooth-scroll="true"
      className="wysiwyg-editor editor-font flex-1 min-h-0 min-w-0 overflow-y-auto px-5 pb-6 pt-2"
      style={
        {
          fontSize: `${fontSize}px`,
          "--crepe-base-font-size": `${fontSize}px`,
        } as CSSProperties
      }
    />
  );
}
