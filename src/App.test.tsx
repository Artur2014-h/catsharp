import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type { AppInfo, Settings } from "./bindings";
import { DEFAULT_SETTINGS } from "./stores/settings";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getAppInfo: vi.fn(),
  onCloseRequested: vi.fn(),
  acknowledgeClose: vi.fn(),
}));

vi.mock("./services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));
vi.mock("./services/app", () => ({
  getAppInfo: mocks.getAppInfo,
}));
vi.mock("./services/window", () => ({
  onCloseRequested: mocks.onCloseRequested,
  acknowledgeClose: mocks.acknowledgeClose,
}));

const appInfoFixture: AppInfo = {
  name: "cat#",
  version: "0.2.0",
  identifier: "com.catsharp.desktop",
  settingsSchemaVersion: 1,
  dbSchemaVersion: 1,
};

type MediaController = {
  setDark: (dark: boolean) => void;
  listenerCount: () => number;
};

function installMatchMedia(initiallyDark = false): MediaController {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    matches: initiallyDark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
  };
  vi.stubGlobal("matchMedia", vi.fn(() => mql as unknown as MediaQueryList));
  return {
    setDark(dark: boolean) {
      mql.matches = dark;
      for (const listener of listeners) listener({ matches: dark } as MediaQueryListEvent);
    },
    listenerCount: () => listeners.size,
  };
}

let media: MediaController;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockResolvedValue(structuredClone(DEFAULT_SETTINGS));
  mocks.saveSettings.mockImplementation(async (settings: Settings) => settings);
  mocks.getAppInfo.mockResolvedValue(appInfoFixture);
  mocks.onCloseRequested.mockResolvedValue(vi.fn());
  mocks.acknowledgeClose.mockResolvedValue(undefined);
  media = installMatchMedia(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderAppAndWait() {
  const result = render(<App />);
  await screen.findByRole("heading", { name: "Explorer" });
  await waitFor(() => expect(mocks.getSettings).toHaveBeenCalledTimes(1));
  return result;
}

function openViewMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
}

describe("App Stage 2 shell", () => {
  it("renders menu, toolbar, fixed panels, editor and status bar", async () => {
    await renderAppAndWait();

    expect(screen.getByRole("menubar", { name: "Application menu" })).toBeTruthy();
    expect(screen.getByRole("toolbar", { name: "Main toolbar" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Editor" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(document.querySelector(".cm-editor")).toBeTruthy();
    expect(await screen.findByText("Version v0.2.0")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Show terminal" }));
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(screen.getByText("The integrated terminal will be available in a future version.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Hide terminal" }));
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hide sidebar" }));
    expect(screen.queryByRole("heading", { name: "Explorer" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show sidebar" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Show sidebar" }));
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
  });

  it("follows Windows system theme live while preference is system", async () => {
    await renderAppAndWait();
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));

    act(() => media.setDark(true));
    expect(document.documentElement.dataset.theme).toBe("dark");

    act(() => media.setDark(false));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("switches to an explicit theme via the View menu and persists it", async () => {
    await renderAppAndWait();

    openViewMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(mocks.saveSettings).toHaveBeenCalledTimes(1);
    const savedTheme = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(savedTheme.interface.theme).toBe("dark");

    // Explicit dark theme no longer follows system changes.
    act(() => media.setDark(false));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("switches language to Russian, localizes menus/panels/dialogs and persists it", async () => {
    await renderAppAndWait();

    openViewMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Русский" }));

    expect(await screen.findByRole("heading", { name: "Проводник" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Файл" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Редактор" })).toBeTruthy();
    expect(await screen.findByText("Версия v0.2.0")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ru");

    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.interface.language).toBe("ru");

    // New UI (About modal) uses the selected language too.
    fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "О программе cat#" }));
    const dialog = screen.getByRole("dialog", { name: "О программе cat#" });
    expect(dialog.textContent).toContain("Лёгкий текстовый редактор с возможностями минималистичной IDE.");
    expect(dialog.textContent).toContain("Версия v0.2.0");
    expect(dialog.querySelector("[data-autofocus]")).toBeTruthy();

    // Switch back to English and verify menus/status flip back.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Вид" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));
    expect(await screen.findByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "File" })).toBeTruthy();
    expect(await screen.findByText("Version v0.2.0")).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");

    const secondSave = mocks.saveSettings.mock.calls[1]?.[0] as Settings;
    expect(secondSave.interface.language).toBe("en");
  });

  it("opens the About modal from Help, traps focus and closes with Escape", async () => {
    await renderAppAndWait();
    openViewMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "About cat#" }));

    const dialog = screen.getByRole("dialog", { name: "About cat#" });
    expect(dialog.textContent).toContain("A lightweight text editor with minimalist IDE capabilities.");
    expect(dialog.textContent).toContain("Version v0.2.0");
    expect(document.activeElement).toBe(dialog.querySelector("[data-autofocus]"));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("handles the backend close request and acknowledges it", async () => {
    await renderAppAndWait();
    await waitFor(() => expect(mocks.onCloseRequested).toHaveBeenCalledTimes(1));

    const handler = mocks.onCloseRequested.mock.calls[0]?.[0] as (() => void | Promise<void>) | undefined;
    expect(handler).toBeTypeOf("function");
    await act(async () => {
      await handler?.();
    });

    await waitFor(() => expect(mocks.acknowledgeClose).toHaveBeenCalledTimes(1));
  });

  it("shows a localized error toast when saving settings fails", async () => {
    mocks.saveSettings.mockRejectedValueOnce({ code: "SETTINGS_IO", kind: "system", params: {} });
    await renderAppAndWait();

    openViewMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Settings could not be saved. The change will not persist after restart.");
    // The optimistic UI change is kept; no automatic retry is attempted.
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(mocks.saveSettings).toHaveBeenCalledTimes(1);
  });

  it("keeps the shell usable with default settings when loading settings fails", async () => {
    mocks.getSettings.mockRejectedValueOnce({ code: "SETTINGS_IO", kind: "system", params: {} });
    await renderAppAndWait();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Settings could not be loaded. Defaults are in use.");
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});
