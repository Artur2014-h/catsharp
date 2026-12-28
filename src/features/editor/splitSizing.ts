import { DEFAULT_SPLIT_RATIO, MAX_SPLIT_RATIO, MIN_SPLIT_RATIO } from "./layout";
import type { SplitDirection } from "./layout";

export const SPLIT_MIN_PANE_WIDTH = 120;
export const SPLIT_MIN_PANE_HEIGHT = 80;
export const SPLIT_RESIZER_SIZE = 5;
export const SPLIT_KEYBOARD_STEP = 0.02;
export const SPLIT_KEYBOARD_LARGE_STEP = 0.05;

export function splitMinPaneSize(direction: SplitDirection): number {
  return direction === "row" ? SPLIT_MIN_PANE_WIDTH : SPLIT_MIN_PANE_HEIGHT;
}

/**
 * Clamps a stored split ratio so neither child becomes unreadable in the
 * current container. The stored ratio is left untouched; this only affects
 * rendering and pointer calculations.
 */
export function clampRatioForContainer(
  ratio: number,
  containerSize: number,
  minPaneSize: number,
  resizerSize = SPLIT_RESIZER_SIZE,
): number {
  const safeRatio = Number.isFinite(ratio)
    ? Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio))
    : DEFAULT_SPLIT_RATIO;
  const available = containerSize - resizerSize;
  if (!Number.isFinite(available) || available <= 0) return safeRatio;
  const minRatio = Math.min(0.5, minPaneSize / available);
  const maxRatio = Math.max(0.5, 1 - minRatio);
  return Math.max(minRatio, Math.min(maxRatio, safeRatio));
}

/** Computes the next ratio while dragging the separator. */
export function ratioFromDrag(
  startRatio: number,
  startPointer: number,
  pointer: number,
  containerSize: number,
  minPaneSize: number,
  resizerSize = SPLIT_RESIZER_SIZE,
): number {
  const available = containerSize - resizerSize;
  if (!Number.isFinite(available) || available <= 0) return startRatio;
  const next = startRatio + (pointer - startPointer) / available;
  return clampRatioForContainer(next, containerSize, minPaneSize, resizerSize);
}

export function stepRatio(
  ratio: number,
  delta: number,
  containerSize: number,
  minPaneSize: number,
  resizerSize = SPLIT_RESIZER_SIZE,
): number {
  return clampRatioForContainer(ratio + delta, containerSize, minPaneSize, resizerSize);
}
