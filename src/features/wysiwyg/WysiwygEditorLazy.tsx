import { Suspense, lazy } from "react";
import type { ComponentProps } from "react";

// Milkdown / ProseMirror / CodeMirror / KaTeX 体积较大，仅在真正进入所见即所得模式时加载
const WysiwygEditorInner = lazy(() =>
  import("./WysiwygEditor").then((module) => ({ default: module.WysiwygEditor })),
);

export type { WysiwygEditorHandle } from "./WysiwygEditor";

export function WysiwygEditorLazy(props: ComponentProps<typeof WysiwygEditorInner>) {
  return (
    <Suspense fallback={<div className="flex-1 min-h-0" />}>
      <WysiwygEditorInner {...props} />
    </Suspense>
  );
}
