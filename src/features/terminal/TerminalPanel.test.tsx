import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import type { TerminalExit, TerminalInfo } from "../../services/terminal";
import { DEFAULT_SETTINGS, SettingsProvider } from "../../stores/settings";
import { TerminalPanel } from "./TerminalPanel";
import { encodeTerminalInput } from "./terminalEncoding";

type OutputHandler = (bytes: Uint8Array) => void;
type ExitHandler = (exit: TerminalExit) => void;

type Handlers = {
  onOutput: OutputHandler;
  onExit: ExitHandler;
};

function createFakeEmulator() {
  let dataListener: ((data: string) => void) | null = null;
  const emulator = {
    open: vi.fn(),
    write: vi.fn(),
    onData: vi.fn((listener: (data: string) => void) => {
      dataListener = listener;
      return vi.fn();
    }),
    fit: vi.fn(() => ({ cols: 80, rows: 24 })),
    focus: vi.fn(),
    setTheme: vi.fn(),
    dispose: vi.fn(),
    emitData: (data: string) => dataListener?.(data),
  };
  return emulator;
}

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  openTerminal: vi.fn(),
  writeTerminal: vi.fn(),
  resizeTerminal: vi.fn(),
  closeTerminal: vi.fn(),
  createXtermEmulator: vi.fn(),
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));

vi.mock("../../services/terminal", () => ({
  openTerminal: mocks.openTerminal,
  writeTerminal: mocks.writeTerminal,
  resizeTerminal: mocks.resizeTerminal,
  closeTerminal: mocks.closeTerminal,
}));

vi.mock("./xtermEmulator", () => ({
  createXtermEmulator: mocks.createXtermEmulator,
}));

const terminalInfo: TerminalInfo = {
  terminalId: "term-1",
  shell: "powershell",
  cwd: "C:\\work\\demo",
};

function renderPanel(visible = true) {
  const result = render(
    <SettingsProvider>
      <I18nProvider>
        <TerminalPanel visible={visible} />
      </I18nProvider>
    </SettingsProvider>,
  );
  return {
    ...result,
    rerenderVisible: (nextVisible: boolean) =>
      result.rerender(
        <SettingsProvider>
          <I18nProvider>
            <TerminalPanel visible={nextVisible} />
          </I18nProvider>
        </SettingsProvider>,
      ),
  };
}

function lastHandlers(): Handlers {
  const calls = mocks.openTerminal.mock.calls;
  return calls[calls.length - 1]?.[1] as Handlers;
}

async function openRunningPanel() {
  const rendered = renderPanel(true);
  await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalled());
  expect(await screen.findByText("Running")).toBeTruthy();
  return rendered;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.saveSettings.mockImplementation(async (settings) => settings);
  mocks.openTerminal.mockResolvedValue(terminalInfo);
  mocks.writeTerminal.mockResolvedValue(undefined);
  mocks.resizeTerminal.mockResolvedValue(undefined);
  mocks.closeTerminal.mockResolvedValue(undefined);
  mocks.createXtermEmulator.mockImplementation(() => createFakeEmulator());
});

describe("TerminalPanel", () => {
  it("opens a PTY session, forwards output/input and stops it from the header", async () => {
    const { unmount } = renderPanel(true);
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(mocks.openTerminal.mock.calls[0]?.[0]).toEqual({ cols: 80, rows: 24 });
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(screen.getByText("PowerShell")).toBeTruthy();
    expect(screen.getByText("C:\\work\\demo").getAttribute("title")).toBe(
      "Working directory: C:\\work\\demo",
    );
    const emulator = mocks.createXtermEmulator.mock.results[0]?.value as ReturnType<
      typeof createFakeEmulator
    >;
    const handlers = lastHandlers();
    expect(emulator.open).toHaveBeenCalledWith(
      screen.getByRole("group", { name: "Terminal session" }),
    );
    await waitFor(() =>
      expect(mocks.resizeTerminal).toHaveBeenCalledWith("term-1", 80, 24),
    );

    act(() => {
      handlers.onOutput(new TextEncoder().encode("hello from pty"));
    });
    expect(Array.from(emulator.write.mock.calls[0]?.[0] as Uint8Array)).toEqual(
      Array.from(new TextEncoder().encode("hello from pty")),
    );

    act(() => {
      emulator.emitData("echo hi\r");
    });
    await waitFor(() =>
      expect(mocks.writeTerminal).toHaveBeenCalledWith("term-1", "ZWNobyBoaQ0="),
    );

    emulator.fit.mockReturnValue({ cols: 100, rows: 30 });
    fireEvent(window, new Event("resize"));
    await waitFor(() =>
      expect(mocks.resizeTerminal).toHaveBeenCalledWith("term-1", 100, 30),
    );

    // Stopping a running terminal asks for confirmation by default.
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const stopDialog = await screen.findByRole("dialog", { name: "Stop terminal?" });
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
    fireEvent.click(within(stopDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Stop terminal?" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const confirmDialog = await screen.findByRole("dialog", { name: "Stop terminal?" });
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-1"));
    expect(await screen.findByText("Terminal stopped.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New terminal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    unmount();
  });

  it("shows the exit code, starts a new session and closes the session on unmount", async () => {
    mocks.openTerminal
      .mockResolvedValueOnce({ ...terminalInfo, terminalId: "term-1" })
      .mockResolvedValueOnce({ ...terminalInfo, terminalId: "term-2", shell: "cmd" });
    const { unmount } = await openRunningPanel();
    const firstEmulator = mocks.createXtermEmulator.mock.results[0]?.value as ReturnType<
      typeof createFakeEmulator
    >;
    act(() => {
      lastHandlers().onExit({ exitCode: 2, error: null });
    });
    expect(await screen.findByText("Exited with code 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "New terminal" }));
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(screen.getByText("CMD")).toBeTruthy();
    expect(firstEmulator.dispose).toHaveBeenCalled();

    unmount();
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-2"));
  });

  it("shows start errors and backend exit errors with localized messages", async () => {
    mocks.openTerminal.mockRejectedValueOnce({
      code: "TERMINAL_SPAWN_FAILED",
      kind: "system",
      params: {},
    });
    const { unmount } = renderPanel(true);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The terminal shell could not be started.");
    expect(alert.textContent).toContain("TERMINAL_SPAWN_FAILED");
    expect(screen.getByText("Terminal failed.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New terminal" })).toBeTruthy();
    unmount();

    mocks.openTerminal.mockResolvedValueOnce(terminalInfo);
    renderPanel(true);
    await screen.findByText("Running");
    act(() => {
      lastHandlers().onExit({
        exitCode: null,
        error: { code: "TERMINAL_IO", kind: "system", params: {} },
      });
    });
    const exitAlert = await screen.findByRole("alert");
    expect(exitAlert.textContent).toContain("The terminal operation failed.");
    expect(screen.getByText("Terminal failed.")).toBeTruthy();
  });

  it("keeps the session alive while hidden and closes it only when unmounted", async () => {
    const { rerenderVisible, unmount } = renderPanel(false);
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.openTerminal).not.toHaveBeenCalled();

    rerenderVisible(true);
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Running")).toBeTruthy();
    const emulator = mocks.createXtermEmulator.mock.results[0]?.value as ReturnType<
      typeof createFakeEmulator
    >;

    rerenderVisible(false);
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
    expect(emulator.dispose).not.toHaveBeenCalled();

    rerenderVisible(true);
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(mocks.openTerminal).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Running")).toBeTruthy();

    unmount();
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-1"));
    expect(emulator.dispose).toHaveBeenCalled();
  });

  it("queues terminal replies such as DSR responses emitted before open resolves", async () => {
    let resolveOpen!: (info: TerminalInfo) => void;
    mocks.openTerminal.mockImplementationOnce(
      () =>
        new Promise<TerminalInfo>((resolve) => {
          resolveOpen = resolve;
        }),
    );
    const { unmount } = renderPanel(true);
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    const emulator = mocks.createXtermEmulator.mock.results[0]?.value as ReturnType<
      typeof createFakeEmulator
    >;
    act(() => {
      emulator.emitData("\x1b[1;1R");
    });
    expect(mocks.writeTerminal).not.toHaveBeenCalled();

    await act(async () => {
      resolveOpen(terminalInfo);
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(mocks.writeTerminal).toHaveBeenCalledWith("term-1", encodeTerminalInput("\x1b[1;1R")),
    );
    unmount();
  });

  it("localizes terminal status and controls in Russian", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      interface: { language: "ru", theme: "light" },
    });
    renderPanel(true);
    expect(await screen.findByRole("heading", { name: "Терминал" })).toBeTruthy();
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalled());
    expect(await screen.findByText("Выполняется")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Остановить" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Остановить" }));
    const stopDialog = await screen.findByRole("dialog", { name: "Остановить терминал?" });
    fireEvent.click(within(stopDialog).getByRole("button", { name: "Остановить" }));
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-1"));
    expect(await screen.findByText("Терминал остановлен.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Новый терминал" })).toBeTruthy();
    const panel = screen.getByRole("region", { name: "Терминал" });
    expect(within(panel).getByRole("group", { name: "Сеанс терминала" })).toBeTruthy();
  });

  it("groups heading, shell/cwd/status and actions in an adaptive header", async () => {
    const { unmount } = await openRunningPanel();
    const panel = screen.getByRole("region", { name: "Terminal" });
    const header = panel.querySelector(".terminal-panel__header") as HTMLElement;
    expect(header).toBeTruthy();
    expect(within(header).getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(header.querySelector(".terminal-panel__heading .terminal-panel__shell")).toBeTruthy();
    expect(header.querySelector(".terminal-panel__controls .terminal-panel__cwd")).toBeTruthy();
    expect(header.querySelector(".terminal-panel__controls .terminal-panel__status")).toBeTruthy();
    const actions = header.querySelector(".terminal-panel__actions") as HTMLElement;
    expect(within(actions).getByRole("button", { name: "Stop" })).toBeTruthy();
    // Terminal body fills the remaining space below the adaptive controls.
    expect(panel.querySelector(".terminal-panel__body .terminal-panel__screen")).toBeTruthy();
    unmount();
  });

  it("respects terminal settings: shell/cwd visibility, auto resize and stop confirmation", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      terminal: {
        ...DEFAULT_SETTINGS.terminal,
        autoResize: false,
        showShell: false,
        showCwd: false,
        confirmStop: false,
      },
    });
    // Let settings load before the hidden panel becomes visible, matching the
    // app shell which mounts Tool Views after settings are ready.
    const { rerenderVisible, unmount } = renderPanel(false);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    rerenderVisible(true);
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Running")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("PowerShell")).toBeNull());
    expect(screen.queryByText("C:\\work\\demo")).toBeNull();
    expect(screen.queryByText("Working directory: C:\\work\\demo")).toBeNull();
    expect(headerTitles()).toEqual([]);

    const emulator = mocks.createXtermEmulator.mock.results[0]?.value as ReturnType<
      typeof createFakeEmulator
    >;
    emulator.fit.mockReturnValue({ cols: 120, rows: 40 });
    fireEvent(window, new Event("resize"));
    expect(mocks.resizeTerminal).not.toHaveBeenCalled();
    expect(emulator.fit).toHaveBeenCalledTimes(1);

    // With confirmStop disabled the Stop action closes the PTY immediately.
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-1"));
    expect(await screen.findByText("Terminal stopped.")).toBeTruthy();
    unmount();

    function headerTitles() {
      const panel = screen.queryByRole("region", { name: "Terminal" });
      if (!panel) return [];
      return [
        ...panel.querySelectorAll(".terminal-panel__cwd, .terminal-panel__shell"),
      ].map((node) => node.getAttribute("title") ?? node.textContent);
    }
  });
});
