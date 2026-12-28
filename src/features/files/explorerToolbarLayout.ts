export const EXPLORER_ICON_SIZE = 28;
export const EXPLORER_MIN_GAP = 2;
export const EXPLORER_PREFERRED_GAP = 4;

export type ExplorerGridLayout = {
  columns: number;
  gap: number;
  iconSize: number;
};

/**
 * Computes an equal-column / equal-gap grid for the Explorer action icons.
 * The columns always fit the available content width without clipping; the
 * horizontal and vertical gaps share the same computed value.
 */
export function computeExplorerGrid(
  contentWidth: number,
  itemCount = 10,
  iconSize = EXPLORER_ICON_SIZE,
): ExplorerGridLayout {
  const count = Math.max(1, Math.floor(itemCount));
  const width = Number.isFinite(contentWidth) ? Math.max(0, Math.floor(contentWidth)) : 0;
  if (width <= iconSize) {
    return { columns: 1, gap: 0, iconSize };
  }
  const preferred = Math.max(
    1,
    Math.floor((width + EXPLORER_PREFERRED_GAP) / (iconSize + EXPLORER_PREFERRED_GAP)),
  );
  const columns = Math.max(1, Math.min(count, preferred));
  if (columns === 1) {
    return { columns: 1, gap: 0, iconSize };
  }
  const gap = Math.max(EXPLORER_MIN_GAP, (width - columns * iconSize) / (columns - 1));
  return { columns, gap, iconSize };
}
