import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { computeAnchoredPosition } from "./AnchoredPopup";

/**
 * Single delay for every custom tooltip in the application (hover and keyboard
 * focus). Kept short so hints feel responsive without flashing on a brief pass
 * of the cursor; change this value to tune all standard buttons at once.
 */
export const TOOLTIP_DELAY_MS = 250;

type ActiveTooltip = {
  target: HTMLElement;
  text: string;
};

type TooltipContextValue = {
  activeTarget: HTMLElement | null;
  tooltipId: string;
  show: (target: HTMLElement, text: string) => void;
  hide: (target?: HTMLElement) => void;
};

const TooltipContext = createContext<TooltipContextValue | null>(null);

const HIDDEN_STYLE: CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  visibility: "hidden",
};

function TooltipLayer({ active, tooltipId }: { active: ActiveTooltip | null; tooltipId: string }) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>(HIDDEN_STYLE);

  useLayoutEffect(() => {
    if (!active) {
      setStyle(HIDDEN_STYLE);
      return;
    }
    const update = () => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;
      const anchor = active.target.getBoundingClientRect();
      const rect = tooltip.getBoundingClientRect();
      const width = rect.width || tooltip.offsetWidth;
      const height = rect.height || tooltip.offsetHeight;
      const centerX = anchor.left + anchor.width / 2;
      const centeredAnchor = {
        left: centerX - width / 2,
        right: centerX + width / 2,
        top: anchor.top,
        bottom: anchor.bottom,
        width: anchor.width,
        height: anchor.height,
      };
      const position = computeAnchoredPosition({
        anchor: centeredAnchor,
        popoverWidth: width,
        popoverHeight: height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        gap: 6,
        viewportPadding: 4,
      });
      setStyle({
        position: "fixed",
        left: position.left,
        top: position.top,
        visibility: "visible",
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [active]);

  if (!active) return null;
  return createPortal(
    <div ref={tooltipRef} id={tooltipId} role="tooltip" className="tooltip" style={style}>
      {active.text}
    </div>,
    document.body,
  );
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  const baseId = useId();
  const tooltipId = `${baseId}-tooltip`;
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const activeRef = useRef<ActiveTooltip | null>(null);
  activeRef.current = active;
  const timerRef = useRef<number | null>(null);
  const pendingTargetRef = useRef<HTMLElement | null>(null);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingTargetRef.current = null;
  }, []);

  const hide = useCallback(
    (target?: HTMLElement) => {
      if (target) {
        if (pendingTargetRef.current === target) {
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          pendingTargetRef.current = null;
        }
        setActive((current) => (current && current.target === target ? null : current));
        return;
      }
      cancelPending();
      setActive(null);
    },
    [cancelPending],
  );

  const show = useCallback((target: HTMLElement, text: string) => {
    // One shared timer for all tooltips: fast movement between buttons cancels
    // the pending tooltip and hides any previous one immediately.
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingTargetRef.current = null;
    const current = activeRef.current;
    if (current && current.target === target && current.text === text) return;
    if (current && current.target !== target) {
      setActive(null);
    }
    pendingTargetRef.current = target;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      pendingTargetRef.current = null;
      setActive({ target, text });
    }, TOOLTIP_DELAY_MS);
  }, []);

  useEffect(
    () => () => {
      cancelPending();
    },
    [cancelPending],
  );

  useEffect(() => {
    const hideAll = () => hide();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("blur", hideAll);
    window.addEventListener("resize", hideAll);
    window.addEventListener("scroll", hideAll, true);
    document.addEventListener("mousedown", hideAll, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("blur", hideAll);
      window.removeEventListener("resize", hideAll);
      window.removeEventListener("scroll", hideAll, true);
      document.removeEventListener("mousedown", hideAll, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [hide]);

  const value = useMemo<TooltipContextValue>(
    () => ({ activeTarget: active?.target ?? null, tooltipId, show, hide }),
    [active, hide, show, tooltipId],
  );

  return (
    <TooltipContext.Provider value={value}>
      {children}
      <TooltipLayer active={active} tooltipId={tooltipId} />
    </TooltipContext.Provider>
  );
}

export type TooltipTriggerProps<T extends HTMLElement> = {
  ref: RefObject<T | null>;
  /** Native fallback title when used outside TooltipProvider; `undefined` inside it. */
  title: string | undefined;
  triggerProps: {
    onMouseEnter?: (event: MouseEvent<T>) => void;
    onMouseLeave?: (event: MouseEvent<T>) => void;
    onFocus?: (event: FocusEvent<T>) => void;
    onBlur?: (event: FocusEvent<T>) => void;
    onMouseDown?: (event: MouseEvent<T>) => void;
    onKeyDown?: (event: KeyboardEvent<T>) => void;
    "aria-describedby"?: string | undefined;
  };
};

/**
 * Attaches custom tooltip behaviour to a button. A single shared provider timer
 * drives hover/focus delays; outside a provider it degrades to a native `title`
 * so isolated component usage/tests remain accessible.
 */
export function useTooltip<T extends HTMLElement = HTMLElement>(text: string): TooltipTriggerProps<T> {
  const context = useContext(TooltipContext);
  const targetRef = useRef<T | null>(null);

  if (!context) {
    return { ref: targetRef, title: text, triggerProps: {} };
  }

  const isActive = context.activeTarget !== null && context.activeTarget === targetRef.current;
  const current = () => targetRef.current;

  return {
    ref: targetRef,
    title: undefined,
    triggerProps: {
      onMouseEnter: () => {
        const target = current();
        if (target) context.show(target, text);
      },
      onMouseLeave: () => {
        const target = current();
        if (target) context.hide(target);
      },
      onFocus: () => {
        const target = current();
        if (target) context.show(target, text);
      },
      onBlur: () => {
        const target = current();
        if (target) context.hide(target);
      },
      onMouseDown: () => {
        const target = current();
        if (target) context.hide(target);
      },
      onKeyDown: (event) => {
        if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
          const target = current();
          if (target) context.hide(target);
        }
      },
      "aria-describedby": isActive ? context.tooltipId : undefined,
    },
  };
}
