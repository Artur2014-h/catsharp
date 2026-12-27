import { describe, expect, it } from "vitest";

import { computeAnchoredPosition } from "./AnchoredPopup";

const viewport = { viewportWidth: 1024, viewportHeight: 768 };
const popover = { popoverWidth: 230, popoverHeight: 160 };

describe("computeAnchoredPosition", () => {
  it("aligns the popover top-left corner with the trigger and opens below", () => {
    const position = computeAnchoredPosition({
      anchor: { left: 120, top: 0, right: 160, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    expect(position).toEqual({ left: 120, top: 32, placement: "bottom" });
  });

  it("aligns each menu to its own trigger button", () => {
    const file = computeAnchoredPosition({
      anchor: { left: 60, top: 0, right: 100, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    const view = computeAnchoredPosition({
      anchor: { left: 145, top: 0, right: 185, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    const help = computeAnchoredPosition({
      anchor: { left: 240, top: 0, right: 280, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    expect(file.left).toBe(60);
    expect(view.left).toBe(145);
    expect(help.left).toBe(240);
    expect(file.top).toBe(32);
    expect(view.top).toBe(32);
    expect(help.top).toBe(32);
  });

  it("shifts left when there is not enough room on the right and stays inside the viewport", () => {
    const position = computeAnchoredPosition({
      anchor: { left: 900, top: 0, right: 940, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    expect(position.left).toBe(1024 - 4 - 230);
    expect(position.left + popover.popoverWidth).toBeLessThanOrEqual(1024 - 4);
    expect(position.placement).toBe("bottom");

    const offscreenLeft = computeAnchoredPosition({
      anchor: { left: -30, top: 0, right: 10, bottom: 30, width: 40, height: 30 },
      ...popover,
      ...viewport,
    });
    expect(offscreenLeft.left).toBe(4);
  });

  it("flips above the trigger when below is too small and above has more room", () => {
    const position = computeAnchoredPosition({
      anchor: { left: 100, top: 700, right: 140, bottom: 730, width: 40, height: 30 },
      popoverWidth: 230,
      popoverHeight: 180,
      ...viewport,
    });
    expect(position.placement).toBe("top");
    expect(position.top).toBe(700 - 2 - 180);
    expect(position.top + 180).toBeLessThanOrEqual(700);
  });

  it("clamps vertically when neither side fits, and supports custom gap/padding", () => {
    const tight = computeAnchoredPosition({
      anchor: { left: 250, top: 150, right: 290, bottom: 180, width: 40, height: 30 },
      popoverWidth: 230,
      popoverHeight: 180,
      viewportWidth: 300,
      viewportHeight: 200,
    });
    expect(tight.placement).toBe("top");
    expect(tight.top).toBe(4);
    expect(tight.left).toBe(300 - 4 - 230);
    expect(tight.top + 180).toBeLessThanOrEqual(200 - 4);
    expect(tight.left + 230).toBeLessThanOrEqual(300 - 4);

    const custom = computeAnchoredPosition({
      anchor: { left: 50, top: 40, right: 90, bottom: 70, width: 40, height: 30 },
      popoverWidth: 100,
      popoverHeight: 50,
      viewportWidth: 800,
      viewportHeight: 600,
      gap: 8,
      viewportPadding: 10,
    });
    expect(custom).toEqual({ left: 50, top: 78, placement: "bottom" });
  });

  it("keeps a popover larger than the viewport pinned inside the visible padding", () => {
    const position = computeAnchoredPosition({
      anchor: { left: 20, top: 20, right: 60, bottom: 50, width: 40, height: 30 },
      popoverWidth: 400,
      popoverHeight: 300,
      viewportWidth: 300,
      viewportHeight: 200,
    });
    expect(position.left).toBe(4);
    expect(position.top).toBe(4);
  });
});
