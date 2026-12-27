import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../i18n";
import { SettingsProvider } from "../stores/settings";
import { ToastProvider, useToast } from "./Toast";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

vi.mock("../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));

function Harness() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success("Saved successfully")}>
        Show success
      </button>
      <button type="button" onClick={() => toast.error("Something failed")}>
        Show error
      </button>
      <button type="button" onClick={() => toast.warning("Be careful")}>
        Show warning
      </button>
      <button type="button" onClick={() => toast.info("For your information")}>
        Show info
      </button>
    </div>
  );
}

function renderToasts() {
  return render(
    <SettingsProvider>
      <I18nProvider>
        <ToastProvider>
          <Harness />
        </ToastProvider>
      </I18nProvider>
    </SettingsProvider>,
  );
}

beforeEach(() => {
  // Keep the settings provider in its initial state without async updates.
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.saveSettings.mockImplementation(async (settings) => settings);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ToastProvider", () => {
  it("renders success, error, warning and info toasts", () => {
    renderToasts();

    fireEvent.click(screen.getByRole("button", { name: "Show success" }));
    fireEvent.click(screen.getByRole("button", { name: "Show error" }));
    fireEvent.click(screen.getByRole("button", { name: "Show warning" }));
    fireEvent.click(screen.getByRole("button", { name: "Show info" }));

    expect(screen.getByText("Saved successfully").closest(".toast")?.className).toContain("toast--success");
    const errorToast = screen.getByText("Something failed").closest(".toast");
    expect(errorToast?.className).toContain("toast--error");
    expect(errorToast?.getAttribute("role")).toBe("alert");
    expect(screen.getByText("Be careful").closest(".toast")?.className).toContain("toast--warning");
    expect(screen.getByText("For your information").closest(".toast")?.className).toContain("toast--info");
    expect(screen.getAllByRole("status")).toHaveLength(3);
  });

  it("dismisses a toast manually", () => {
    renderToasts();
    fireEvent.click(screen.getByRole("button", { name: "Show success" }));
    const toast = screen.getByText("Saved successfully").closest(".toast") as HTMLElement;

    fireEvent.click(within(toast).getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Saved successfully")).toBeNull();
  });

  it("auto-dismisses toasts after the timeout", () => {
    vi.useFakeTimers();
    renderToasts();

    fireEvent.click(screen.getByRole("button", { name: "Show info" }));
    expect(screen.getByText("For your information")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(screen.getByText("For your information")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText("For your information")).toBeNull();
  });
});
