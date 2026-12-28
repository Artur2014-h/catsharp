import { describe, expect, it } from "vitest";

import {
  EXPLORER_ICON_SIZE,
  EXPLORER_MIN_GAP,
  computeExplorerGrid,
} from "./explorerToolbarLayout";

describe("Explorer toolbar grid layout", () => {
  it("computes equal columns and gaps for common sidebar widths", () => {
    for (const width of [184, 220, 244, 300, 360, 464]) {
      const grid = computeExplorerGrid(width, 10);
      expect(grid.columns).toBeGreaterThanOrEqual(1);
      expect(grid.columns).toBeLessThanOrEqual(10);
      const used = grid.columns * EXPLORER_ICON_SIZE + (grid.columns - 1) * grid.gap;
      expect(used).toBeLessThanOrEqual(width + 0.001);
      if (grid.columns === 10) {
        expect(used).toBeCloseTo(width, 0);
      }
      expect(grid.gap).toBeGreaterThanOrEqual(EXPLORER_MIN_GAP);
    }
  });

  it("never overlaps icons in very narrow panels and tracks width changes", () => {
    const narrow = computeExplorerGrid(20, 10);
    expect(narrow.columns).toBe(1);
    expect(narrow.gap).toBe(0);
    const wider = computeExplorerGrid(320, 10);
    const narrower = computeExplorerGrid(184, 10);
    expect(wider.columns).toBeGreaterThan(narrower.columns);
    expect(wider.gap).toBeLessThan(narrower.gap);
  });
});
