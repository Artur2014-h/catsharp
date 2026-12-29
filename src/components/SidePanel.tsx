import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

export const SIDE_PANEL_DEFAULT_WIDTH = 260;
export const SIDE_PANEL_MIN_WIDTH = 200;
export const SIDE_PANEL_MAX_WIDTH = 480;
export const SIDE_PANEL_MIN_MAIN_WIDTH = 320;
export const SIDE_PANEL_RESIZER_WIDTH = 5;
export const SIDE_PANEL_KEYBOARD_STEP = 16;
export const SIDE_PANEL_KEYBOARD_STEP_LARGE = 48;

export type SidePanelWidthOptions = {
  defaultWidth?: number;
  /** Persisted preferred width restored from SQLite session state. */
  initialWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  minMainWidth?: number;
};

function viewportWidth(): number {
  return typeof window === "undefined" ? 1024 : window.innerWidth;
}

/**
 * Largest usable panel width for the current viewport: the panel can never
 * squeeze the main area below `minMainWidth` and is capped by `maxWidth`.
 * A small viewport falls back to `minWidth` (the app window itself has a
 * 720px minimum, so the main area still has usable space there).
 */
export function maxSidePanelWidth(
  viewport: number,
  minWidth = SIDE_PANEL_MIN_WIDTH,
  maxWidth = SIDE_PANEL_MAX_WIDTH,
  minMainWidth = SIDE_PANEL_MIN_MAIN_WIDTH,
): number {
  const available = Math.floor(viewport - minMainWidth - SIDE_PANEL_RESIZER_WIDTH);
  return Math.max(minWidth, Math.min(maxWidth, available));
}

export function clampSidePanelWidth(
  width: number,
  viewport: number,
  minWidth = SIDE_PANEL_MIN_WIDTH,
  maxWidth = SIDE_PANEL_MAX_WIDTH,
  minMainWidth = SIDE_PANEL_MIN_MAIN_WIDTH,
): number {
  const safeWidth = Number.isFinite(width) ? Math.round(width) : minWidth;
  const effectiveMax = maxSidePanelWidth(viewport, minWidth, maxWidth, minMainWidth);
  return Math.min(Math.max(safeWidth, minWidth), effectiveMax);
}

function clampPreferredSidePanelWidth(width: number, minWidth: number, maxWidth: number): number {
  const safeWidth = Number.isFinite(width) ? Math.round(width) : minWidth;
  return Math.min(Math.max(safeWidth, minWidth), maxWidth);
}

export type ResizablePanelState = {
  width: number;
  minWidth: number;
  maxWidth: number;
  setWidth: (width: number) => void;
};

/**
 * Session state for one resizable side panel. Width is clamped against the
 * current window size on every change and on window resize. Persisting the
 * width belongs to the existing SQLite UI-state store (Stage 5), not to
 * settings.json and not to a second frontend store.
 */
export function useResizablePanel(options: SidePanelWidthOptions = {}): ResizablePanelState {
  const defaultWidth = options.defaultWidth ?? SIDE_PANEL_DEFAULT_WIDTH;
  const initialWidth = options.initialWidth;
  const minWidth = options.minWidth ?? SIDE_PANEL_MIN_WIDTH;
  const maxWidth = options.maxWidth ?? SIDE_PANEL_MAX_WIDTH;
  const minMainWidth = options.minMainWidth ?? SIDE_PANEL_MIN_MAIN_WIDTH;

  const [preferredWidth, setPreferredWidth] = useState(() =>
    initialWidth !== undefined && Number.isFinite(initialWidth)
      ? clampPreferredSidePanelWidth(initialWidth, minWidth, maxWidth)
      : defaultWidth,
  );
  const [viewport, setViewport] = useState(viewportWidth);

  useEffect(() => {
    const onResize = () => setViewport(viewportWidth());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (initialWidth === undefined || !Number.isFinite(initialWidth)) return;
    setPreferredWidth((current) => {
      const next = clampPreferredSidePanelWidth(initialWidth, minWidth, maxWidth);
      return next === current ? current : next;
    });
  }, [initialWidth, maxWidth, minWidth]);

  const setWidth = useCallback(
    (next: number) => {
      setPreferredWidth(clampSidePanelWidth(next, viewportWidth(), minWidth, maxWidth, minMainWidth));
    },
    [maxWidth, minMainWidth, minWidth],
  );

  return {
    width: clampSidePanelWidth(preferredWidth, viewport, minWidth, maxWidth, minMainWidth),
    minWidth,
    maxWidth: maxSidePanelWidth(viewport, minWidth, maxWidth, minMainWidth),
    setWidth,
  };
}

export type ResizableSidePanelProps = SidePanelWidthOptions & {
  /** id of the `<aside>` so the separator can reference it with aria-controls. */
  panelId: string;
  /** Accessible name of the panel itself (section title). */
  panelLabel: string;
  /** Accessible name and tooltip of the separator. */
  label: string;
  /** Optional longer tooltip hint for the separator. */
  hint?: string;
  width: number;
  onWidthChange: (width: number) => void;
  onWidthCommit?: (width: number) => void;
  className?: string;
  /** Keeps the panel mounted for stateful tools while hiding it from layout/a11y. */
  hidden?: boolean;
  children: ReactNode;
};

/**
 * Reusable left side panel with a dedicated resize separator.
 *
 * The panel and separator are ordinary grid items (`.side-panel` /
 * `.side-panel__resizer`): the separator occupies its own column, so it never
 * overlays the editor. Any future sidebar section can reuse this component
 * and `useResizablePanel` while keeping the same fixed, non-dockable layout.
 */
export function ResizableSidePanel({
  panelId,
  panelLabel,
  label,
  hint,
  width,
  onWidthChange,
  onWidthCommit,
  className,
  hidden = false,
  defaultWidth = SIDE_PANEL_DEFAULT_WIDTH,
  minWidth = SIDE_PANEL_MIN_WIDTH,
  maxWidth = SIDE_PANEL_MAX_WIDTH,
  minMainWidth = SIDE_PANEL_MIN_MAIN_WIDTH,
  children,
}: ResizableSidePanelProps) {
  const effectiveMax = maxSidePanelWidth(viewportWidth(), minWidth, maxWidth, minMainWidth);
  const clampedWidth = clampSidePanelWidth(width, viewportWidth(), minWidth, maxWidth, minMainWidth);
  const [dragging, setDragging] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    },
    [],
  );

  const commit = useCallback(
    (next: number) => {
      const value = clampSidePanelWidth(next, viewportWidth(), minWidth, maxWidth, minMainWidth);
      onWidthChange(value);
      onWidthCommit?.(value);
    },
    [maxWidth, minMainWidth, minWidth, onWidthChange, onWidthCommit],
  );

  const resetWidth = useCallback(() => commit(defaultWidth), [commit, defaultWidth]);

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // Prevent text selection / native drag from starting on mousedown.
    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current?.();

    const startX = event.clientX;
    const startWidth = clampedWidth;
    let lastWidth = startWidth;

    const handleMove = (moveEvent: globalThis.MouseEvent) => {
      lastWidth = clampSidePanelWidth(
        startWidth + (moveEvent.clientX - startX),
        viewportWidth(),
        minWidth,
        maxWidth,
        minMainWidth,
      );
      onWidthChange(lastWidth);
    };

    const handleUp = () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
      document.body.classList.remove("side-panel-resizing");
      cleanupRef.current = null;
      setDragging(false);
      onWidthCommit?.(lastWidth);
    };

    const stopListening = () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
      document.body.classList.remove("side-panel-resizing");
    };

    cleanupRef.current = stopListening;
    document.body.classList.add("side-panel-resizing");
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    setDragging(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? SIDE_PANEL_KEYBOARD_STEP_LARGE : SIDE_PANEL_KEYBOARD_STEP;
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        commit(clampedWidth - step);
        break;
      case "ArrowRight":
        event.preventDefault();
        commit(clampedWidth + step);
        break;
      case "Home":
        event.preventDefault();
        commit(minWidth);
        break;
      case "End":
        event.preventDefault();
        commit(effectiveMax);
        break;
      case "Enter":
        event.preventDefault();
        resetWidth();
        break;
      default:
        break;
    }
  };

  return (
    <>
      <aside
        id={panelId}
        className={`side-panel${className ? ` ${className}` : ""}`}
        aria-label={panelLabel}
        hidden={hidden}
        style={{ width: `${clampedWidth}px` } as CSSProperties}
      >
        {children}
      </aside>
      <div
        className={`side-panel__resizer${dragging ? " side-panel__resizer--dragging" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-controls={panelId}
        aria-valuemin={minWidth}
        aria-valuemax={effectiveMax}
        aria-valuenow={clampedWidth}
        tabIndex={0}
        title={hint ?? label}
        hidden={hidden}
        onMouseDown={handleMouseDown}
        onKeyDown={handleKeyDown}
        onDoubleClick={resetWidth}
        onDragStart={(event) => event.preventDefault()}
      />
    </>
  );
}
