import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  clampSidePanelWidth,
  maxSidePanelWidth,
  ResizableSidePanel,
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_KEYBOARD_STEP,
  SIDE_PANEL_KEYBOARD_STEP_LARGE,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
  SIDE_PANEL_RESIZER_WIDTH,
  useResizablePanel,
} from "./SidePanel";

const ORIGINAL_INNER_WIDTH = window.innerWidth;

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  fireEvent(window, new Event("resize"));
}

function Harness({
  defaultWidth = SIDE_PANEL_DEFAULT_WIDTH,
  children = "Panel content",
}: {
  defaultWidth?: number;
  children?: string;
}) {
  const panel = useResizablePanel({ defaultWidth });
  return (
    <div className="workbench">
      <ResizableSidePanel
        panelId="test-panel"
        panelLabel="Test panel"
        label="Resize sidebar"
        hint="Drag to resize. Double-click to reset."
        width={panel.width}
        minWidth={panel.minWidth}
        maxWidth={panel.maxWidth}
        onWidthChange={panel.setWidth}
      >
        <div>{children}</div>
      </ResizableSidePanel>
      <main data-testid="main-area">Editor content</main>
    </div>
  );
}

function panelElement(container: HTMLElement) {
  return container.querySelector<HTMLElement>("#test-panel") as HTMLElement;
}

afterEach(() => {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: ORIGINAL_INNER_WIDTH,
  });
  document.body.classList.remove("side-panel-resizing");
});

describe("side panel width math", () => {
  it("clamps to the usable minimum/maximum and never squeezes the main area", () => {
    expect(clampSidePanelWidth(10, 1024)).toBe(SIDE_PANEL_MIN_WIDTH);
    expect(clampSidePanelWidth(1000, 1024)).toBe(SIDE_PANEL_MAX_WIDTH);
    expect(clampSidePanelWidth(320, 1024)).toBe(320);
    expect(clampSidePanelWidth(Number.NaN, 1024)).toBe(SIDE_PANEL_MIN_WIDTH);

    // 720px app minimum: 720 - 320 (editor reserve) - 5 (resizer) = 395.
    expect(maxSidePanelWidth(720)).toBe(395);
    expect(clampSidePanelWidth(480, 720)).toBe(395);
    expect(maxSidePanelWidth(1100)).toBe(SIDE_PANEL_MAX_WIDTH);
    // Extremely narrow viewports fall back to the usable minimum width.
    expect(maxSidePanelWidth(420)).toBe(SIDE_PANEL_MIN_WIDTH);
    expect(clampSidePanelWidth(400, 420)).toBe(SIDE_PANEL_MIN_WIDTH);
    expect(SIDE_PANEL_RESIZER_WIDTH).toBeGreaterThanOrEqual(4);
  });
});

describe("ResizableSidePanel (reusable layout primitive)", () => {
  it("wraps arbitrary panel content and exposes an accessible separator", () => {
    const { container } = render(<Harness>Search panel content</Harness>);
    const panel = panelElement(container);
    expect(panel.tagName).toBe("ASIDE");
    expect(panel.getAttribute("aria-label")).toBe("Test panel");
    expect(panel.textContent).toBe("Search panel content");
    expect(panel.style.width).toBe(`${SIDE_PANEL_DEFAULT_WIDTH}px`);

    const separator = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(separator.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator.getAttribute("aria-controls")).toBe("test-panel");
    expect(separator.getAttribute("aria-valuemin")).toBe(String(SIDE_PANEL_MIN_WIDTH));
    expect(separator.getAttribute("aria-valuemax")).toBe(String(SIDE_PANEL_MAX_WIDTH));
    expect(separator.getAttribute("aria-valuenow")).toBe(String(SIDE_PANEL_DEFAULT_WIDTH));
    expect(separator.getAttribute("aria-valuetext")).toBeNull();
    expect(separator.tabIndex).toBe(0);
    expect(separator.getAttribute("title")).toBe("Drag to resize. Double-click to reset.");
    expect(screen.getByTestId("main-area")).toBeTruthy();
  });

  it("resizes smoothly by mouse, clamps min/max, prevents selection and stops on mouseup", () => {
    const { container } = render(<Harness />);
    const panel = panelElement(container);
    const separator = screen.getByRole("separator", { name: "Resize sidebar" });

    // Returning false means mousedown was default-prevented (no text selection/drag).
    const notCancelled = fireEvent.mouseDown(separator, { clientX: 260, button: 0 });
    expect(notCancelled).toBe(false);
    expect(document.body.classList.contains("side-panel-resizing")).toBe(true);
    expect(separator.classList.contains("side-panel__resizer--dragging")).toBe(true);

    fireEvent.mouseMove(window, { clientX: 360 });
    expect(panel.style.width).toBe("360px");
    expect(separator.getAttribute("aria-valuenow")).toBe("360");

    fireEvent.mouseMove(window, { clientX: 700 });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MAX_WIDTH}px`);

    fireEvent.mouseMove(window, { clientX: -600 });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);

    fireEvent.mouseUp(window);
    expect(document.body.classList.contains("side-panel-resizing")).toBe(false);
    expect(separator.classList.contains("side-panel__resizer--dragging")).toBe(false);

    // Once the drag has ended, pointer movement no longer resizes the panel.
    fireEvent.mouseMove(window, { clientX: 500 });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);

    // Secondary mouse button never starts a drag.
    fireEvent.mouseDown(separator, { clientX: 200, button: 2 });
    expect(document.body.classList.contains("side-panel-resizing")).toBe(false);
    expect(panel.style.width).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);
  });

  it("supports keyboard resizing, double-click reset and focus visibility hooks", () => {
    const { container } = render(<Harness />);
    const panel = panelElement(container);
    const separator = screen.getByRole("separator", { name: "Resize sidebar" });
    separator.focus();
    expect(document.activeElement).toBe(separator);

    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(panel.style.width).toBe(`${SIDE_PANEL_DEFAULT_WIDTH + SIDE_PANEL_KEYBOARD_STEP}px`);
    fireEvent.keyDown(separator, { key: "ArrowRight", shiftKey: true });
    expect(panel.style.width).toBe(
      `${SIDE_PANEL_DEFAULT_WIDTH + SIDE_PANEL_KEYBOARD_STEP + SIDE_PANEL_KEYBOARD_STEP_LARGE}px`,
    );
    fireEvent.keyDown(separator, { key: "ArrowLeft" });
    expect(panel.style.width).toBe(
      `${SIDE_PANEL_DEFAULT_WIDTH + SIDE_PANEL_KEYBOARD_STEP_LARGE}px`,
    );
    fireEvent.keyDown(separator, { key: "Home" });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MIN_WIDTH}px`);
    fireEvent.keyDown(separator, { key: "End" });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MAX_WIDTH}px`);
    fireEvent.keyDown(separator, { key: "Enter" });
    expect(panel.style.width).toBe(`${SIDE_PANEL_DEFAULT_WIDTH}px`);

    // Drag away, then double-click resets to the default width.
    fireEvent.mouseDown(separator, { clientX: 260, button: 0 });
    fireEvent.mouseMove(window, { clientX: 340 });
    fireEvent.mouseUp(window);
    expect(panel.style.width).toBe("340px");
    fireEvent.doubleClick(separator);
    expect(panel.style.width).toBe(`${SIDE_PANEL_DEFAULT_WIDTH}px`);
  });

  it("re-clamps on window resize and restores the preferred width when space returns", () => {
    const { container } = render(<Harness defaultWidth={SIDE_PANEL_MAX_WIDTH} />);
    const panel = panelElement(container);
    const separator = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MAX_WIDTH}px`);

    act(() => {
      setViewport(720);
    });
    expect(panel.style.width).toBe("395px");
    expect(separator.getAttribute("aria-valuemax")).toBe("395");
    expect(separator.getAttribute("aria-valuenow")).toBe("395");

    act(() => {
      setViewport(1100);
    });
    expect(panel.style.width).toBe(`${SIDE_PANEL_MAX_WIDTH}px`);
    expect(separator.getAttribute("aria-valuemax")).toBe(String(SIDE_PANEL_MAX_WIDTH));
  });
});
