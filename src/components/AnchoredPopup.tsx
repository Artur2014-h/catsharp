import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

export type AnchorRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width?: number;
  height?: number;
};

export type AnchoredPlacement = "bottom" | "top";

export type ComputeAnchoredPositionOptions = {
  anchor: AnchorRect;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Gap between the trigger edge and the popover, in CSS pixels. */
  gap?: number;
  /** Minimum distance from every viewport edge, in CSS pixels. */
  viewportPadding?: number;
};

export type ComputedAnchoredPosition = {
  left: number;
  top: number;
  placement: AnchoredPlacement;
};

/**
 * Computes viewport coordinates for a popover anchored to a trigger rect.
 *
 * The top-left corner of the popover is aligned with the trigger's top-left
 * corner. If the popover does not fit below the trigger it flips above when
 * that side has more room; if it does not fit to the right it slides left.
 * The result is always clamped inside `[viewportPadding, viewport - padding]`,
 * so a popup never leaves the visible application area.
 */
export function computeAnchoredPosition({
  anchor,
  popoverWidth,
  popoverHeight,
  viewportWidth,
  viewportHeight,
  gap = 2,
  viewportPadding = 4,
}: ComputeAnchoredPositionOptions): ComputedAnchoredPosition {
  const width = Math.max(0, Number.isFinite(popoverWidth) ? popoverWidth : 0);
  const height = Math.max(0, Number.isFinite(popoverHeight) ? popoverHeight : 0);
  const bodyWidth = Math.max(0, viewportWidth);
  const bodyHeight = Math.max(0, viewportHeight);
  const padding = Math.max(0, viewportPadding);

  // Horizontal: prefer the trigger's left edge, shift left only as much as
  // needed to stay in the viewport, then clamp (also covers oversized popups).
  let left = anchor.left;
  const rightLimit = bodyWidth - padding - width;
  if (left > rightLimit) left = rightLimit;
  const maxLeft = Math.max(padding, rightLimit);
  left = Math.min(Math.max(left, padding), maxLeft);

  // Vertical: open below; flip above if below is too small and above has more
  // room; finally clamp so the popover stays fully visible when possible.
  const spaceBelow = bodyHeight - anchor.bottom - gap - padding;
  const spaceAbove = anchor.top - gap - padding;
  let placement: AnchoredPlacement = "bottom";
  if (height > spaceBelow && spaceAbove > spaceBelow) {
    placement = "top";
  }
  let top = placement === "bottom" ? anchor.bottom + gap : anchor.top - gap - height;
  const maxTop = Math.max(padding, bodyHeight - padding - height);
  top = Math.min(Math.max(top, padding), maxTop);

  return { left, top, placement };
}

export type UseAnchoredPositionOptions = {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  popoverRef: RefObject<HTMLElement | null>;
  /** Changes when the trigger element is replaced while the popup stays open. */
  anchorKey?: string | number | null;
  gap?: number;
  viewportPadding?: number;
};

export type AnchoredPositionState = {
  /** Inline style for the popup: fixed viewport coordinates (hidden until measured). */
  style: CSSProperties;
  placement: AnchoredPlacement;
  ready: boolean;
};

const HIDDEN_STYLE: CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  visibility: "hidden",
};

/**
 * Reusable anchor positioning for dropdown menus, future context panels, etc.
 * Measures the trigger and popup before paint (useLayoutEffect), tracks
 * window resize/scroll, and re-measures when the anchor key or popup size
 * changes. The popup is hidden until the first measurement, so it never jumps
 * from the window corner to the trigger.
 */
export function useAnchoredPosition({
  open,
  anchorRef,
  popoverRef,
  anchorKey = null,
  gap = 2,
  viewportPadding = 4,
}: UseAnchoredPositionOptions): AnchoredPositionState {
  const [state, setState] = useState<AnchoredPositionState>(() => ({
    style: HIDDEN_STYLE,
    placement: "bottom",
    ready: false,
  }));

  useLayoutEffect(() => {
    if (!open) {
      setState((previous) =>
        previous.ready
          ? { style: HIDDEN_STYLE, placement: "bottom", ready: false }
          : previous,
      );
      return;
    }

    const update = () => {
      const anchor = anchorRef.current;
      const popover = popoverRef.current;
      if (!anchor || !popover) return;
      const anchorRect = anchor.getBoundingClientRect();
      const popoverRect = popover.getBoundingClientRect();
      const width = popoverRect.width || popover.offsetWidth;
      const height = popoverRect.height || popover.offsetHeight;
      const position = computeAnchoredPosition({
        anchor: anchorRect,
        popoverWidth: width,
        popoverHeight: height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        gap,
        viewportPadding,
      });
      setState((previous) => {
        const previousLeft = typeof previous.style.left === "number" ? previous.style.left : 0;
        const previousTop = typeof previous.style.top === "number" ? previous.style.top : 0;
        if (
          previous.ready &&
          previous.placement === position.placement &&
          previousLeft === position.left &&
          previousTop === position.top
        ) {
          return previous;
        }
        return {
          style: {
            position: "fixed",
            top: position.top,
            left: position.left,
            visibility: "visible",
          },
          placement: position.placement,
          ready: true,
        };
      });
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", update);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      const anchor = anchorRef.current;
      const popover = popoverRef.current;
      if (anchor && popover) {
        observer = new ResizeObserver(() => update());
        observer.observe(anchor);
        observer.observe(popover);
      }
    }

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      visualViewport?.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [anchorKey, anchorRef, gap, open, popoverRef, viewportPadding]);

  return state;
}
