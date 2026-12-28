import { describe, expect, it } from "vitest";

import {
  SPLIT_KEYBOARD_LARGE_STEP,
  SPLIT_KEYBOARD_STEP,
  SPLIT_MIN_PANE_HEIGHT,
  SPLIT_MIN_PANE_WIDTH,
  SPLIT_RESIZER_SIZE,
  clampRatioForContainer,
  ratioFromDrag,
  splitMinPaneSize,
  stepRatio,
} from "./splitSizing";

describe("split pane sizing", () => {
  it("uses direction-specific minimum pane sizes", () => {
    expect(splitMinPaneSize("row")).toBe(SPLIT_MIN_PANE_WIDTH);
    expect(splitMinPaneSize("column")).toBe(SPLIT_MIN_PANE_HEIGHT);
  });

  it("clamps a ratio so neither child collapses below the minimum", () => {
    // 120px minimum on each side of a 500px row with a 5px resizer.
    expect(clampRatioForContainer(0.0, 500, SPLIT_MIN_PANE_WIDTH)).toBeCloseTo(120 / 495);
    expect(clampRatioForContainer(1.0, 500, SPLIT_MIN_PANE_WIDTH)).toBeCloseTo(1 - 120 / 495);
    expect(clampRatioForContainer(0.4, 500, SPLIT_MIN_PANE_WIDTH)).toBe(0.4);
    expect(clampRatioForContainer(Number.NaN, 500, SPLIT_MIN_PANE_WIDTH)).toBe(0.5);
    expect(clampRatioForContainer(0.4, 0, SPLIT_MIN_PANE_WIDTH)).toBe(0.4);
  });

  it("computes drag deltas against the usable space and keeps bounds", () => {
    expect(
      ratioFromDrag(0.5, 100, 150, 505, SPLIT_MIN_PANE_WIDTH, SPLIT_RESIZER_SIZE),
    ).toBeCloseTo(0.6);
    expect(
      ratioFromDrag(0.5, 100, -2000, 505, SPLIT_MIN_PANE_WIDTH, SPLIT_RESIZER_SIZE),
    ).toBeCloseTo(120 / 500);
  });

  it("steps by 2% and 5% for keyboard resizing within bounds", () => {
    expect(stepRatio(0.5, SPLIT_KEYBOARD_STEP, 800, SPLIT_MIN_PANE_WIDTH)).toBeCloseTo(0.52);
    expect(stepRatio(0.5, SPLIT_KEYBOARD_LARGE_STEP, 800, SPLIT_MIN_PANE_WIDTH)).toBeCloseTo(0.55);
    expect(stepRatio(0.05, -0.05, 800, SPLIT_MIN_PANE_WIDTH)).toBeCloseTo(120 / 795);
  });
});
