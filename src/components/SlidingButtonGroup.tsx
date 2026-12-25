import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface SlidingButtonGroupProps<T extends string> {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  buttonClassName?: string;
}

export function SlidingButtonGroup<T extends string>({
  options,
  value,
  onChange,
  className = "",
  buttonClassName = "h-7",
}: SlidingButtonGroupProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastMeasuredValueRef = useRef<T | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [animated, setAnimated] = useState(false);
  const [animateMove, setAnimateMove] = useState(false);

  const measure = useCallback(() => {
    const btn = buttonsRef.current.get(value);
    if (!btn) return;
    const valueChanged = lastMeasuredValueRef.current !== value;
    lastMeasuredValueRef.current = value;
    setAnimateMove(valueChanged);
    const next = {
      left: btn.offsetLeft,
      top: btn.offsetTop,
      width: btn.offsetWidth,
      height: btn.offsetHeight,
    };
    setPos((current) =>
      current.left === next.left &&
      current.top === next.top &&
      current.width === next.width &&
      current.height === next.height
        ? current
        : next,
    );
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options]);

  useEffect(() => {
    requestAnimationFrame(() => setAnimated(true));
  }, []);

  // 侧栏/设置面板展开、窗口缩放或字体加载都会改变按钮宽度，需重新测量高亮位置，
  // 否则滑块会停留在旧位置覆盖到其它选项。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let frame = 0;
    const scheduleMeasure = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    observer?.observe(root);
    buttonsRef.current.forEach((btn) => observer?.observe(btn));
    window.addEventListener("resize", scheduleMeasure);
    document.fonts?.addEventListener("loadingdone", scheduleMeasure);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      document.fonts?.removeEventListener("loadingdone", scheduleMeasure);
    };
  }, [measure, options]);

  const transition =
    animated && animateMove
      ? "left 0.25s cubic-bezier(0.22,1,0.36,1), top 0.25s cubic-bezier(0.22,1,0.36,1), width 0.25s cubic-bezier(0.22,1,0.36,1), height 0.25s cubic-bezier(0.22,1,0.36,1)"
      : "none";

  return (
    <div
      ref={rootRef}
      className={`relative flex flex-nowrap items-center gap-1 bg-paper-warm/60 rounded-lg p-[2px] border border-paper-deep/30 ${className}`}
    >
      <div
        className="absolute rounded-md bg-cloud shadow-[0_1px_2px_rgba(0,0,0,0.04)] pointer-events-none sliding-highlight"
        style={{ left: pos.left, top: pos.top, width: pos.width, height: pos.height, transition }}
      />
      {options.map((option) => (
        <button
          key={option.value}
          ref={(el) => {
            if (el) buttonsRef.current.set(option.value, el);
            else buttonsRef.current.delete(option.value);
          }}
          type="button"
          onClick={() => onChange(option.value)}
          className={`relative z-[1] flex-1 shrink-0 whitespace-nowrap rounded-md text-[11px] transition-colors duration-200 cursor-pointer ${buttonClassName} ${
            value === option.value
              ? "text-bamboo font-medium"
              : "text-ink-ghost hover:text-ink-faint"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
