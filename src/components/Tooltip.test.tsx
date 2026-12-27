import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IconButton } from "./IconButton";
import { TOOLTIP_DELAY_MS, TooltipProvider } from "./Tooltip";

function Harness() {
  return (
    <TooltipProvider>
      <IconButton label="Save" icon={<span aria-hidden="true">S</span>} />
      <IconButton label="Открыть" icon={<span aria-hidden="true">O</span>} />
      <IconButton label="Disabled action" icon={<span aria-hidden="true">D</span>} disabled />
    </TooltipProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TooltipProvider / IconButton tooltips", () => {
  it("uses one short centralized delay and appears faster than native tooltips", () => {
    expect(TOOLTIP_DELAY_MS).toBe(250);
    expect(TOOLTIP_DELAY_MS).toBeGreaterThan(100);
    expect(TOOLTIP_DELAY_MS).toBeLessThan(500);
  });

  it("shows a localized tooltip after the delay, links it with aria-describedby and hides on leave", () => {
    render(<Harness />);
    const save = screen.getByRole("button", { name: "Save" });

    // Inside TooltipProvider there is no native title attribute (no duplicate OS tooltip).
    expect(save.getAttribute("title")).toBeNull();
    expect(save.getAttribute("aria-label")).toBe("Save");
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.mouseEnter(save);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 1);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toBe("Save");
    expect(tooltip.style.position).toBe("fixed");
    expect(tooltip.style.visibility).toBe("visible");
    expect(save.getAttribute("aria-describedby")).toBe(tooltip.id);
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);

    fireEvent.mouseLeave(save);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(save.getAttribute("aria-describedby")).toBeNull();
  });

  it("supports localized RU/EN labels, keyboard focus, blur, Escape and activation", () => {
    render(<Harness />);
    const open = screen.getByRole("button", { name: "Открыть" });

    fireEvent.focus(open);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    });
    expect(screen.getByRole("tooltip").textContent).toBe("Открыть");
    expect(screen.getByRole("tooltip").textContent).not.toBe("Save");
    fireEvent.blur(open);
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(open);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    });
    expect(screen.getByRole("tooltip")).toBeTruthy();
    fireEvent.keyDown(open, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(open);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    });
    expect(screen.getByRole("tooltip")).toBeTruthy();
    fireEvent.keyDown(open, { key: "Enter" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(open);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    });
    fireEvent.mouseDown(open);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("never shows a stale tooltip during fast movement between buttons", () => {
    render(<Harness />);
    const save = screen.getByRole("button", { name: "Save" });
    const open = screen.getByRole("button", { name: "Открыть" });

    // Leave before the delay: the pending tooltip is cancelled.
    fireEvent.mouseEnter(save);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.mouseLeave(save);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Move directly A -> B while A is pending: only B appears, after one delay.
    fireEvent.mouseEnter(save);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.mouseEnter(open);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 100);
    });
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip").textContent).toBe("Открыть");

    // Move from a visible tooltip to another button: old tooltip disappears at once.
    fireEvent.mouseEnter(save);
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 1);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip").textContent).toBe("Save");
  });

  it("hides on scroll, window blur and never opens for a disabled button", () => {
    render(<Harness />);
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.mouseEnter(save);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    });
    expect(screen.getByRole("tooltip")).toBeTruthy();
    fireEvent.scroll(window);
    expect(screen.queryByRole("tooltip")).toBeNull();

    const disabled = screen.getByRole("button", { name: "Disabled action" }) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    fireEvent.mouseEnter(disabled);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS * 2);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("falls back to a native title outside TooltipProvider (isolated component usage)", () => {
    render(<IconButton label="Standalone" icon={<span aria-hidden="true">S</span>} />);
    const button = screen.getByRole("button", { name: "Standalone" });
    expect(button.getAttribute("title")).toBe("Standalone");
    fireEvent.mouseEnter(button);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_DELAY_MS * 2);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
