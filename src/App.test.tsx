import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type {
  AppInfo,
  Bootstrap_Serialize,
  DocSummary_Serialize,
  LoadedDocument_Serialize,
  SavedDocument,
  Settings,
  Settings_Serialize,
} from "./bindings";
import { DEFAULT_SETTINGS } from "./stores/settings";
import type { SearchEvent } from "./services/search";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  importSettings: vi.fn(),
  exportSettings: vi.fn(),
  getBootstrap: vi.fn(),
  sessionSave: vi.fn(),
  draftBegin: vi.fn(),
  draftAppend: vi.fn(),
  draftCheckpoint: vi.fn(),
  draftRead: vi.fn(),
  draftDelete: vi.fn(),
  getAppInfo: vi.fn(),
  onCloseRequested: vi.fn(),
  acknowledgeClose: vi.fn(),
  // files / documents services
  pickWorkspace: vi.fn(),
  closeWorkspace: vi.fn(),
  listWorkspace: vi.fn(),
  statWorkspace: vi.fn(),
  createWorkspaceEntry: vi.fn(),
  renameWorkspaceEntry: vi.fn(),
  copyWorkspaceEntry: vi.fn(),
  moveWorkspaceEntry: vi.fn(),
  deleteWorkspaceEntry: vi.fn(),
  pickExternalFiles: vi.fn(),
  pickFilesForCompare: vi.fn(),
  pickSingleFileForCompare: vi.fn(),
  statGrant: vi.fn(),
  readGrantText: vi.fn(),
  openWorkspaceDocument: vi.fn(),
  openGrantDocument: vi.fn(),
  createUntitledDocument: vi.fn(),
  loadDocument: vi.fn(),
  saveDocument: vi.fn(),
  saveDocumentAs: vi.fn(),
  checkDocumentStamp: vi.fn(),
  closeDocument: vi.fn(),
  formatDocument: vi.fn(),
  startProjectSearch: vi.fn(),
  cancelProjectSearch: vi.fn(),
  openTerminal: vi.fn(),
  writeTerminal: vi.fn(),
  resizeTerminal: vi.fn(),
  closeTerminal: vi.fn(),
  createXtermEmulator: vi.fn(),
  // git / diff services
  probeGit: vi.fn(),
  getGitStatus: vi.fn(),
  getGitBranches: vi.fn(),
  stagePaths: vi.fn(),
  unstagePaths: vi.fn(),
  discardPaths: vi.fn(),
  commitChanges: vi.fn(),
  createBranch: vi.fn(),
  deleteBranch: vi.fn(),
  checkoutBranch: vi.fn(),
  getGitRemotes: vi.fn(),
  fetchRemote: vi.fn(),
  pullRemote: vi.fn(),
  pushRemote: vi.fn(),
  cancelGit: vi.fn(),
  getGitHistory: vi.fn(),
  getCommitFiles: vi.fn(),
  getWorktreeDiff: vi.fn(),
  getCommitDiff: vi.fn(),
  compareCommits: vi.fn(),
  computeDiff: vi.fn(),
  readDocumentDiskText: vi.fn(),
  openExternalLink: vi.fn(),
}));

vi.mock("./services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
  importSettings: mocks.importSettings,
  exportSettings: mocks.exportSettings,
}));
vi.mock("./services/session", () => ({
  getBootstrap: mocks.getBootstrap,
  saveSession: mocks.sessionSave,
  draftBegin: mocks.draftBegin,
  draftAppend: mocks.draftAppend,
  draftCheckpoint: mocks.draftCheckpoint,
  draftRead: mocks.draftRead,
  draftDelete: mocks.draftDelete,
}));
vi.mock("./services/app", () => ({
  getAppInfo: mocks.getAppInfo,
}));
vi.mock("./services/window", () => ({
  onCloseRequested: mocks.onCloseRequested,
  acknowledgeClose: mocks.acknowledgeClose,
}));
vi.mock("./services/editor", () => ({
  formatDocument: mocks.formatDocument,
}));
vi.mock("./services/search", () => ({
  startProjectSearch: mocks.startProjectSearch,
  cancelProjectSearch: mocks.cancelProjectSearch,
}));
vi.mock("./services/terminal", () => ({
  openTerminal: mocks.openTerminal,
  writeTerminal: mocks.writeTerminal,
  resizeTerminal: mocks.resizeTerminal,
  closeTerminal: mocks.closeTerminal,
}));
vi.mock("./features/terminal/xtermEmulator", () => ({
  createXtermEmulator: mocks.createXtermEmulator,
}));
vi.mock("./services/git", () => ({
  probeGit: mocks.probeGit,
  getGitStatus: mocks.getGitStatus,
  getGitBranches: mocks.getGitBranches,
  stagePaths: mocks.stagePaths,
  unstagePaths: mocks.unstagePaths,
  discardPaths: mocks.discardPaths,
  commitChanges: mocks.commitChanges,
  createBranch: mocks.createBranch,
  deleteBranch: mocks.deleteBranch,
  checkoutBranch: mocks.checkoutBranch,
  getGitRemotes: mocks.getGitRemotes,
  fetchRemote: mocks.fetchRemote,
  pullRemote: mocks.pullRemote,
  pushRemote: mocks.pushRemote,
  cancelGit: mocks.cancelGit,
  getGitHistory: mocks.getGitHistory,
  getCommitFiles: mocks.getCommitFiles,
  getWorktreeDiff: mocks.getWorktreeDiff,
  getCommitDiff: mocks.getCommitDiff,
  compareCommits: mocks.compareCommits,
}));
vi.mock("./services/diff", () => ({
  computeDiff: mocks.computeDiff,
  readDocumentDiskText: mocks.readDocumentDiskText,
}));
vi.mock("./services/external", () => ({
  openExternalLink: mocks.openExternalLink,
}));

vi.mock("./services/files", () => ({
  pickWorkspace: mocks.pickWorkspace,
  closeWorkspace: mocks.closeWorkspace,
  listWorkspace: mocks.listWorkspace,
  statWorkspace: mocks.statWorkspace,
  createWorkspaceEntry: mocks.createWorkspaceEntry,
  renameWorkspaceEntry: mocks.renameWorkspaceEntry,
  copyWorkspaceEntry: mocks.copyWorkspaceEntry,
  moveWorkspaceEntry: mocks.moveWorkspaceEntry,
  deleteWorkspaceEntry: mocks.deleteWorkspaceEntry,
  pickExternalFiles: mocks.pickExternalFiles,
  pickFilesForCompare: mocks.pickFilesForCompare,
  pickSingleFileForCompare: mocks.pickSingleFileForCompare,
  statGrant: mocks.statGrant,
  readGrantText: mocks.readGrantText,
  openWorkspaceDocument: mocks.openWorkspaceDocument,
  openGrantDocument: mocks.openGrantDocument,
  createUntitledDocument: mocks.createUntitledDocument,
  loadDocument: mocks.loadDocument,
  saveDocument: mocks.saveDocument,
  saveDocumentAs: mocks.saveDocumentAs,
  checkDocumentStamp: mocks.checkDocumentStamp,
  closeDocument: mocks.closeDocument,
}));

const appInfoFixture: AppInfo = {
  name: "cat#",
  version: "0.10.0",
  identifier: "com.catsharp.desktop",
  settingsSchemaVersion: 1,
  dbSchemaVersion: 2,
};

function emptyBootstrap(): Bootstrap_Serialize {
  return {
    app: appInfoFixture,
    settings: structuredClone(DEFAULT_SETTINGS) as Settings_Serialize,
    session: {
      layout: { type: "pane", paneId: "pane-1" },
      panes: [{ paneId: "pane-1" }],
      tabs: [],
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "pane-1",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents: [],
    },
    workspace: null,
    systemLocale: "en-US",
    settingsError: null,
    settingsPath: "C:\\data\\settings.json",
  };
}

const untitledFixture: DocSummary_Serialize = {
  docId: "doc-untitled-1",
  title: "Untitled 1",
  kind: "untitled",
  displayPath: "Untitled 1",
  encoding: "utf8",
  eol: "crlf",
  stamp: null,
  readOnly: false,
};

const stampFixture = {
  fileId: "1234-5678",
  size: 6,
  mtimeMs: 1_700_000_000_000,
  sha256: "a".repeat(64),
};

const notesFixture: LoadedDocument_Serialize = {
  docId: "doc-notes",
  title: "notes.txt",
  displayPath: "notes.txt",
  kind: "workspace",
  text: "hello\n",
  encoding: "utf8",
  eol: "lf",
  stamp: stampFixture,
  readOnly: false,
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

function makeFakeXterm() {
  const dataListeners: Array<(data: string) => void> = [];
  return {
    open: vi.fn(),
    write: vi.fn(),
    onData: vi.fn((listener: (data: string) => void) => {
      dataListeners.push(listener);
      return vi.fn();
    }),
    fit: vi.fn(() => ({ cols: 80, rows: 24 })),
    focus: vi.fn(),
    setTheme: vi.fn(),
    dispose: vi.fn(),
    emitData: (data: string) => {
      for (const listener of dataListeners) listener(data);
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockResolvedValue(structuredClone(DEFAULT_SETTINGS));
  mocks.saveSettings.mockImplementation(async (settings: Settings) => settings);
  mocks.importSettings.mockResolvedValue(null);
  mocks.exportSettings.mockResolvedValue(null);
  mocks.getBootstrap.mockImplementation(async () => emptyBootstrap());
  mocks.sessionSave.mockResolvedValue(undefined);
  mocks.draftBegin.mockImplementation(async (docId: string) => ({
    draftId: `draft-${docId}`,
    generation: 0,
    nextSeq: 1,
  }));
  mocks.draftAppend.mockImplementation(
    async (_draftId: string, generation: number, seq: number) => ({
      generation,
      lastSeq: seq,
      nextSeq: seq + 1,
    }),
  );
  mocks.draftCheckpoint.mockImplementation(
    async (draftId: string, generation: number) => ({
      draftId,
      generation: generation + 1,
      nextSeq: 1,
    }),
  );
  mocks.draftRead.mockRejectedValue({ code: "DRAFT_NOT_FOUND", kind: "user", params: {} });
  mocks.draftDelete.mockResolvedValue(undefined);
  mocks.getAppInfo.mockResolvedValue(appInfoFixture);
  mocks.onCloseRequested.mockResolvedValue(vi.fn());
  mocks.acknowledgeClose.mockResolvedValue(undefined);

  mocks.pickWorkspace.mockResolvedValue(null);
  mocks.closeWorkspace.mockResolvedValue(undefined);
  mocks.listWorkspace.mockResolvedValue({ entries: [] });
  mocks.pickExternalFiles.mockResolvedValue([]);
  mocks.createUntitledDocument.mockResolvedValue({ ...untitledFixture });
  mocks.closeDocument.mockResolvedValue(undefined);
  mocks.checkDocumentStamp.mockResolvedValue("unchanged");
  mocks.cancelProjectSearch.mockResolvedValue(undefined);
  mocks.openTerminal.mockResolvedValue({
    terminalId: "term-1",
    shell: "powershell",
    cwd: "C:\\work\\demo",
  });
  mocks.writeTerminal.mockResolvedValue(undefined);
  mocks.resizeTerminal.mockResolvedValue(undefined);
  mocks.closeTerminal.mockResolvedValue(undefined);
  mocks.openExternalLink.mockResolvedValue(undefined);
  mocks.createXtermEmulator.mockImplementation(() => makeFakeXterm());
  media = installMatchMedia(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderAppAndWait() {
  const result = render(<App />);
  await waitFor(() => expect(document.querySelector(".tool-panel__stack")).toBeTruthy());
  await waitFor(() => expect(mocks.getSettings).toHaveBeenCalledTimes(1));
  return result;
}

async function waitForInitialEditor() {
  await waitFor(() => expect(document.querySelector(".cm-editor")).toBeTruthy());
  await waitFor(() => expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(1));
  await screen.findByTestId("document-title");
}

function openViewMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
}

function openEditMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
}

function openFileMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
}

function clickFileAction(name: string) {
  openFileMenu();
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

function clickEditAction(name: string) {
  openEditMenu();
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

function clickViewToggle(name: string) {
  openViewMenu();
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));
}

function clickViewTool(name: string) {
  const rail = screen.getByRole("navigation", { name: "Tool views" });
  fireEvent.click(within(rail).getByRole("button", { name }));
}

async function switchLanguageViaSettings(language: "ru" | "en") {
  clickFileAction("Settings…");
  const dialog = await screen.findByRole("dialog", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Language" }));
  fireEvent.change(within(dialog).getByRole("combobox", { name: "Language" }), {
    target: { value: language },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(document.documentElement.lang).toBe(language));
}

function clickViewAction(name: string) {
  openViewMenu();
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

async function expectFileActionState(name: string, disabled: boolean) {
  await waitFor(() => {
    if (screen.queryByRole("menu")) fireEvent.keyDown(document, { key: "Escape" });
    openFileMenu();
    const item = screen.getByRole("menuitem", { name }) as HTMLButtonElement;
    expect(item.disabled).toBe(disabled);
    fireEvent.keyDown(document, { key: "Escape" });
  });
}

function editorView(): EditorView {
  const dom = document.querySelector(".cm-editor");
  expect(dom).toBeTruthy();
  const view = EditorView.findFromDOM(dom as HTMLElement);
  expect(view).toBeTruthy();
  return view as EditorView;
}

async function openNotesFromExplorer() {
  mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
  mocks.listWorkspace.mockResolvedValueOnce({
    entries: [{ name: "notes.txt", relPath: "notes.txt", kind: "file" }],
  });
  mocks.statWorkspace.mockResolvedValueOnce({
    size: 6,
    isDirectory: false,
    isReparse: false,
    binary: false,
  });
  mocks.openWorkspaceDocument.mockResolvedValueOnce({ ...notesFixture });

  fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
  const row = await screen.findByRole("treeitem", { name: "notes.txt" });
  // Single click opens the file immediately; no double click is required.
  fireEvent.click(row);
  await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"));
  // Wait until CodeMirror has rebuilt the buffer for the newly active session.
  await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
}

async function openWorkspaceFiles(files: Array<{ name: string; text: string }>) {
  const byName = new Map(files.map((file) => [file.name, file]));
  mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
  mocks.listWorkspace.mockResolvedValueOnce({
    entries: files.map((file) => ({ name: file.name, relPath: file.name, kind: "file" })),
  });
  mocks.statWorkspace.mockImplementation(async (relPath: string) => {
    const file = byName.get(relPath);
    if (!file) throw { code: "NOT_FOUND", kind: "user", params: {} };
    return {
      size: file.text.length,
      isDirectory: false,
      isReparse: false,
      binary: false,
    };
  });
  mocks.openWorkspaceDocument.mockImplementation(async (relPath: string) => {
    const file = byName.get(relPath);
    if (!file) throw { code: "NOT_FOUND", kind: "user", params: {} };
    return {
      ...notesFixture,
      docId: `doc-${file.name}`,
      title: file.name,
      displayPath: file.name,
      text: file.text,
      stamp: { ...stampFixture, size: file.text.length },
    };
  });
  fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
  for (const file of files) {
    await screen.findByRole("treeitem", { name: file.name });
  }
}

const secondFixture: LoadedDocument_Serialize = {
  docId: "doc-second",
  title: "second.txt",
  displayPath: "second.txt",
  kind: "workspace",
  text: "second\n",
  encoding: "utf8",
  eol: "lf",
  stamp: { ...stampFixture, fileId: "9999-0001", size: 7, sha256: "c".repeat(64) },
  readOnly: false,
};

describe("App Stage 2 shell", () => {
  it("renders menu, fixed panels, editor and status bar without a toolbar", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    expect(screen.getByRole("menubar", { name: "Application menu" })).toBeTruthy();
    expect(screen.queryByRole("toolbar", { name: "Main toolbar" })).toBeNull();
    expect(document.querySelector(".toolbar")).toBeNull();
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Editor" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(document.querySelector(".cm-editor")).toBeTruthy();
    expect(await screen.findByText("Version v0.10.0")).toBeTruthy();

    // Tool Views are selected from the Tool Rail; hiding the panel keeps the
    // terminal PTY and every tool component mounted.
    clickViewTool("Terminal");
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Running")).toBeTruthy();

    clickViewToggle("Tool panel");
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();

    clickViewToggle("Tool panel");
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(mocks.openTerminal).toHaveBeenCalledTimes(1);

    clickViewTool("Explorer");
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
  });

  it("follows Windows system theme live while preference is system", async () => {
    await renderAppAndWait();
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));

    act(() => media.setDark(true));
    expect(document.documentElement.dataset.theme).toBe("dark");

    act(() => media.setDark(false));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("switches to an explicit theme via Settings and persists it", async () => {
    await renderAppAndWait();
    clickFileAction("Settings…");
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    fireEvent.change(within(dialog).getByLabelText("Theme"), { target: { value: "dark" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(mocks.saveSettings).toHaveBeenCalledTimes(1);
    const savedTheme = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(savedTheme.interface.theme).toBe("dark");

    // Explicit dark theme no longer follows system changes.
    act(() => media.setDark(false));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("switches language to Russian via Settings, localizes UI and persists both directions", async () => {
    await renderAppAndWait();
    clickFileAction("Settings…");
    let dialog = await screen.findByRole("dialog", { name: "Settings" });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Language" }));
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Language" }), {
      target: { value: "ru" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Проводник" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Файл" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Редактор" })).toBeTruthy();
    expect(screen.getByText("Папка не открыта")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Открыть папку…" })).toBeTruthy();
    expect(await screen.findByText("Версия v0.10.0")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ru");

    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.interface.language).toBe("ru");

    // New UI (About modal) uses the selected language too.
    fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "О программе cat#" }));
    dialog = screen.getByRole("dialog", { name: "О программе cat#" });
    expect(dialog.textContent).toContain("Лёгкий текстовый редактор с возможностями минималистичной IDE.");
    expect(dialog.textContent).toContain("Версия v0.10.0");
    expect(dialog.querySelector("[data-autofocus]")).toBeTruthy();

    // Switch back to English through Settings and verify menus/status flip back.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Файл" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Настройки…" }));
    dialog = await screen.findByRole("dialog", { name: "Настройки" });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Язык интерфейса" }));
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Язык" }), {
      target: { value: "en" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Сохранить" }));
    expect(await screen.findByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "File" })).toBeTruthy();
    expect(await screen.findByText("Version v0.10.0")).toBeTruthy();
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
    expect(dialog.textContent).toContain("Version v0.10.0");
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

  it("shows a localized error in Settings when saving settings fails", async () => {
    mocks.saveSettings.mockRejectedValueOnce({ code: "SETTINGS_IO", kind: "system", params: {} });
    await renderAppAndWait();
    clickFileAction("Settings…");
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    fireEvent.change(within(dialog).getByLabelText("Theme"), { target: { value: "dark" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain(
      "The settings file could not be read or written.",
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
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

describe("App Stage 3 documents integration", () => {
  it("opens an initial untitled document and saves typed text into it", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    expect(screen.getByTestId("document-title").textContent).toContain("Untitled 1");
    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "hello" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    const saved: SavedDocument = {
      docId: "doc-untitled-1",
      title: "hello.txt",
      displayPath: "C:\\tmp\\hello.txt",
      kind: "external",
      encoding: "utf8",
      eol: "crlf",
      stamp: { ...stampFixture, size: 5 },
      readOnly: false,
    };
    mocks.saveDocumentAs.mockResolvedValueOnce(saved);

    // Untitled documents use Save As, which opens the native dialog in Rust.
    clickFileAction("Save");
    await waitFor(() => expect(mocks.saveDocumentAs).toHaveBeenCalledTimes(1));
    const request = mocks.saveDocumentAs.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(request.docId).toBe("doc-untitled-1");
    expect(request.text).toBe("hello");
    expect(request.suggestedName).toBe("Untitled 1");
    expect(request.encoding).toBe("utf8");
    expect(request.eol).toBe("crlf");

    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("hello.txt"));
    expect(screen.getByText("Saved “hello.txt”")).toBeTruthy();
    expect(screen.getByTestId("document-title").textContent).not.toContain("•");
    // External path hint shows only the folder; the file name appears once.
    const documentHeader = document.querySelector(".editor-document") as HTMLElement;
    expect(screen.getByTestId("document-title").textContent).toBe("hello.txt");
    expect(within(documentHeader).getByTestId("document-path").textContent).toBe("C:\\tmp");
    expect(documentHeader.textContent?.split("hello.txt")).toHaveLength(2);
  });

  it("opens a .txt workspace file from the Explorer in the shared CodeMirror editor", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    await openNotesFromExplorer();

    expect(mocks.statWorkspace).toHaveBeenCalledWith("notes.txt");
    expect(mocks.openWorkspaceDocument).toHaveBeenCalledWith("notes.txt");
    // Opening another file keeps the previous (even clean) session in memory;
    // nothing is discarded and no duplicate docId is created.
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.getByTestId("document-title").textContent).toBe("notes.txt");
    expect(screen.getByText("UTF-8")).toBeTruthy();
    expect(screen.getByText("LF")).toBeTruthy();
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    expect((document.querySelector("[role=treeitem]") as HTMLElement).getAttribute("aria-selected")).toBe("true");
    // Root workspace file: no repeated path/name next to the title.
    const header = document.querySelector(".editor-document") as HTMLElement;
    expect(screen.queryByTestId("document-path")).toBeNull();
    expect(header.textContent?.split("notes.txt")).toHaveLength(2);
  });

  it("saves an opened workspace document and resolves conflicts only after explicit confirmation", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openNotesFromExplorer();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: "world\n" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    mocks.saveDocument.mockRejectedValueOnce({
      code: "DOCUMENT_CHANGED_ON_DISK",
      kind: "user",
      params: {},
    });
    clickFileAction("Save");
    const dialog = await screen.findByRole("dialog", { name: "File changed on disk" });
    expect(dialog.textContent).toContain("modified by another application");
    expect(mocks.saveDocument).toHaveBeenCalledTimes(1);
    const firstRequest = mocks.saveDocument.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(firstRequest).toMatchObject({
      docId: "doc-notes",
      text: "hello\nworld\n",
      force: false,
      draftId: "draft-doc-notes",
    });
    expect((firstRequest.expectedStamp as { fileId: string }).fileId).toBe(stampFixture.fileId);

    // Cancel writes nothing and keeps the dirty buffer.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.saveDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("document-title").textContent).toContain("•");
    await expectFileActionState("Save", false);

    // Overwrite requires a second, explicit forced save.
    mocks.saveDocument.mockRejectedValueOnce({
      code: "DOCUMENT_CHANGED_ON_DISK",
      kind: "user",
      params: {},
    });
    clickFileAction("Save");
    const secondDialog = await screen.findByRole("dialog", { name: "File changed on disk" });
    mocks.saveDocument.mockResolvedValueOnce({
      docId: "doc-notes",
      title: "notes.txt",
      displayPath: "notes.txt",
      kind: "workspace",
      encoding: "utf8",
      eol: "lf",
      stamp: { ...stampFixture, size: 12, sha256: "b".repeat(64) },
      readOnly: false,
    });
    fireEvent.click(within(secondDialog).getByRole("button", { name: "Overwrite" }));
    await waitFor(() => expect(mocks.saveDocument).toHaveBeenCalledTimes(3));
    const forcedRequest = mocks.saveDocument.mock.calls[2]?.[0] as Record<string, unknown>;
    expect(forcedRequest.force).toBe(true);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).not.toContain("•"));
    expect(screen.getByText("Saved “notes.txt”")).toBeTruthy();
  });

  it("reloads from disk when the conflict dialog asks to reload", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openNotesFromExplorer();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "local " } });
    });
    mocks.saveDocument.mockRejectedValueOnce({
      code: "DOCUMENT_CHANGED_ON_DISK",
      kind: "user",
      params: {},
    });
    clickFileAction("Save");
    const dialog = await screen.findByRole("dialog", { name: "File changed on disk" });

    mocks.loadDocument.mockResolvedValueOnce({ ...notesFixture, text: "from disk\n" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(mocks.loadDocument).toHaveBeenCalledWith("doc-notes"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("from disk"));
    expect(screen.getByTestId("document-title").textContent).not.toContain("•");
  });

  it("warns about external changes on window focus and localizes the warning", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openNotesFromExplorer();

    mocks.checkDocumentStamp.mockResolvedValue("changed");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    const alert = await screen.findByText("The file was changed by another application.");
    expect(alert.closest(".toast")?.className).toContain("toast--warning");
    expect(mocks.checkDocumentStamp).toHaveBeenCalledWith("doc-notes");

    // The same status is not reported repeatedly.
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(mocks.checkDocumentStamp).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText("The file was changed by another application.")).toHaveLength(1);
  });

  it("creates a new untitled document from the File menu without discarding dirty buffers", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "draft" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "New File" }));
    // Switching documents never prompts to discard: the dirty Untitled 1
    // session stays in the store and the new buffer becomes active.
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("Untitled 2"));
    expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(2);
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-untitled-1");
    expect(screen.getByTestId("document-title").textContent).not.toContain("•");
  });

  it("asks before discarding unsaved edits only on explicit Close", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "unsaved" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    clickFileAction("Close document");
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("Untitled 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.getByTestId("document-title").textContent).toContain("•");

    clickFileAction("Close document");
    dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1"));
    expect(await screen.findByText("No document open")).toBeTruthy();
    expect(screen.queryByTestId("document-title")).toBeNull();
  });

  it("opens files on single click and preserves unsaved edits across switches without duplicates", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    mocks.listWorkspace.mockResolvedValueOnce({
      entries: [
        { name: "notes.txt", relPath: "notes.txt", kind: "file" },
        { name: "second.txt", relPath: "second.txt", kind: "file" },
      ],
    });
    mocks.statWorkspace.mockImplementation(async (relPath: string) => ({
      size: relPath === "notes.txt" ? 6 : 7,
      isDirectory: false,
      isReparse: false,
      binary: false,
    }));
    mocks.openWorkspaceDocument.mockImplementation(async (relPath: string) =>
      relPath === "notes.txt" ? { ...notesFixture } : { ...secondFixture },
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    const notesRow = await screen.findByRole("treeitem", { name: "notes.txt" });
    const secondRow = screen.getByRole("treeitem", { name: "second.txt" });

    // Single click opens notes.txt.
    fireEvent.click(notesRow);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    expect(notesRow.getAttribute("aria-selected")).toBe("true");

    // Edit the buffer: it becomes dirty.
    const notesView = editorView();
    act(() => {
      notesView.dispatch({ changes: { from: 0, insert: "edited " } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    // Single click on another file switches immediately, without any discard
    // dialog; the dirty notes session stays in memory.
    fireEvent.click(secondRow);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("document-title").textContent).not.toContain("•");
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("second"));
    expect(mocks.openWorkspaceDocument.mock.calls.filter(([p]) => p === "notes.txt")).toHaveLength(1);
    expect(mocks.openWorkspaceDocument.mock.calls.filter(([p]) => p === "second.txt")).toHaveLength(1);
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(1);
    expect(secondRow.getAttribute("aria-selected")).toBe("true");

    // Clicking notes.txt again reactivates the same session: no backend open,
    // no duplicate editor, text and dirty state are intact.
    const notesAgain = screen.getByRole("treeitem", { name: "notes.txt" });
    fireEvent.click(notesAgain);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"));
    expect(screen.getByTestId("document-title").textContent).toContain("•");
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("edited hello"));
    expect(mocks.openWorkspaceDocument.mock.calls.filter(([p]) => p === "notes.txt")).toHaveLength(1);
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(1);
    expect(notesAgain.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("treeitem", { name: "second.txt" }).getAttribute("aria-selected")).toBe("false");
  });

  it("asks before opening large files and rejects binary files from the workspace", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    mocks.listWorkspace.mockResolvedValueOnce({
      entries: [
        { name: "big.txt", relPath: "big.txt", kind: "file" },
        { name: "data.bin", relPath: "data.bin", kind: "file" },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    const bigRow = await screen.findByRole("treeitem", { name: "big.txt" });

    mocks.statWorkspace.mockResolvedValueOnce({
      size: 6 * 1024 * 1024,
      isDirectory: false,
      isReparse: false,
      binary: false,
    });
    fireEvent.click(bigRow);
    const dialog = await screen.findByRole("dialog", { name: "Large file" });
    expect(dialog.textContent).toContain("big.txt");
    expect(dialog.textContent).toContain("6.0 MB");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mocks.openWorkspaceDocument).not.toHaveBeenCalled();
    await waitFor(() => {
      const fileActions = screen.getByRole("toolbar", { name: "File actions" });
      expect(
        (within(fileActions).getByRole("button", { name: "New File" }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });

    const binRow = screen.getByRole("treeitem", { name: "data.bin" });
    mocks.statWorkspace.mockResolvedValueOnce({
      size: 4,
      isDirectory: false,
      isReparse: false,
      binary: true,
    });
    fireEvent.click(binRow);
    const alert = await screen.findByText("The file is binary and cannot be opened as text.");
    expect(alert.closest(".toast")?.className).toContain("toast--error");
    expect(mocks.openWorkspaceDocument).not.toHaveBeenCalled();
  });
});

describe("App UI hotfix v0.3.3", () => {
  it("resizes the sidebar via its own separator, clamps width and keeps it across hide/show", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const aside = document.querySelector("#sidebar-panel") as HTMLElement;
    const separator = screen.getByRole("separator", { name: "Resize sidebar" });
    const editorArea = document.querySelector(".editor-area") as HTMLElement;
    expect(aside.tagName).toBe("ASIDE");
    expect(aside.getAttribute("aria-label")).toBe("Tool panel");
    expect(aside.style.width).toBe("260px");
    expect(separator.getAttribute("aria-controls")).toBe("sidebar-panel");
    expect(separator.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator.getAttribute("aria-valuemin")).toBe("200");
    expect(separator.getAttribute("aria-valuemax")).toBe("480");
    expect(separator.getAttribute("aria-valuenow")).toBe("260");
    // Dedicated grid item between the panel and the editor, never an overlay.
    expect(aside.nextElementSibling).toBe(separator);
    expect(separator.nextElementSibling).toBe(editorArea);
    expect(editorArea.classList.contains("editor-area")).toBe(true);

    // Drag right by 80px; body gets the resize guard class while dragging.
    expect(fireEvent.mouseDown(separator, { clientX: 260, button: 0 })).toBe(false);
    expect(document.body.classList.contains("side-panel-resizing")).toBe(true);
    fireEvent.mouseMove(window, { clientX: 340 });
    expect(aside.style.width).toBe("340px");
    expect(separator.getAttribute("aria-valuenow")).toBe("340");
    fireEvent.mouseUp(window);
    expect(document.body.classList.contains("side-panel-resizing")).toBe(false);
    expect(aside.style.width).toBe("340px");

    // Existing View menu command hides/shows the whole panel + separator and
    // the custom width survives the toggle. The panel stays mounted while
    // hidden so stateful tools (terminal PTY) keep running.
    clickViewToggle("Tool panel");
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).toBeNull();
    expect((document.querySelector("#sidebar-panel") as HTMLElement).hidden).toBe(true);
    expect(document.querySelector(".editor-area")).toBeTruthy();
    clickViewToggle("Tool panel");
    const restoredAside = document.querySelector("#sidebar-panel") as HTMLElement;
    expect(restoredAside.hidden).toBe(false);
    expect(restoredAside.style.width).toBe("340px");
    expect(screen.getByRole("separator", { name: "Resize sidebar" })).toBeTruthy();

    // Extreme drags cannot collapse the panel or push the editor out.
    const restoredSeparator = screen.getByRole("separator", { name: "Resize sidebar" });
    fireEvent.mouseDown(restoredSeparator, { clientX: 340, button: 0 });
    fireEvent.mouseMove(window, { clientX: 3000 });
    expect(restoredAside.style.width).toBe("480px");
    fireEvent.mouseUp(window);
    expect(restoredSeparator.getAttribute("aria-valuenow")).toBe("480");

    fireEvent.mouseDown(restoredSeparator, { clientX: 480, button: 0 });
    fireEvent.mouseMove(window, { clientX: -3000 });
    expect(restoredAside.style.width).toBe("200px");
    fireEvent.mouseUp(window);
    expect(restoredSeparator.getAttribute("aria-valuenow")).toBe("200");
  });

  it("moves every editor action into the File menu with localized labels and keyboard navigation", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    // The editor header and the removed toolbar contain no action buttons.
    expect(screen.queryByRole("toolbar", { name: "Main toolbar" })).toBeNull();
    const editorHeader = document.querySelector(".editor-header") as HTMLElement;
    expect(within(editorHeader).queryAllByRole("button")).toHaveLength(0);

    openFileMenu();
    const fileMenu = screen.getByRole("menu", { name: "File" });
    expect(within(fileMenu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "New File",
      "Open File…",
      "Save",
      "Save As…",
      "Import Settings…",
      "Export Settings…",
      "Settings…",
      "Reload",
      "Close document",
    ]);
    expect(within(fileMenu).getAllByRole("separator")).toHaveLength(3);

    // Opening focuses the first enabled command; arrow/End keys move through it.
    const first = within(fileMenu).getByRole("menuitem", { name: "New File" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(fileMenu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(within(fileMenu).getByRole("menuitem", { name: "Open File…" }));
    fireEvent.keyDown(fileMenu, { key: "End" });
    expect(document.activeElement).toBe(within(fileMenu).getByRole("menuitem", { name: "Close document" }));
    // Reload is present but disabled for an untitled buffer without a disk file.
    expect((within(fileMenu).getByRole("menuitem", { name: "Reload" }) as HTMLButtonElement).disabled).toBe(true);

    // Escape closes the menu and returns focus to its trigger.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "File" }));

    // Localized labels update together with the rest of the UI language.
    await switchLanguageViaSettings("ru");
    await screen.findByRole("heading", { name: "Проводник" });

    fireEvent.click(screen.getByRole("menuitem", { name: "Файл" }));
    const ruMenu = screen.getByRole("menu", { name: "Файл" });
    expect(within(ruMenu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Новый файл",
      "Открыть файл…",
      "Сохранить",
      "Сохранить как…",
      "Импорт настроек…",
      "Экспорт настроек…",
      "Настройки…",
      "Перечитать",
      "Закрыть документ",
    ]);
    expect(within(ruMenu).getAllByRole("separator")).toHaveLength(3);
    expect(
      (within(ruMenu).getByRole("menuitem", { name: "Перечитать" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });

    const ruSeparator = screen.getByRole("separator", { name: "Изменить ширину боковой панели" });
    expect(ruSeparator.getAttribute("title")).toBe(
      "Перетащите, чтобы изменить ширину. Двойной клик — сбросить.",
    );
  });
});

describe("App UI hotfix v0.3.3", () => {
  it("keeps editor commands only in the File menu and runs the existing handlers", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    // No duplicate primary editor actions remain outside the File menu.
    expect(screen.queryByRole("toolbar", { name: "Main toolbar" })).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "Document actions" })).toBeNull();
    const editorHeader = document.querySelector(".editor-header") as HTMLElement;
    expect(within(editorHeader).queryAllByRole("button")).toHaveLength(0);
    for (const name of ["Open File…", "Save", "Save As…", "Reload", "Close document"]) {
      expect(screen.queryByRole("button", { name }), name).toBeNull();
    }
    // Explorer still has its own separate "New File" workspace action.
    const explorerActions = screen.getByRole("toolbar", { name: "File actions" });
    expect(screen.getAllByRole("button", { name: "New File" })).toHaveLength(1);
    expect(within(explorerActions).getByRole("button", { name: "New File" })).toBeTruthy();

    // Untitled document: Reload is disabled, Save/Save As/Close are enabled.
    await expectFileActionState("Reload", true);
    await expectFileActionState("Save", false);
    await expectFileActionState("Save As…", false);
    await expectFileActionState("Close document", false);

    // Save on an untitled buffer still runs the existing Save As handler.
    mocks.saveDocumentAs.mockResolvedValueOnce(null);
    clickFileAction("Save");
    await waitFor(() => expect(mocks.saveDocumentAs).toHaveBeenCalledTimes(1));
    await expectFileActionState("Save", false);

    // Open File… still invokes the existing native picker handler.
    mocks.pickExternalFiles.mockResolvedValueOnce([]);
    clickFileAction("Open File…");
    await waitFor(() => expect(mocks.pickExternalFiles).toHaveBeenCalledTimes(1));
    await expectFileActionState("Open File…", false);

    // New File still creates a new untitled session and switches to it.
    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    clickFileAction("New File");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("Untitled 2"));
    await expectFileActionState("Close document", false);

    // Close document on a clean buffer empties the editor; no duplicate
    // New/Open buttons appear in the empty state, only menus remain.
    clickFileAction("Close document");
    expect(await screen.findByText("No document open")).toBeTruthy();
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-2");
    const editorArea = document.querySelector(".editor-area") as HTMLElement;
    expect(within(editorArea).queryAllByRole("button")).toHaveLength(0);
    for (const name of ["Save", "Save As…", "Reload", "Close document"]) {
      await expectFileActionState(name, true);
    }
    await expectFileActionState("New File", false);
    await expectFileActionState("Open File…", false);

    // The File menu has exactly one item per command when open.
    openFileMenu();
    const fileMenu = screen.getByRole("menu", { name: "File" });
    for (const name of ["New File", "Open File…", "Save", "Save As…", "Reload", "Close document"]) {
      expect(within(fileMenu).getAllByRole("menuitem", { name }), name).toHaveLength(1);
    }
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows the document name once and only a non-repeating directory hint", async () => {
    const readmeFixture: LoadedDocument_Serialize = {
      docId: "doc-readme",
      title: "README.md",
      displayPath: "README.md",
      kind: "workspace",
      text: "# readme\n",
      encoding: "utf8",
      eol: "lf",
      stamp: { ...stampFixture, fileId: "7777-0001", size: 9, sha256: "d".repeat(64) },
      readOnly: false,
    };
    const guideFixture: LoadedDocument_Serialize = {
      docId: "doc-guide",
      title: "guide.md",
      displayPath: "src/guide.md",
      kind: "workspace",
      text: "guide\n",
      encoding: "utf8",
      eol: "lf",
      stamp: { ...stampFixture, fileId: "7777-0002", size: 6, sha256: "e".repeat(64) },
      readOnly: false,
    };
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    mocks.listWorkspace.mockImplementation(async (relDir: string) => {
      if (relDir === "") {
        return {
          entries: [
            { name: "src", relPath: "src", kind: "dir" },
            { name: "README.md", relPath: "README.md", kind: "file" },
          ],
        };
      }
      if (relDir === "src") {
        return { entries: [{ name: "guide.md", relPath: "src/guide.md", kind: "file" }] };
      }
      return { entries: [] };
    });
    mocks.statWorkspace.mockImplementation(async (relPath: string) => ({
      size: relPath === "README.md" ? 9 : 6,
      isDirectory: false,
      isReparse: false,
      binary: false,
    }));
    mocks.openWorkspaceDocument.mockImplementation(async (relPath: string) =>
      relPath === "README.md" ? { ...readmeFixture } : { ...guideFixture },
    );

    await renderAppAndWait();
    await waitForInitialEditor();

    // Untitled: correct name once, no path element, metadata badges remain.
    const header = () => document.querySelector(".editor-document") as HTMLElement;
    expect(screen.getByTestId("document-title").textContent).toBe("Untitled 1");
    expect(screen.queryByTestId("document-path")).toBeNull();
    expect(header().textContent?.split("Untitled 1")).toHaveLength(2);
    expect(screen.getByText("UTF-8")).toBeTruthy();
    expect(screen.getByText("CRLF")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    const readmeRow = await screen.findByRole("treeitem", { name: "README.md" });
    fireEvent.click(readmeRow);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("README.md"));

    // Root workspace file: the name is shown once and no path repeats it.
    expect(screen.queryByTestId("document-path")).toBeNull();
    expect(header().textContent?.split("README.md")).toHaveLength(2);
    expect(screen.getByText("UTF-8")).toBeTruthy();
    expect(screen.getByText("LF")).toBeTruthy();

    // Nested file: only the parent folder is shown as path, never the file name.
    fireEvent.click(screen.getByRole("treeitem", { name: "src" }));
    const guideRow = await screen.findByRole("treeitem", { name: "guide.md" });
    fireEvent.click(guideRow);
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("guide.md"));
    expect(screen.getByTestId("document-path").textContent).toBe("src");
    expect(screen.getByTestId("document-path").textContent).not.toContain("guide.md");
    expect(header().textContent?.split("guide.md")).toHaveLength(2);

    // Dirty marker and metadata survive alongside the unique name/path.
    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "x" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));
    expect(header().textContent?.split("guide.md")).toHaveLength(2);
    expect(screen.getByText("UTF-8")).toBeTruthy();
    expect(screen.getByText("LF")).toBeTruthy();

    // Switching back updates title/path without stale values.
    fireEvent.click(screen.getByRole("treeitem", { name: "README.md" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("README.md"));
    expect(screen.queryByTestId("document-path")).toBeNull();
    expect(header().textContent).not.toContain("guide.md");
    expect(header().textContent?.split("README.md")).toHaveLength(2);
  });

  it("protects dirty workspace documents before closing the workspace from the Explorer", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openNotesFromExplorer();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "unsaved " } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    const closeFolder = screen.getByRole("button", { name: "Close Folder" });
    fireEvent.click(closeFolder);
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("notes.txt");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.closeWorkspace).not.toHaveBeenCalled();
    expect(screen.getByRole("tree", { name: "Workspace files" })).toBeTruthy();
    expect(screen.getByTestId("document-title").textContent).toContain("notes.txt");

    fireEvent.click(closeFolder);
    dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(mocks.closeWorkspace).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("No folder open")).toBeTruthy();
    expect(screen.queryByRole("tree", { name: "Workspace files" })).toBeNull();
    // Workspace sessions are closed; the pre-existing untitled session remains.
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("Untitled 1"));
    expect(screen.getByTestId("document-title").textContent).not.toContain("notes.txt");
    const actions = screen.getByRole("toolbar", { name: "File actions" });
    expect((within(actions).getByRole("button", { name: "Close Folder" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(actions).getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(actions).getByRole("button", { name: "Open Folder…" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps only global display and pane commands in the View menu and switches Tool Views from the rail", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    // The old toolbar stays removed; the vertical tool rail is the only Tool
    // Views switcher and the View menu no longer duplicates it.
    expect(document.querySelector(".toolbar")).toBeNull();
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    const railButton = (name: string) => within(rail).getByRole("button", { name });
    expect(railButton("Explorer").getAttribute("aria-pressed")).toBe("true");
    expect(railButton("Terminal").getAttribute("aria-pressed")).toBe("false");

    openViewMenu();
    const panelItem = () => screen.getByRole("menuitemcheckbox", { name: "Tool panel" });
    expect(panelItem().getAttribute("aria-checked")).toBe("true");
    const viewMenu = screen.getByRole("menu", { name: "View" });
    expect(within(viewMenu).getAllByRole("separator")).toHaveLength(1);
    expect(within(viewMenu).queryByRole("menuitemradio")).toBeNull();
    expect(within(viewMenu).queryByText("Tools")).toBeNull();
    expect(within(viewMenu).queryByText("Theme")).toBeNull();
    expect(within(viewMenu).queryByText("Language")).toBeNull();
    expect(within(viewMenu).queryByText("Vertical Tabs")).toBeNull();
    expect(within(viewMenu).getByText("Editor panes")).toBeTruthy();
    expect(within(viewMenu).getByRole("menuitem", { name: "Split Right" })).toBeTruthy();
    expect(within(viewMenu).getByRole("menuitem", { name: "Split Down" })).toBeTruthy();
    expect(within(viewMenu).getByRole("menuitem", { name: "Close Pane" })).toBeTruthy();

    // Hiding the tool panel closes the menu and hides the panel from the
    // accessibility tree while keeping tool state mounted.
    fireEvent.click(panelItem());
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Explorer" })).toBeNull();
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).toBeNull();
    expect(railButton("Explorer").getAttribute("aria-pressed")).toBe("false");
    openViewMenu();
    expect(panelItem().getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    clickViewToggle("Tool panel");
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    openViewMenu();
    expect(panelItem().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(panelItem());
    expect(screen.queryByRole("heading", { name: "Explorer" })).toBeNull();
    // Clicking the active rail tool reopens the collapsed panel.
    fireEvent.click(railButton("Explorer"));
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();

    // Selecting Terminal switches the single tool area and starts the PTY.
    fireEvent.click(railButton("Terminal"));
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(railButton("Terminal").getAttribute("aria-pressed")).toBe("true");
    expect(railButton("Explorer").getAttribute("aria-pressed")).toBe("false");
    const terminalPanel = document.querySelector(".terminal-panel") as HTMLElement;
    expect(within(terminalPanel).getByRole("button", { name: "Stop" })).toBeTruthy();
    expect(within(terminalPanel).queryByRole("button", { name: /hide/i })).toBeNull();
    openViewMenu();
    expect(panelItem().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(panelItem());
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
    openViewMenu();
    expect(panelItem().getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    clickViewToggle("Tool panel");
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(mocks.openTerminal).toHaveBeenCalledTimes(1);
  });

  it("anchors every dropdown to its trigger, flips/shifts at window bounds and survives resize and RU", async () => {
    type AnchorKey = "file" | "view" | "help";
    const makeRect = (left: number, top: number, width: number, height: number) =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const rects: Record<AnchorKey, { left: number; top: number; width: number; height: number }> = {
      file: { left: 60, top: 0, width: 40, height: 30 },
      view: { left: 140, top: 0, width: 40, height: 30 },
      help: { left: 220, top: 0, width: 40, height: 30 },
    };
    const menuSize = { width: 230, height: 180 };
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute("role") === "menu") {
          return makeRect(0, 0, menuSize.width, menuSize.height);
        }
        if (this.getAttribute("role") === "menuitem" && this.getAttribute("aria-haspopup") === "menu") {
          const label = (this.textContent ?? "").trim();
          const key: AnchorKey | null =
            label === "File" || label === "Файл"
              ? "file"
              : label === "View" || label === "Вид"
                ? "view"
                : label === "Help" || label === "Справка"
                  ? "help"
                  : null;
          if (key) return makeRect(rects[key].left, rects[key].top, rects[key].width, rects[key].height);
        }
        return makeRect(0, 0, 0, 0);
      });
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    const setViewport = (width: number, height: number) => {
      Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
      Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: height });
    };
    setViewport(1024, 768);

    try {
      await renderAppAndWait();
      await waitForInitialEditor();

      // Each top menu opens relative to its own trigger button.
      fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
      let menu = await screen.findByRole("menu", { name: "File" });
      expect(menu.style.position).toBe("fixed");
      expect(menu.style.left).toBe("60px");
      expect(menu.style.top).toBe("32px");
      expect(menu.style.visibility).toBe("visible");
      expect(menu.getAttribute("data-placement")).toBe("bottom");

      fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
      menu = await screen.findByRole("menu", { name: "View" });
      expect(menu.style.left).toBe("140px");
      expect(menu.style.top).toBe("32px");

      fireEvent.click(screen.getByRole("menuitem", { name: "Help" }));
      menu = await screen.findByRole("menu", { name: "Help" });
      expect(menu.style.left).toBe("220px");
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("menu")).toBeNull();

      // Clicking outside closes the dropdown.
      fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
      expect(await screen.findByRole("menu", { name: "File" })).toBeTruthy();
      fireEvent.mouseDown(document.body);
      expect(screen.queryByRole("menu")).toBeNull();

      // Near the right/bottom edges: shift left and flip above the trigger.
      rects.file = { left: 900, top: 700, width: 40, height: 30 };
      fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
      menu = await screen.findByRole("menu", { name: "File" });
      expect(menu.style.left).toBe(`${1024 - 4 - 230}px`);
      expect(menu.style.top).toBe(`${700 - 2 - 180}px`);
      expect(menu.getAttribute("data-placement")).toBe("top");

      // Window resize repositions the still-open menu inside the new viewport.
      rects.file = { left: 740, top: 500, width: 40, height: 30 };
      act(() => {
        setViewport(800, 600);
        fireEvent(window, new Event("resize"));
      });
      await waitFor(() => expect(menu.style.left).toBe(`${800 - 4 - 230}px`));
      expect(menu.style.top).toBe(`${500 - 2 - 180}px`);
      expect(menu.getAttribute("data-placement")).toBe("top");
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("menu")).toBeNull();

      // RU/EN labels keep the same anchor geometry. Switch language via Settings.
      act(() => {
        setViewport(1024, 768);
        rects.file = { left: 60, top: 0, width: 40, height: 30 };
      });
      fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Settings…" }));
      const settingsDialog = await screen.findByRole("dialog", { name: "Settings" });
      fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Language" }));
      fireEvent.change(within(settingsDialog).getByRole("combobox", { name: "Language" }), {
        target: { value: "ru" },
      });
      fireEvent.click(within(settingsDialog).getByRole("button", { name: "Save" }));
      await screen.findByRole("heading", { name: "Проводник" });

      fireEvent.click(screen.getByRole("menuitem", { name: "Файл" }));
      menu = await screen.findByRole("menu", { name: "Файл" });
      expect(menu.style.left).toBe("60px");
      expect(menu.style.top).toBe("32px");
      fireEvent.click(screen.getByRole("menuitem", { name: "Вид" }));
      menu = await screen.findByRole("menu", { name: "Вид" });
      expect(menu.style.left).toBe("140px");
      fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
      menu = await screen.findByRole("menu", { name: "Справка" });
      expect(menu.style.left).toBe("220px");
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("menu")).toBeNull();
    } finally {
      rectSpy.mockRestore();
      setViewport(originalWidth, originalHeight);
    }
  });
});

describe("App UI hotfix v0.3.3", () => {
  it("shows a minimalist vector cat logo in the menu bar and About dialog", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const brand = document.querySelector(".menubar__brand") as HTMLElement;
    expect(brand.getAttribute("aria-hidden")).toBe("true");
    expect(brand.textContent).toBe("cat#");
    const brandLogo = brand.querySelector("svg.menubar__brand-logo");
    expect(brandLogo).toBeTruthy();
    expect(brandLogo?.getAttribute("viewBox")).toBe("0 0 16 16");
    expect(brandLogo?.getAttribute("fill")).toBe("currentColor");
    expect(brandLogo?.getAttribute("stroke")).toBe("none");
    expect(brandLogo?.getAttribute("aria-hidden")).toBe("true");
    const logoPath = brandLogo?.querySelector("path")?.getAttribute("d");
    expect(logoPath).toBeTruthy();
    // The silhouette is inline vector art: no emoji, raster image or icon package.
    expect(brand.querySelector("img")).toBeNull();
    expect(brandLogo?.querySelector("image")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "About cat#" }));
    const dialog = screen.getByRole("dialog", { name: "About cat#" });
    const aboutLogo = dialog.querySelector("svg.about__logo");
    expect(aboutLogo?.getAttribute("viewBox")).toBe("0 0 16 16");
    expect(aboutLogo?.getAttribute("fill")).toBe("currentColor");
    expect(aboutLogo?.querySelector("path")?.getAttribute("d")).toBe(logoPath);
    expect(dialog.querySelector("img")).toBeNull();
    expect(within(dialog).getByText("cat#")).toBeTruthy();
    expect(dialog.textContent).toContain("Version v0.10.0");
    expect(dialog.querySelector("[data-autofocus]")).toBeTruthy();

    // Both instances inherit the accent color through currentColor, so they
    // follow the light/dark theme tokens without separate assets.
    const root = document.documentElement;
    root.dataset.theme = "dark";
    expect(brandLogo?.getAttribute("fill")).toBe("currentColor");
    expect(aboutLogo?.getAttribute("fill")).toBe("currentColor");
    root.dataset.theme = "light";
  });

  it("shows existing version info in Help next to About and no invented help entries", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    fireEvent.click(screen.getByRole("menuitem", { name: "Help" }));
    const helpMenu = screen.getByRole("menu", { name: "Help" });
    expect(within(helpMenu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "About cat#",
    ]);
    expect(within(helpMenu).getAllByRole("separator")).toHaveLength(1);
    const versionInfo = within(helpMenu).getByText("Version v0.10.0");
    expect(versionInfo.closest("button")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    // Localized Help keeps the same action plus existing version information.
    await switchLanguageViaSettings("ru");
    await screen.findByRole("heading", { name: "Проводник" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
    const ruHelp = screen.getByRole("menu", { name: "Справка" });
    expect(within(ruHelp).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "О программе cat#",
    ]);
    const ruVersion = within(ruHelp).getByText("Версия v0.10.0");
    expect(ruVersion.closest("button")).toBeNull();
  });

  it("uses the shared delayed custom tooltip for standard buttons instead of native title", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const openFolder = screen.getByRole("button", { name: "Open Folder…" });
    expect(openFolder.getAttribute("title")).toBeNull();
    expect(openFolder.getAttribute("aria-label")).toBe("Open Folder…");
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Hover: no immediate flash, then the themed tooltip appears after the shared delay.
    fireEvent.mouseEnter(openFolder);
    expect(screen.queryByRole("tooltip")).toBeNull();
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toBe("Open Folder…");
    expect(tooltip.className).toContain("tooltip");
    expect(openFolder.getAttribute("aria-describedby")).toBe(tooltip.id);
    fireEvent.mouseLeave(openFolder);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(openFolder.getAttribute("aria-describedby")).toBeNull();

    // Keyboard focus triggers the same tooltip; blur hides it.
    fireEvent.focus(openFolder);
    const focusTooltip = await screen.findByRole("tooltip");
    expect(focusTooltip.textContent).toBe("Open Folder…");
    fireEvent.blur(openFolder);
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Modal close buttons are standard buttons too and use the custom tooltip.
    fireEvent.click(screen.getByRole("menuitem", { name: "Help" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "About cat#" }));
    const dialog = screen.getByRole("dialog", { name: "About cat#" });
    const closeButton = dialog.querySelector(".modal__close") as HTMLButtonElement;
    expect(closeButton).toBeTruthy();
    expect(closeButton.getAttribute("title")).toBeNull();
    fireEvent.mouseEnter(closeButton);
    const closeTooltip = await screen.findByRole("tooltip");
    expect(closeTooltip.textContent).toBe("Close");
  });
});

describe("Stage 4 editor documents", () => {
  it("opens documents as tabs with dirty indicators, independent buffers, undo history and safe closing", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    expect(screen.getByRole("tablist", { name: "Open documents" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Untitled 1" }).getAttribute("aria-selected")).toBe("true");

    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("second"));

    let tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "Untitled 1",
      "notes.txt",
      "second.txt",
    ]);
    expect(screen.getByRole("tab", { name: "second.txt" }).getAttribute("aria-selected")).toBe("true");

    // Switch to notes by clicking its tab and type into its independent buffer.
    fireEvent.click(screen.getByRole("tab", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "note " } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toBe(
        "notes.txt — Unsaved changes",
      ),
    );
    expect(document.querySelector(".tab--dirty .tab__dirty")?.textContent).toBe("•");
    expect(screen.getByTestId("document-title").textContent).toContain("•");

    // Switching tabs preserves both buffers; reopening from Explorer only activates the tab.
    fireEvent.click(screen.getByRole("tab", { name: "second.txt" }));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("second"));
    expect(screen.getByTestId("document-title").textContent).not.toContain("•");
    fireEvent.click(screen.getByRole("tab", { name: /notes\.txt/ }));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("note hello"));
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(mocks.openWorkspaceDocument.mock.calls.filter(([rel]) => rel === "notes.txt")).toHaveLength(1);

    // Undo/redo history belongs to the tab, not the pane.
    clickEditAction("Undo");
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("hello\n"));
    await waitFor(() => expect(screen.getByRole("tab", { name: "notes.txt" }).getAttribute("aria-selected")).toBe("true"));
    clickEditAction("Redo");
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("note hello\n"));
    await waitFor(() => expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain("Unsaved changes"));
    clickEditAction("Undo");
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("hello\n"));

    // Hotfix v0.5.2: tabs are always horizontal; no vertical mode exists.
    const tabList = screen.getByRole("tablist", { name: "Open documents" });
    expect(tabList.getAttribute("aria-orientation")).toBe("horizontal");
    expect(tabList.className).not.toContain("vertical");
    openViewMenu();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Vertical Tabs" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    // Per-tab close removes only that document and updates the active tab.
    fireEvent.click(screen.getByRole("button", { name: "Close second.txt" }));
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-second.txt");
    expect(screen.getByTestId("document-title").textContent).toBe("notes.txt");

    fireEvent.click(screen.getByRole("button", { name: "Close notes.txt" }));
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(1));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-notes.txt");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 1"));
  });

  it("reorders tabs by drag-and-drop and switches tabs with the keyboard", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));

    const dragStore: Record<string, string> = {};
    const dataTransfer = {
      effectAllowed: "move",
      dropEffect: "move",
      setData(type: string, value: string) {
        dragStore[type] = value;
      },
      getData(type: string) {
        return dragStore[type] ?? "";
      },
    } as unknown as DataTransfer;
    const wrappers = [...document.querySelectorAll(".tab")] as HTMLElement[];
    expect(wrappers).toHaveLength(3);
    fireEvent.dragStart(wrappers[2] as HTMLElement, { dataTransfer });
    fireEvent.dragOver(wrappers[0] as HTMLElement, { dataTransfer });
    fireEvent.drop(wrappers[0] as HTMLElement, { dataTransfer });
    await waitFor(() =>
      expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
        "second.txt",
        "Untitled 1",
        "notes.txt",
      ]),
    );
    expect(screen.getByRole("tab", { name: "second.txt" }).getAttribute("aria-selected")).toBe("true");

    // Arrow keys activate the next tab and keep focus in the tablist.
    const secondTab = screen.getByRole("tab", { name: "second.txt" });
    secondTab.focus();
    fireEvent.keyDown(secondTab, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 1"));
    const untitledTab = screen.getByRole("tab", { name: "Untitled 1" });
    expect(untitledTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(untitledTab);
  });

  it("splits once, moves the active tab, blocks repeated splits, and closes a dirty pane only after confirmation", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("second"));

    // Split Right moves the active tab into a new pane; both panes render editors.
    clickViewAction("Split Right");
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(2);
    const activeAfterFirstSplit = document.querySelector('[data-active-pane="true"]') as HTMLElement;
    expect(within(activeAfterFirstSplit).getByRole("tab", { name: "second.txt" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("document-title").textContent).toBe("second.txt");
    expect(mocks.openWorkspaceDocument.mock.calls.filter(([rel]) => rel === "second.txt")).toHaveLength(1);

    // The split layout cannot be split again: no third pane is created.
    openViewMenu();
    expect((screen.getByRole("menuitem", { name: "Split Right" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("menuitem", { name: "Split Down" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/already split/i)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelectorAll(".editor-pane")).toHaveLength(2);
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getAllByRole("tab", { name: "second.txt" })).toHaveLength(1);

    // Clicking a tab in another pane makes that pane/document active.
    const firstPane = document.querySelectorAll(".editor-pane")[0] as HTMLElement;
    fireEvent.click(within(firstPane).getByRole("tab", { name: "Untitled 1" }));
    await waitFor(() => expect(firstPane.getAttribute("data-active-pane")).toBe("true"));
    expect(screen.getByTestId("document-title").textContent).toBe("Untitled 1");

    // Make the second pane's buffer dirty; Close Pane asks before discarding and Cancel keeps everything.
    const secondPane = document.querySelectorAll(".editor-pane")[1] as HTMLElement;
    fireEvent.click(within(secondPane).getByRole("tab", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    await waitFor(() => expect(secondPane.querySelector(".cm-content")?.textContent).toContain("second"));
    const secondView = EditorView.findFromDOM(
      secondPane.querySelector(".cm-editor") as HTMLElement,
    ) as EditorView;
    act(() => {
      secondView.dispatch({ changes: { from: 0, insert: "dirty " } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /second\.txt/ }).getAttribute("aria-label")).toContain(
        "Unsaved changes",
      ),
    );

    clickViewAction("Close Pane");
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("second.txt");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelectorAll(".editor-pane")).toHaveLength(2);
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-second.txt");

    clickViewAction("Close Pane");
    dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-second.txt");
    expect(screen.queryByRole("tab", { name: /second\.txt/ })).toBeNull();

    // The remaining single pane keeps the other documents; Close Pane is disabled.
    openViewMenu();
    expect((screen.getByRole("menuitem", { name: "Close Pane" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("tab", { name: "Untitled 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "notes.txt" })).toBeTruthy();
    expect(document.querySelectorAll(".cm-editor").length).toBeGreaterThanOrEqual(1);
  });

  it("detects languages, highlights syntax and stores manual overrides per tab", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "main.rs", text: "fn main() {\n    let value = 42;\n}\n" },
      { name: "app.cs", text: "public class App { }\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "main.rs" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("main.rs"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("fn main"));
    await waitFor(
      () => expect(document.querySelectorAll(".cm-content .cm-line span").length).toBeGreaterThan(1),
      { timeout: 8000 },
    );

    const languageSelect = () =>
      screen.getByRole("combobox", { name: "Document language" }) as HTMLSelectElement;
    expect(languageSelect().value).toBe("");
    const options = within(languageSelect()).getAllByRole("option");
    expect(options).toHaveLength(20);
    expect(options.map((option) => option.getAttribute("value"))).toEqual(
      expect.arrayContaining(["", "c", "cpp", "rust", "javascript", "typescript", "plaintext"]),
    );
    expect(within(languageSelect()).getByRole("option", { name: "Auto (Rust)" })).toBeTruthy();
    expect(within(languageSelect()).getByRole("option", { name: "C++" })).toBeTruthy();

    // Manual override is stored on the tab and survives switching to another tab.
    fireEvent.change(languageSelect(), { target: { value: "cpp" } });
    expect(languageSelect().value).toBe("cpp");
    fireEvent.click(screen.getByRole("tab", { name: "Untitled 1" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 1"));
    expect(languageSelect().value).toBe("");
    expect(within(languageSelect()).getByRole("option", { name: "Auto (Plain Text)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "main.rs" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("main.rs"));
    expect(languageSelect().value).toBe("cpp");

    // Another file is detected independently (C# -> C#) with its own auto label.
    fireEvent.click(screen.getByRole("treeitem", { name: "app.cs" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("app.cs"));
    expect(languageSelect().value).toBe("");
    expect(within(languageSelect()).getByRole("option", { name: "Auto (C#)" })).toBeTruthy();
  });

  it("runs localized in-document find/replace and formats through Edit with undo and safe errors", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "alpha beta alpha" } });
    });
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("alpha beta alpha"));

    clickEditAction("Find and Replace…");
    const findDialog = screen.getByRole("dialog", { name: "Find and Replace" });
    const searchInput = within(findDialog).getByRole("textbox", { name: "Find" });
    const replaceInput = within(findDialog).getByRole("textbox", { name: "Replace with" });
    fireEvent.change(searchInput, { target: { value: "alpha" } });
    expect(within(findDialog).getByRole("status").textContent).toBe("2 matches");
    fireEvent.change(replaceInput, { target: { value: "gamma" } });
    fireEvent.click(within(findDialog).getByRole("button", { name: "Replace All" }));
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("gamma beta gamma"));
    expect(within(findDialog).getByRole("button", { name: "Replace All" })).toBeTruthy();
    expect(within(findDialog).getByRole("button", { name: "Close" })).toBeTruthy();
    fireEvent.click(within(findDialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector(".cm-search")).toBeNull();

    await openWorkspaceFiles([
      { name: "main.rs", text: "fn main(){println!(\"ok\");}\n" },
      { name: "notes.txt", text: "plain text\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "main.rs" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("main.rs"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("fn main"));
    const original = "fn main(){println!(\"ok\");}\n";
    const formatted = "fn main() {\n    println!(\"ok\");\n}\n";
    mocks.formatDocument.mockResolvedValueOnce({ text: formatted, formatter: "rustfmt" });

    clickEditAction("Format Document");
    await waitFor(() => expect(mocks.formatDocument).toHaveBeenCalledTimes(1));
    expect(mocks.formatDocument).toHaveBeenCalledWith({
      docId: "doc-main.rs",
      text: original,
      languageId: "rust",
    });
    await waitFor(() => expect(editorView().state.doc.toString()).toBe(formatted));
    expect(await screen.findByText("Formatted with rustfmt")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    // Formatting is applied as a normal undoable transaction.
    clickEditAction("Undo");
    await waitFor(() => expect(editorView().state.doc.toString()).toBe(original));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).not.toContain("•"));

    // Unsupported language: Format Document is disabled and the buffer is untouched.
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    openEditMenu();
    expect((screen.getByRole("menuitem", { name: "Format Document" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });

    // Formatter failure is localized and never changes the buffer.
    fireEvent.click(screen.getByRole("tab", { name: "main.rs" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("main.rs"));
    await waitFor(() => expect(editorView().state.doc.toString()).toBe(original));
    mocks.formatDocument.mockRejectedValueOnce({
      code: "FORMATTER_NOT_FOUND",
      kind: "user",
      params: { formatter: "rustfmt" },
    });
    clickEditAction("Format Document");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "The rustfmt formatter is not installed or could not be found.",
    );
    expect(editorView().state.doc.toString()).toBe(original);
  });
});

describe("Hotfix v0.4.1 empty tabs", () => {
  it("closes a clean empty tab without confirmation and shows the empty state after the last tab", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const closeEmpty = screen.getByRole("button", { name: "Close Untitled 1" });
    expect(closeEmpty.getAttribute("aria-label")).toBe("Close Untitled 1");
    expect(closeEmpty.querySelector("svg")).toBeTruthy();
    expect(closeEmpty.getAttribute("title")).toBeNull();
    fireEvent.mouseEnter(closeEmpty);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Close Untitled 1");
    fireEvent.mouseLeave(closeEmpty);
    expect(screen.queryByRole("tooltip")).toBeNull();

    // A clean empty tab closes immediately: no discard dialog, backend session closed.
    fireEvent.click(closeEmpty);
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("No document open")).toBeTruthy();
    expect(document.querySelector(".editor-empty")).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");

    // Open a new empty tab and close it as the last tab of the pane.
    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    clickFileAction("New File");
    await waitFor(() => expect(screen.getByRole("tab", { name: "Untitled 2" })).toBeTruthy());
    await waitFor(() => expect(document.querySelector(".cm-editor")).toBeTruthy());
    expect(screen.getByTestId("document-title").textContent).toBe("Untitled 2");

    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 2" }));
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("No document open")).toBeTruthy();
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-2");
  });

  it("closes an empty tab next to filled tabs, activates a neighbour and preserves the other buffers", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));

    // New File replaces the pristine initial Untitled 1 and adds an empty tab next to notes.
    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    clickFileAction("New File");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 2"));
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "notes.txt",
      "Untitled 2",
    ]);

    // Open second.txt so the empty tab sits in the middle: [notes, empty, second].
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("second"));
    fireEvent.click(screen.getByRole("tab", { name: "Untitled 2" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 2"));
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "notes.txt",
      "Untitled 2",
      "second.txt",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 2" }));
    await waitFor(() =>
      expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
        "notes.txt",
        "second.txt",
      ]),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-2");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-notes.txt");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-second.txt");

    // The right neighbour becomes active and keeps its content; notes.txt is untouched.
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    expect(screen.getByRole("tab", { name: "second.txt" }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector(".cm-content")?.textContent).toContain("second");
    fireEvent.click(screen.getByRole("tab", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(1);
  });

  it("closes an empty tab in a split pane without touching the other pane", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([{ name: "notes.txt", text: "hello\n" }]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));

    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    clickFileAction("New File");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("Untitled 2"));

    // Split Right moves the empty tab into the new pane; notes.txt stays in the first pane.
    clickViewAction("Split Right");
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(2);
    const panes = [...document.querySelectorAll(".editor-pane")] as HTMLElement[];
    const emptyPane = panes.find((pane) => within(pane).queryByRole("tab", { name: "Untitled 2" }));
    expect(emptyPane).toBeTruthy();
    expect(within(emptyPane as HTMLElement).getByRole("tab", { name: "Untitled 2" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(within(emptyPane as HTMLElement).getByRole("button", { name: "Close Untitled 2" }));
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual(["notes.txt"]);
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-2");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-notes.txt");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    expect(document.querySelector(".cm-content")?.textContent).toContain("hello");
    expect(document.querySelectorAll(".cm-editor")).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "notes.txt" }).getAttribute("aria-selected")).toBe("true");
  });

  it("keeps discard confirmation for dirty tabs and only removes the accepted tab", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "dirty " } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain(
        "Unsaved changes",
      ),
    );
    // Dirty neighbour stays open while the active dirty tab is closed later.
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    fireEvent.click(screen.getByRole("tab", { name: /notes\.txt/ }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"));

    fireEvent.click(screen.getByRole("button", { name: "Close notes.txt" }));
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("notes.txt");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Discard" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector(".cm-content")?.textContent).toContain("dirty hello");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-notes.txt");

    fireEvent.click(screen.getByRole("button", { name: "Close notes.txt" }));
    dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() =>
      expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
        "Untitled 1",
        "second.txt",
      ]),
    );
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-notes.txt");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-second.txt");
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    expect(document.querySelector(".cm-content")?.textContent).toContain("second");
  });

  it("localizes the empty tab close tooltip and aria-label in Russian", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await switchLanguageViaSettings("ru");
    await screen.findByRole("heading", { name: "Проводник" });

    const closeButton = screen.getByRole("button", { name: "Закрыть Untitled 1" });
    fireEvent.mouseEnter(closeButton);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Закрыть Untitled 1");
    fireEvent.mouseLeave(closeButton);
    fireEvent.click(closeButton);
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(await screen.findByText("Документ не открыт")).toBeTruthy();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function bootstrapWithEmptyTab(): Bootstrap_Serialize {
  const boot = emptyBootstrap();
  boot.session.tabs = [
    {
      tabId: "tab-empty",
      docId: "doc-ghost",
      paneId: "pane-1",
      position: 0,
      active: true,
      languageOverride: null,
      draftId: null,
    },
  ];
  return boot;
}

describe("Hotfix v0.5.1 empty tab closing", () => {
  it("shows a tab without document/live session as Empty tab and closes it via x", async () => {
    mocks.getBootstrap.mockResolvedValueOnce(bootstrapWithEmptyTab());
    await renderAppAndWait();
    expect(await screen.findByRole("tab", { name: "Empty tab" })).toBeTruthy();
    const close = screen.getByRole("button", { name: "Close empty tab" });
    fireEvent.mouseEnter(close);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Close empty tab");
    fireEvent.mouseLeave(close);
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("No document open")).toBeTruthy();
  });

  it("enables File → Close document for an empty tab and closes it", async () => {
    mocks.getBootstrap.mockResolvedValueOnce(bootstrapWithEmptyTab());
    await renderAppAndWait();
    await screen.findByRole("tab", { name: "Empty tab" });
    await expectFileActionState("Close document", false);
    clickFileAction("Close document");
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("No document open")).toBeTruthy();
  });

  it("closes an empty tab without document while busy without disturbing the operation", async () => {
    const pending = deferred<DocSummary_Serialize>();
    mocks.createUntitledDocument.mockReturnValueOnce(pending.promise);
    mocks.getBootstrap.mockResolvedValueOnce(bootstrapWithEmptyTab());
    await renderAppAndWait();
    await screen.findByRole("tab", { name: "Empty tab" });
    clickFileAction("New File");
    await waitFor(() => expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Close empty tab" }));
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve({ ...untitledFixture, docId: "doc-untitled-2", title: "Untitled 2", displayPath: "Untitled 2" });
    });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Untitled 2" })).toBeTruthy());
  });

  it("closes a clean untitled tab while another operation is busy", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    const pending = deferred<DocSummary_Serialize>();
    mocks.createUntitledDocument.mockReturnValueOnce(pending.promise);
    clickFileAction("New File");
    await waitFor(() => expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    await waitFor(() => expect(screen.queryByRole("tab", { name: "Untitled 1" })).toBeNull());
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");
    await act(async () => {
      pending.resolve({ ...untitledFixture, docId: "doc-untitled-2", title: "Untitled 2", displayPath: "Untitled 2" });
    });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Untitled 2" })).toBeTruthy());
  });

  it("keeps Cancel/Discard for a dirty untitled tab", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "draft" } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /Untitled 1/ }).getAttribute("aria-label")).toContain(
        "Unsaved changes",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("tab", { name: /Untitled 1/ })).toBeTruthy();
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");
  });

  it("keeps the tab on backend close errors and allows retry; tolerates DOCUMENT_NOT_FOUND", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    mocks.closeDocument.mockRejectedValueOnce({
      code: "DOCUMENT_IO",
      kind: "system",
      params: {},
    });
    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Untitled 1" })).toBeTruthy();
    expect(screen.queryByText("No document open")).toBeNull();

    mocks.closeDocument.mockRejectedValueOnce({
      code: "DOCUMENT_NOT_FOUND",
      kind: "user",
      params: {},
    });
    fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(await screen.findByText("No document open")).toBeTruthy();
  });
});

describe("Hotfix v0.5.1 find and replace modal", () => {
  it("navigates, replaces one, keeps focus in the dialog, returns focus on close and supports undo", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "one two one" } });
    });
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("one two one"));
    clickEditAction("Find and Replace…");
    let dialog = screen.getByRole("dialog", { name: "Find and Replace" });
    const next = within(dialog).getByRole("button", { name: "Find Next" }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    const findInput = within(dialog).getByRole("textbox", { name: "Find" });
    const replaceInput = within(dialog).getByRole("textbox", { name: "Replace with" });
    fireEvent.change(findInput, { target: { value: "one" } });
    expect(within(dialog).getByRole("status").textContent).toBe("2 matches");
    fireEvent.click(next);
    expect(editorView().state.selection.main.from).toBe(0);
    expect(editorView().state.selection.main.to).toBe(3);
    fireEvent.click(next);
    expect(editorView().state.selection.main.from).toBe(8);
    expect(editorView().state.selection.main.to).toBe(11);
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Find Previous" }));
    expect(editorView().state.selection.main.from).toBe(0);
    fireEvent.change(replaceInput, { target: { value: "1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Replace" }));
    expect(editorView().state.doc.toString()).toBe("1 two one");
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: "f", ctrlKey: true });
    await waitFor(() => expect(screen.getAllByRole("dialog", { name: "Find and Replace" })).toHaveLength(1));
    dialog = screen.getByRole("dialog", { name: "Find and Replace" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement?.closest(".cm-editor")).toBeTruthy());
    clickEditAction("Undo");
    await waitFor(() => expect(editorView().state.doc.toString()).toBe("one two one"));

    // Invalid regex shows a localized error and disables actions.
    clickEditAction("Find and Replace…");
    dialog = screen.getByRole("dialog", { name: "Find and Replace" });
    const dialogFind = within(dialog).getByRole("textbox", { name: "Find" });
    fireEvent.change(dialogFind, { target: { value: "(" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Regular expression" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Invalid regular expression");
    expect((within(dialog).getByRole("button", { name: "Replace All" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables Find and Replace when no document is active", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    clickFileAction("Close document");
    await screen.findByText("No document open");
    openEditMenu();
    const item = screen.getByRole("menuitem", { name: "Find and Replace…" }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
  });
});

describe("Hotfix v0.5.1 split pane sizing", () => {
  it("drags, resizes by keyboard, resets on double click and persists the final ratio", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    // Splitting requires at least two eligible open tabs.
    await openWorkspaceFiles([{ name: "notes.txt", text: "hello\n" }]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    clickViewAction("Split Right");
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    const split = document.querySelector(".editor-split") as HTMLElement;
    expect(split).toBeTruthy();
    split.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1000,
        bottom: 600,
        width: 1000,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    const resizer = screen.getByRole("separator", { name: "Resize editor pane" });
    expect(resizer.getAttribute("aria-orientation")).toBe("vertical");
    expect(resizer.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.mouseDown(resizer, { clientX: 500, button: 0 });
    expect(document.body.classList.contains("split-pane-resizing")).toBe(true);
    fireEvent.mouseMove(window, { clientX: 650 });
    await waitFor(() => expect(resizer.getAttribute("aria-valuenow")).toBe("65"));
    fireEvent.mouseUp(window);
    expect(document.body.classList.contains("split-pane-resizing")).toBe(false);
    await waitFor(
      () => {
        const latest = mocks.sessionSave.mock.calls.at(-1)?.[0] as
          | Bootstrap_Serialize["session"]
          | undefined;
        expect(latest?.layout.type).toBe("split");
        if (latest?.layout.type === "split") {
          expect(latest.layout.ratio).toBeGreaterThan(0.6);
          expect(latest.layout.ratio).toBeLessThan(0.7);
        }
      },
      { timeout: 4000 },
    );

    resizer.focus();
    const before = Number(resizer.getAttribute("aria-valuenow"));
    fireEvent.keyDown(resizer, { key: "ArrowRight" });
    await waitFor(() =>
      expect(Number(resizer.getAttribute("aria-valuenow"))).toBeGreaterThan(before),
    );
    fireEvent.doubleClick(resizer);
    await waitFor(() => expect(resizer.getAttribute("aria-valuenow")).toBe("50"));
  });
});

describe("Hotfix v0.5.2 settings sections", () => {
  it("switches horizontal settings sections, preserves draft values and supports keyboard navigation", async () => {
    await renderAppAndWait();
    clickFileAction("Settings…");
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    const tablist = within(dialog).getByRole("tablist", { name: "Settings sections" });
    expect(tablist.className).toContain("settings-tabs");
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Language",
      "Appearance",
      "Editor",
      "Session & Recovery",
      "Terminal",
      "Git",
    ]);
    expect(within(dialog).getByRole("tab", { name: "Appearance" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.change(within(dialog).getByLabelText("Theme"), { target: { value: "dark" } });

    fireEvent.click(within(dialog).getByRole("tab", { name: "Editor" }));
    expect(within(dialog).getByLabelText("Font size")).toBeTruthy();
    expect(within(dialog).queryByLabelText("Theme")).toBeNull();
    expect(within(dialog).queryByText("Vertical tabs")).toBeNull();

    fireEvent.click(within(dialog).getByRole("tab", { name: "Appearance" }));
    expect((within(dialog).getByLabelText("Theme") as HTMLSelectElement).value).toBe("dark");

    const appearanceTab = within(dialog).getByRole("tab", { name: "Appearance" });
    appearanceTab.focus();
    fireEvent.keyDown(appearanceTab, { key: "ArrowRight" });
    expect(within(dialog).getByRole("tab", { name: "Editor" }).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(within(dialog).getByRole("tab", { name: "Editor" }));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "End" });
    expect(within(dialog).getByRole("tab", { name: "Git" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    expect(within(dialog).getByRole("tab", { name: "Language" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(within(dialog).getByRole("tab", { name: "Session & Recovery" }));
    expect(within(dialog).getByLabelText("Enable autosave")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Terminal" }));
    expect(within(dialog).getByLabelText("Shell")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Git" }));
    expect(within(dialog).getByLabelText("Git executable path")).toBeTruthy();
  });

  it("keeps tabs horizontal with a legacy vertical setting and restores session tabs", async () => {
    const legacySettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      tabs: { vertical: true },
    } as Settings;
    mocks.getSettings.mockResolvedValueOnce(legacySettings);
    const bootstrap = emptyBootstrap();
    bootstrap.session.tabs = [
      {
        tabId: "tab-notes",
        docId: "doc-notes",
        paneId: "pane-1",
        position: 0,
        active: true,
        languageOverride: null,
        draftId: null,
      },
    ];
    bootstrap.session.documents = [
      {
        docId: "doc-notes",
        title: "notes.txt",
        kind: "workspace",
        displayPath: "notes.txt",
        encoding: "utf8",
        eol: "lf",
        stamp: { ...stampFixture },
        readOnly: false,
        missing: false,
      },
    ];
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);
    mocks.loadDocument.mockResolvedValueOnce({ ...notesFixture });

    await renderAppAndWait();
    expect(await screen.findByRole("tab", { name: "notes.txt" })).toBeTruthy();
    const tablist = screen.getByRole("tablist", { name: "Open documents" });
    expect(tablist.className).not.toContain("vertical");
    expect(tablist.getAttribute("aria-orientation")).toBe("horizontal");
    openViewMenu();
    const viewMenu = screen.getByRole("menu", { name: "View" });
    expect(within(viewMenu).queryByRole("menuitemcheckbox", { name: "Vertical Tabs" })).toBeNull();
    expect(within(viewMenu).queryByText("Theme")).toBeNull();
    expect(within(viewMenu).queryByText("Language")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
  });
});

describe("Hotfix v0.5.2 empty editor close button", () => {
  it("closes an empty tab from the editor area with tooltip and hides without a tab", async () => {
    mocks.getBootstrap.mockResolvedValueOnce(bootstrapWithEmptyTab());
    await renderAppAndWait();
    await screen.findByRole("tab", { name: "Empty tab" });
    const close = screen.getByRole("button", { name: "Close empty tab in editor" });
    expect(close.closest(".editor-empty")).toBeTruthy();
    expect(close.getAttribute("aria-label")).toBe("Close empty tab in editor");
    fireEvent.mouseEnter(close);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Close empty tab in editor");
    fireEvent.mouseLeave(close);
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(screen.queryByRole("button", { name: "Close empty tab in editor" })).toBeNull();
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("No document open")).toBeTruthy();
  });

  it("is not shown for editors with open documents", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    expect(screen.queryByRole("button", { name: "Close empty tab in editor" })).toBeNull();
    expect(document.querySelector(".editor-empty__close")).toBeNull();
  });

  it("targets the corresponding placeholder tab in nested Split panes without touching other panes", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.session.layout = {
      type: "split",
      dir: "row",
      ratio: 0.5,
      a: { type: "pane", paneId: "pane-1" },
      b: {
        type: "split",
        dir: "column",
        ratio: 0.5,
        a: { type: "pane", paneId: "pane-2" },
        b: { type: "pane", paneId: "pane-3" },
      },
    };
    bootstrap.session.panes = [{ paneId: "pane-1" }, { paneId: "pane-2" }, { paneId: "pane-3" }];
    bootstrap.session.documents = [
      {
        docId: "doc-l1",
        title: "one.txt",
        kind: "workspace",
        displayPath: "one.txt",
        encoding: "utf8",
        eol: "lf",
        stamp: null,
        readOnly: false,
        missing: true,
      },
      {
        docId: "doc-l2",
        title: "two.txt",
        kind: "workspace",
        displayPath: "two.txt",
        encoding: "utf8",
        eol: "lf",
        stamp: null,
        readOnly: false,
        missing: true,
      },
    ];
    bootstrap.session.tabs = [
      { tabId: "tab-l1", docId: "doc-l1", paneId: "pane-1", position: 0, active: true, languageOverride: null, draftId: null },
      { tabId: "tab-e2", docId: "doc-g2", paneId: "pane-2", position: 0, active: true, languageOverride: null, draftId: null },
      { tabId: "tab-l2", docId: "doc-l2", paneId: "pane-3", position: 0, active: true, languageOverride: null, draftId: null },
    ];
    bootstrap.session.activePaneId = "pane-1";
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);

    await renderAppAndWait();
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(3));
    expect(screen.getAllByRole("button", { name: "Close empty tab in editor" })).toHaveLength(1);
    const pane2 = document.querySelector('[data-pane-id="pane-2"]') as HTMLElement;
    fireEvent.click(within(pane2).getByRole("button", { name: "Close empty tab in editor" }));
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    expect(document.querySelector('[data-pane-id="pane-2"]')).toBeNull();
    expect(document.querySelector('[data-pane-id="pane-1"]')).toBeTruthy();
    expect(document.querySelector('[data-pane-id="pane-3"]')).toBeTruthy();
    expect(screen.getByRole("tab", { name: /one\.txt/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /two\.txt/ })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Empty tab" })).toBeNull();
    expect(mocks.closeDocument).not.toHaveBeenCalled();
  });
});

describe("Stage 5 session and settings", () => {
  it("restores layout, tabs, panels, workspace and dirty drafts, then saves the session", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.workspace = { rootPath: "C:\\work\\demo" };
    bootstrap.session = {
      layout: {
        type: "split",
        dir: "row",
        ratio: 0.5,
        a: { type: "pane", paneId: "pane-1" },
        b: { type: "pane", paneId: "pane-2" },
      },
      panes: [{ paneId: "pane-1" }, { paneId: "pane-2" }],
      tabs: [
        {
          tabId: "tab-1",
          docId: "doc-notes",
          paneId: "pane-1",
          position: 0,
          active: true,
          languageOverride: "rust",
          draftId: null,
        },
        {
          tabId: "tab-2",
          docId: "doc-untitled-2",
          paneId: "pane-2",
          position: 0,
          active: true,
          languageOverride: null,
          draftId: "draft-u2",
        },
      ],
      sidebarVisible: true,
      terminalVisible: true,
      sidebarWidth: 360,
      activePaneId: "pane-2",
      activeTool: "terminal",
      toolStatesJson: "{\"search\":{\"query\":\"needle\",\"regex\":false,\"caseSensitive\":false,\"extensions\":\"\"}}",
      documents: [
        {
          docId: "doc-notes",
          title: "notes.txt",
          kind: "workspace",
          displayPath: "notes.txt",
          encoding: "utf8",
          eol: "lf",
          stamp: { ...stampFixture },
          readOnly: false,
          missing: false,
        },
        {
          docId: "doc-untitled-2",
          title: "Untitled 2",
          kind: "untitled",
          displayPath: "Untitled 2",
          encoding: "utf8",
          eol: "crlf",
          stamp: null,
          readOnly: false,
          missing: false,
        },
      ],
    };
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);
    mocks.listWorkspace.mockResolvedValueOnce({
      entries: [{ name: "notes.txt", relPath: "notes.txt", kind: "file" }],
    });
    mocks.loadDocument.mockResolvedValueOnce({ ...notesFixture });
    mocks.draftRead.mockResolvedValueOnce({
      base: null,
      generation: 2,
      snapshot: "recovered text",
      patches: [{ from: 14, to: 14, insert: "!" }],
      validThroughSeq: 1,
      truncated: false,
    });

    await renderAppAndWait();
    await waitFor(() =>
      expect(
        document.querySelector('[data-pane-id="pane-2"] .cm-content')?.textContent,
      ).toContain("recovered text!"),
    );
    expect(document.querySelectorAll("[data-pane-id]")).toHaveLength(2);
    expect(mocks.draftRead).toHaveBeenCalledWith("draft-u2");
    expect(mocks.loadDocument).toHaveBeenCalledWith("doc-notes");
    expect(screen.getByRole("tab", { name: /Untitled 2/ }).getAttribute("aria-label")).toContain(
      "Unsaved changes",
    );
    expect(screen.getByRole("tab", { name: "notes.txt" }).getAttribute("aria-label")).toBe(
      "notes.txt",
    );
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    const aside = document.querySelector("#sidebar-panel") as HTMLElement;
    await waitFor(() => expect(aside.style.width).toBe("360px"));

    await waitFor(() => expect(mocks.sessionSave).toHaveBeenCalled(), { timeout: 4000 });
    const snapshot = mocks.sessionSave.mock.calls.at(-1)?.[0] as Bootstrap_Serialize["session"];
    expect(snapshot.layout).toEqual({
      type: "split",
      dir: "row",
      ratio: 0.5,
      a: { type: "pane", paneId: "pane-1" },
      b: { type: "pane", paneId: "pane-2" },
    });
    expect(snapshot.activePaneId).toBe("pane-2");
    expect(snapshot.sidebarWidth).toBe(360);
    expect(snapshot.terminalVisible).toBe(true);
    expect(snapshot.activeTool).toBe("terminal");
    expect(JSON.parse(snapshot.toolStatesJson ?? "{}")).toMatchObject({
      search: { query: "needle" },
    });
    expect(snapshot.tabs.find((tab) => tab.docId === "doc-untitled-2")?.draftId).toBe("draft-u2");
    expect(snapshot.tabs.find((tab) => tab.docId === "doc-notes")?.languageOverride).toBe("rust");

    // The single tool area restored Terminal; switching to Explorer shows the
    // restored workspace tree without losing the terminal session.
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    fireEvent.click(within(rail).getByRole("button", { name: "Explorer" }));
    expect(await screen.findByRole("treeitem", { name: "notes.txt" })).toBeTruthy();
    expect(screen.getByText("demo")).toBeTruthy();
  });

  it("shows a settings warning and supports settings import/export and modal editing", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.settingsError = {
      code: "SETTINGS_INVALID",
      kind: "user",
      params: {},
    };
    bootstrap.settingsPath = "C:\\data\\config\\settings.json";
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);
    await renderAppAndWait();

    const warning = await screen.findByRole("dialog", { name: "Settings file problem" });
    expect(warning.textContent).toContain("The settings file is invalid.");
    expect(warning.textContent).toContain("C:\\data\\config\\settings.json");
    expect(warning.textContent).toContain("original file was not overwritten");
    const closeButtons = within(warning).getAllByRole("button", { name: "Close" });
    fireEvent.click(closeButtons[closeButtons.length - 1]!);
    expect(screen.queryByRole("dialog", { name: "Settings file problem" })).toBeNull();

    mocks.importSettings.mockResolvedValueOnce({
      ...DEFAULT_SETTINGS,
      interface: { language: "system", theme: "dark" },
    });
    clickFileAction("Import Settings…");
    await waitFor(() => expect(mocks.importSettings).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Settings imported.")).toBeTruthy();
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(mocks.saveSettings).not.toHaveBeenCalled();

    mocks.exportSettings.mockResolvedValueOnce("C:\\tmp\\settings-out.json");
    clickFileAction("Export Settings…");
    expect(await screen.findByText("Settings exported to C:\\tmp\\settings-out.json")).toBeTruthy();

    clickFileAction("Settings…");
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Session & Recovery" }));
    const autosave = within(dialog).getByLabelText("Enable autosave") as HTMLInputElement;
    expect(autosave.checked).toBe(false);
    fireEvent.click(autosave);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledTimes(1));
    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.interface.theme).toBe("dark");
    expect(saved.editor.autosave.enabled).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
    expect(await screen.findByText("Settings saved.")).toBeTruthy();
  });

  it("autosaves only saved dirty documents and pauses after a conflict", async () => {
    const settings: Settings = {
      ...structuredClone(DEFAULT_SETTINGS),
      editor: {
        ...structuredClone(DEFAULT_SETTINGS.editor),
        autosave: { enabled: true, intervalSeconds: 30 },
      },
    };
    mocks.getSettings.mockResolvedValue(settings);
    const bootstrap = emptyBootstrap();
    bootstrap.settings = settings as Settings_Serialize;
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);

    let autosaveTick: (() => void) | null = null;
    const realSetInterval = window.setInterval.bind(window);
    const intervalSpy = vi.spyOn(window, "setInterval").mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (timeout === 30_000 && typeof handler === "function") {
        autosaveTick = handler as () => void;
        return 4242 as unknown as number;
      }
      return realSetInterval(handler, timeout, ...args);
    }) as typeof window.setInterval);
    expect(intervalSpy).toBeTruthy();
    mocks.saveDocument.mockImplementation(async (req: Record<string, unknown>) => ({
      docId: req.docId,
      title: "notes.txt",
      displayPath: "notes.txt",
      kind: "workspace",
      encoding: "utf8",
      eol: "lf",
      stamp: { ...stampFixture, size: String(req.text).length },
      readOnly: false,
    }));

    await renderAppAndWait();
    await waitForInitialEditor();
    expect(autosaveTick).toBeTypeOf("function");
    const tick = async () => {
      await act(async () => {
        autosaveTick?.();
        await Promise.resolve();
      });
    };

    // Untitled dirty buffers are never autosaved to disk (draft journal only).
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "scratch" } });
    });
    await tick();
    expect(mocks.saveDocument).not.toHaveBeenCalled();
    expect(mocks.saveDocumentAs).not.toHaveBeenCalled();

    await openNotesFromExplorer();
    act(() => {
      const view = editorView();
      view.dispatch({ changes: { from: view.state.doc.length, insert: "world\n" } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain(
        "Unsaved changes",
      ),
    );
    await tick();
    await waitFor(() => expect(mocks.saveDocument).toHaveBeenCalledTimes(1));
    const firstSave = mocks.saveDocument.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(firstSave.docId).toBe("doc-notes");
    expect(firstSave.text).toBe("hello\nworld\n");
    expect(firstSave.force).toBe(false);
    expect(firstSave.draftId).toBe("draft-doc-notes");

    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).not.toContain(
        "Unsaved changes",
      ),
    );

    // A conflicting external change pauses autosave for that document.
    act(() => {
      const view = editorView();
      view.dispatch({ changes: { from: view.state.doc.length, insert: "!" } });
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain(
        "Unsaved changes",
      ),
    );
    mocks.saveDocument.mockRejectedValueOnce({
      code: "DOCUMENT_CHANGED_ON_DISK",
      kind: "user",
      params: {},
    });
    await tick();
    const alert = await screen.findByText(/Autosave paused for/);
    expect(alert.textContent).toContain("notes.txt");
    expect(mocks.saveDocument).toHaveBeenCalledTimes(2);

    await tick();
    await new Promise((resolve) => window.setTimeout(resolve, 20));
    expect(mocks.saveDocument).toHaveBeenCalledTimes(2);
  });

  it("flushes draft checkpoint and session state before acknowledging close", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await waitFor(() => expect(mocks.onCloseRequested).toHaveBeenCalledTimes(1));

    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "unsaved" } });
    });
    await waitFor(() => expect(mocks.draftBegin).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("Untitled 1"),
    );

    const handler = mocks.onCloseRequested.mock.calls[0]?.[0] as () => Promise<void>;
    await act(async () => {
      await handler();
    });
    await waitFor(() =>
      expect(mocks.draftCheckpoint).toHaveBeenCalledWith("draft-doc-untitled-1", 0, "unsaved"),
    );
    expect(mocks.sessionSave).toHaveBeenCalled();
    expect(mocks.acknowledgeClose).toHaveBeenCalledTimes(1);
  });
});

describe("Stage 6 project search", () => {
  it("opens the Search tool from the Tool Rail, streams results and jumps to the selected match", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    // Project search lives in Tool Views; Edit no longer duplicates it.
    openEditMenu();
    const editMenu = screen.getByRole("menu", { name: "Edit" });
    expect(within(editMenu).queryByRole("menuitem", { name: /Search/i })).toBeNull();
    expect(within(editMenu).queryByText(/Search in Project/i)).toBeNull();
    expect(within(editMenu).getByRole("menuitem", { name: "Find and Replace…" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    await openNotesFromExplorer();
    let emit: ((event: SearchEvent) => void) | undefined;
    mocks.startProjectSearch.mockImplementation(
      async (_request: unknown, handler: (event: SearchEvent) => void) => {
        emit = handler;
        return "search-ui-1";
      },
    );

    clickViewTool("Search");
    const panel = await screen.findByRole("region", { name: "Search in Project" });
    expect(screen.queryByRole("dialog", { name: "Search in Project" })).toBeNull();
    fireEvent.change(within(panel).getByLabelText("Search for"), {
      target: { value: "hello" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Search" }));

    await waitFor(() => expect(mocks.startProjectSearch).toHaveBeenCalledTimes(1));
    expect(mocks.startProjectSearch.mock.calls[0]?.[0]).toEqual({
      query: "hello",
      regex: false,
      caseSensitive: false,
      extensions: [],
    });
    const match = {
      relativePath: "notes.txt",
      lineNumber: 1,
      lineText: "hello",
      matchRanges: [{ start: 0, end: 5 }],
    };
    act(() => {
      emit?.({ type: "batch", matches: [match] });
      emit?.({
        type: "done",
        status: "completed",
        reason: null,
        totalMatches: 1,
        filesScanned: 1,
        skippedFiles: 0,
        truncated: false,
        elapsedMs: 1,
      });
    });

    const result = await within(panel).findByRole("button", {
      name: "Open notes.txt at line 1",
    });
    fireEvent.click(result);
    await waitFor(() => {
      const selection = editorView().state.selection.main;
      expect(selection.from).toBe(0);
      expect(selection.to).toBe(5);
    });
    // Search stays mounted as a tool view, preserving its results.
    expect(within(panel).getByRole("button", { name: "Open notes.txt at line 1" })).toBeTruthy();
  });
});

describe("Stage 7 terminal integration", () => {
  it("opens the terminal from View, keeps it across hide/show, and restarts/closes it", async () => {
    mocks.openTerminal
      .mockResolvedValueOnce({
        terminalId: "term-1",
        shell: "powershell",
        cwd: "C:\\work\\demo",
      })
      .mockResolvedValueOnce({
        terminalId: "term-2",
        shell: "cmd",
        cwd: "C:\\work\\demo",
      });
    const { unmount } = await renderAppAndWait();
    await waitForInitialEditor();

    clickViewTool("Terminal");
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(1));
    expect(mocks.openTerminal.mock.calls[0]?.[0]).toEqual({ cols: 80, rows: 24 });
    expect(await screen.findByText("Running")).toBeTruthy();
    const emulator = mocks.createXtermEmulator.mock.results.at(-1)?.value as {
      write: ReturnType<typeof vi.fn>;
      emitData: (data: string) => void;
    };
    const handlers = mocks.openTerminal.mock.calls[0]?.[1] as {
      onOutput: (bytes: Uint8Array) => void;
      onExit: (exit: { exitCode: number | null; error: null }) => void;
    };

    act(() => {
      handlers.onOutput(new TextEncoder().encode("привет"));
    });
    expect(Array.from(emulator.write.mock.calls[0]?.[0] as Uint8Array)).toEqual(
      Array.from(new TextEncoder().encode("привет")),
    );

    act(() => {
      emulator.emitData("echo hi\r");
    });
    await waitFor(() => expect(mocks.writeTerminal).toHaveBeenCalled());
    const call = mocks.writeTerminal.mock.calls[0];
    expect(call?.[0]).toBe("term-1");
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(call?.[1] as string), (char) => char.charCodeAt(0)),
    );
    expect(decoded).toBe("echo hi\r");

    // Hiding the panel or switching tools does not close the PTY session.
    clickViewToggle("Tool panel");
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(mocks.closeTerminal).not.toHaveBeenCalled();
    clickViewToggle("Tool panel");
    expect(screen.getByRole("heading", { name: "Terminal" })).toBeTruthy();
    expect(mocks.openTerminal).toHaveBeenCalledTimes(1);

    act(() => {
      handlers.onExit({ exitCode: 0, error: null });
    });
    expect(await screen.findByText("Exited with code 0")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New terminal" }));
    await waitFor(() => expect(mocks.openTerminal).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(screen.getByText("CMD")).toBeTruthy();

    unmount();
    await waitFor(() => expect(mocks.closeTerminal).toHaveBeenCalledWith("term-2"));
  });
});

describe("Stage 8-9 Tool Views + Git + Diff", () => {
  it("restores the active tool and saved view state, and keeps tool state while switching tabs", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.session.activeTool = "search";
    bootstrap.session.toolStatesJson = JSON.stringify({
      search: { query: "persisted", regex: true, caseSensitive: false, extensions: "ts" },
    });
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);

    await renderAppAndWait();
    await waitForInitialEditor();

    expect(screen.getByRole("region", { name: "Search in Project" })).toBeTruthy();
    const queryInput = screen.getByLabelText("Search for") as HTMLInputElement;
    expect(queryInput.value).toBe("persisted");
    expect((screen.getByLabelText("Regular expression") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("File extensions") as HTMLInputElement).value).toBe("ts");

    const rail = screen.getByRole("navigation", { name: "Tool views" });
    fireEvent.click(within(rail).getByRole("button", { name: "Explorer" }));
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Search in Project" })).toBeNull();

    fireEvent.click(within(rail).getByRole("button", { name: "Search" }));
    expect(screen.getByRole("region", { name: "Search in Project" })).toBeTruthy();
    expect((screen.getByLabelText("Search for") as HTMLInputElement).value).toBe("persisted");

    await waitFor(
      () =>
        expect(
          mocks.sessionSave.mock.calls.some((call) => {
            const snapshot = call[0] as {
              activeTool?: string;
              toolStatesJson?: string;
            };
            if (snapshot.activeTool !== "search") return false;
            const states = JSON.parse(snapshot.toolStatesJson ?? "{}") as {
              search?: { query?: string };
            };
            return states.search?.query === "persisted";
          }),
        ).toBe(true),
      { timeout: 3000 },
    );
  });

  it("opens a Git working diff in the Diff tool, persists the tool state and keeps Git selection on return", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.workspace = { rootPath: "C:\\work\\demo" };
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);
    mocks.probeGit.mockResolvedValue({
      available: true,
      version: "2.51.0",
      repoRoot: "C:\\work\\demo",
      branch: "main",
      reason: null,
    });
    mocks.getGitStatus.mockResolvedValue({
      branch: "main",
      upstream: null,
      detached: false,
      ahead: 0,
      behind: 0,
      files: [
        {
          path: "notes.txt",
          origPath: null,
          indexStatus: ".",
          worktreeStatus: "M",
          staged: false,
          unstaged: true,
          untracked: false,
          conflicted: false,
        },
      ],
    });
    mocks.getWorktreeDiff.mockResolvedValue({
      left: { label: "Index:notes.txt", text: "one\nold\n" },
      right: { label: "Working tree:notes.txt", text: "one\nnew\n" },
    });
    mocks.computeDiff.mockImplementation(async (req) => ({
      leftLabel: req.leftLabel,
      rightLabel: req.rightLabel,
      rows: [
        { kind: "equal", oldLine: 1, newLine: 1, oldText: "one", newText: null },
        { kind: "change", oldLine: 2, newLine: 2, oldText: "old", newText: "new" },
      ],
      stats: { additions: 1, deletions: 1, changes: 1, unchanged: 1 },
      large: false,
    }));

    const { container } = await renderAppAndWait();
    await waitForInitialEditor();
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    fireEvent.click(within(rail).getByRole("button", { name: "Git" }));
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    const fileRow = await screen.findByRole("button", { name: /notes\.txt/ });
    fireEvent.click(fileRow);
    expect(screen.getByLabelText("Selected file: notes.txt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Changes diff" }));

    await waitFor(() =>
      expect(mocks.getWorktreeDiff).toHaveBeenCalledWith("notes.txt", "working"),
    );
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalled());
    await waitFor(() => expect(container.querySelector(".diff-view")).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Diff" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Git" })).toBeNull();
    expect(container.querySelector(".diff-split")?.textContent).toContain("new");

    await waitFor(
      () =>
        expect(
          mocks.sessionSave.mock.calls.some((call) => {
            const snapshot = call[0] as {
              activeTool?: string;
              toolStatesJson?: string;
            };
            if (snapshot.activeTool !== "diff") return false;
            const states = JSON.parse(snapshot.toolStatesJson ?? "{}") as {
              diff?: { source?: { kind?: string; path?: string } };
              git?: { selectedPath?: string };
            };
            return (
              states.git?.selectedPath === "notes.txt" &&
              states.diff?.source?.kind === "git-worktree" &&
              states.diff?.source?.path === "notes.txt"
            );
          }),
        ).toBe(true),
      { timeout: 3000 },
    );

    // Returning to Git keeps the selected file without duplicating state.
    fireEvent.click(within(rail).getByRole("button", { name: "Git" }));
    expect(screen.getByRole("heading", { name: "Git" })).toBeTruthy();
    expect(screen.getByLabelText("Selected file: notes.txt")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Diff" })).toBeNull();
  });
});

describe("Stage 8-9+ Split View protection, Tool Views settings and new settings", () => {
  it("disables Split Right/Down until two live tabs exist, then blocks repeated splitting in both directions and re-enables after collapse", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const splitRight = () =>
      screen.getByRole("menuitem", { name: "Split Right" }) as HTMLButtonElement;
    const splitDown = () =>
      screen.getByRole("menuitem", { name: "Split Down" }) as HTMLButtonElement;
    const needsTabsHint = "Open at least two tabs to split the editor";
    const alreadySplitHint =
      "The editor is already split. Close a pane before splitting again.";

    // 1 tab, single pane: both split commands are blocked with the tabs hint.
    openViewMenu();
    expect(splitRight().disabled).toBe(true);
    expect(splitDown().disabled).toBe(true);
    expect(splitRight().getAttribute("title")).toBe(needsTabsHint);
    expect(splitDown().getAttribute("title")).toBe(needsTabsHint);
    expect(screen.getByText(needsTabsHint)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    // 3 live tabs, single pane: both directions are enabled.
    await openWorkspaceFiles([
      { name: "notes.txt", text: "hello\n" },
      { name: "second.txt", text: "second\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    fireEvent.click(screen.getByRole("treeitem", { name: "second.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("second.txt"));
    openViewMenu();
    expect(splitRight().disabled).toBe(false);
    expect(splitDown().disabled).toBe(false);
    expect(splitRight().getAttribute("title")).toBeNull();
    expect(screen.queryByText(needsTabsHint)).toBeNull();
    // Split Right creates two panes; even with 3 live tabs further splitting is blocked.
    fireEvent.click(splitRight());
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    openViewMenu();
    expect(splitRight().disabled).toBe(true);
    expect(splitDown().disabled).toBe(true);
    expect(splitRight().getAttribute("title")).toBe(alreadySplitHint);
    expect(splitDown().getAttribute("title")).toBe(alreadySplitHint);
    expect(screen.getByText(alreadySplitHint)).toBeTruthy();
    expect(screen.queryByText(needsTabsHint)).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    // Closing the moved tab in the second pane collapses back to one pane with
    // two live tabs left; splitting becomes available again for Split Down.
    const panes = [...document.querySelectorAll(".editor-pane")] as HTMLElement[];
    const secondPane = panes.find((pane) => within(pane).queryByRole("tab", { name: "second.txt" }));
    expect(secondPane).toBeTruthy();
    fireEvent.click(
      within(secondPane as HTMLElement).getByRole("button", { name: "Close second.txt" }),
    );
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    openViewMenu();
    expect(splitRight().disabled).toBe(false);
    expect(splitDown().disabled).toBe(false);
    expect(screen.queryByText(alreadySplitHint)).toBeNull();
    fireEvent.click(splitDown());
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    openViewMenu();
    expect(splitRight().disabled).toBe(true);
    expect(splitDown().disabled).toBe(true);
    expect(splitRight().getAttribute("title")).toBe(alreadySplitHint);
    expect(splitDown().getAttribute("title")).toBe(alreadySplitHint);
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("restores split and single-pane sessions with the correct split availability and RU/EN hints", async () => {
    const splitBootstrap = emptyBootstrap();
    splitBootstrap.session = {
      layout: {
        type: "split",
        dir: "row",
        ratio: 0.5,
        a: { type: "pane", paneId: "pane-1" },
        b: { type: "pane", paneId: "pane-2" },
      },
      panes: [{ paneId: "pane-1" }, { paneId: "pane-2" }],
      tabs: [
        { tabId: "t1", docId: "doc-a", paneId: "pane-1", position: 0, active: true, languageOverride: null, draftId: null },
        { tabId: "t2", docId: "doc-b", paneId: "pane-2", position: 0, active: true, languageOverride: null, draftId: null },
      ],
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "pane-1",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents: [
        {
          docId: "doc-a",
          title: "a.txt",
          kind: "workspace",
          displayPath: "a.txt",
          encoding: "utf8",
          eol: "lf",
          stamp: null,
          readOnly: false,
          missing: true,
        },
        {
          docId: "doc-b",
          title: "b.txt",
          kind: "workspace",
          displayPath: "b.txt",
          encoding: "utf8",
          eol: "lf",
          stamp: null,
          readOnly: false,
          missing: true,
        },
      ],
    };
    mocks.getBootstrap.mockResolvedValueOnce(splitBootstrap);
    const first = await renderAppAndWait();
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    openViewMenu();
    const splitRight = () =>
      screen.getByRole("menuitem", { name: "Split Right" }) as HTMLButtonElement;
    const splitDown = () =>
      screen.getByRole("menuitem", { name: "Split Down" }) as HTMLButtonElement;
    expect(splitRight().disabled).toBe(true);
    expect(splitDown().disabled).toBe(true);
    expect(screen.getByText(/already split/i)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    first.unmount();

    // A restored single pane with two live tabs allows splitting again.
    const singleBootstrap = emptyBootstrap();
    singleBootstrap.session = {
      ...singleBootstrap.session,
      tabs: [
        { tabId: "t1", docId: "doc-a", paneId: "pane-1", position: 0, active: true, languageOverride: null, draftId: null },
        { tabId: "t2", docId: "doc-b", paneId: "pane-1", position: 1, active: false, languageOverride: null, draftId: null },
      ],
      documents: splitBootstrap.session.documents,
    };
    mocks.getBootstrap.mockResolvedValueOnce(singleBootstrap);
    mocks.getSettings.mockClear();
    const second = await renderAppAndWait();
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    openViewMenu();
    expect(splitRight().disabled).toBe(false);
    expect(splitDown().disabled).toBe(false);
    fireEvent.keyDown(document, { key: "Escape" });
    second.unmount();

    // Russian locale shows the dedicated already-split hint in the View menu.
    const ruSettings = structuredClone(DEFAULT_SETTINGS);
    ruSettings.interface = { language: "ru", theme: "system" };
    const ruBootstrap = emptyBootstrap();
    ruBootstrap.settings = structuredClone(ruSettings) as Settings_Serialize;
    ruBootstrap.session = structuredClone(splitBootstrap.session);
    mocks.getSettings.mockClear();
    mocks.getSettings.mockResolvedValue(ruSettings);
    mocks.getBootstrap.mockResolvedValueOnce(ruBootstrap);
    await renderAppAndWait();
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Вид" }));
    const ruRight = screen.getByRole("menuitem", { name: "Разделить по вертикали" }) as HTMLButtonElement;
    const ruDown = screen.getByRole("menuitem", { name: "Разделить по горизонтали" }) as HTMLButtonElement;
    expect(ruRight.disabled).toBe(true);
    expect(ruDown.disabled).toBe(true);
    const ruHint = "Редактор уже разделён. Закройте область перед повторным разделением.";
    expect(ruRight.getAttribute("title")).toBe(ruHint);
    expect(ruDown.getAttribute("title")).toBe(ruHint);
    expect(screen.getByText(ruHint)).toBeTruthy();
    expect(screen.queryByText(/Open at least two tabs/)).toBeNull();
  });

  it("auto-collapses panes when closing a tab leaves fewer than two live tabs and keeps dirty buffers", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([{ name: "notes.txt", text: "hello\n" }]);
    fireEvent.click(screen.getByRole("treeitem", { name: "notes.txt" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toBe("notes.txt"));
    await waitFor(() => expect(document.querySelector(".cm-content")?.textContent).toContain("hello"));

    // Make the workspace buffer dirty before splitting.
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "dirty " } });
    });
    await waitFor(() => expect(editorView().state.doc.toString()).toContain("dirty "));

    clickViewAction("Split Right");
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(2));
    const firstPane = document.querySelector(".editor-pane") as HTMLElement;
    expect(within(firstPane).getByRole("tab", { name: "Untitled 1" })).toBeTruthy();

    // Closing the clean tab in the first pane removes the empty pane and
    // collapses back to one pane without discarding the dirty document.
    fireEvent.click(within(firstPane).getByRole("button", { name: "Close Untitled 1" }));
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");
    expect(mocks.closeDocument).not.toHaveBeenCalledWith("doc-notes.txt");
    expect(screen.getByTestId("document-title").textContent).toContain("notes.txt");
    expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain(
      "Unsaved changes",
    );
    expect(editorView().state.doc.toString()).toContain("dirty hello");
  });

  it("collapses a restored split with fewer than two live tabs while keeping placeholders and dirty drafts", async () => {
    const bootstrap = emptyBootstrap();
    bootstrap.session = {
      layout: {
        type: "split",
        dir: "row",
        ratio: 0.5,
        a: { type: "pane", paneId: "pane-1" },
        b: { type: "pane", paneId: "pane-2" },
      },
      panes: [{ paneId: "pane-1" }, { paneId: "pane-2" }],
      tabs: [
        {
          tabId: "tab-live",
          docId: "doc-notes",
          paneId: "pane-1",
          position: 0,
          active: true,
          languageOverride: null,
          draftId: "draft-notes",
        },
        {
          tabId: "tab-placeholder",
          docId: "doc-missing",
          paneId: "pane-2",
          position: 0,
          active: true,
          languageOverride: null,
          draftId: null,
        },
      ],
      sidebarVisible: true,
      terminalVisible: false,
      sidebarWidth: 260,
      activePaneId: "pane-1",
      activeTool: "explorer",
      toolStatesJson: "{}",
      documents: [
        {
          docId: "doc-notes",
          title: "notes.txt",
          kind: "workspace",
          displayPath: "notes.txt",
          encoding: "utf8",
          eol: "lf",
          stamp: { ...stampFixture },
          readOnly: false,
          missing: true,
        },
      ],
    };
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);
    mocks.draftRead.mockResolvedValueOnce({
      base: null,
      generation: 2,
      snapshot: "dirty keep",
      patches: [],
      validThroughSeq: 1,
      truncated: false,
    });

    await renderAppAndWait();
    await waitFor(() => expect(document.querySelectorAll(".editor-pane")).toHaveLength(1));
    expect(document.querySelectorAll(".cm-content")[0]?.textContent).toContain("dirty keep");
    expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-label")).toContain(
      "Unsaved changes",
    );
    expect(screen.getByRole("tab", { name: /notes\.txt/ }).getAttribute("aria-selected")).toBe(
      "true",
    );
    // The placeholder tab survives the normalization and no document is closed.
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getAllByRole("tab", { name: "Empty tab" })).toHaveLength(1);
    expect(mocks.closeDocument).not.toHaveBeenCalled();
  });

  it("ignores saved tool state, active tool and panel width when Tool Views settings disable them", async () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.toolViews = {
      rememberActiveTool: false,
      preserveState: false,
      preservePanelWidth: false,
    };
    const bootstrap = emptyBootstrap();
    bootstrap.settings = structuredClone(settings) as Settings_Serialize;
    bootstrap.workspace = { rootPath: "C:\\work\\demo" };
    bootstrap.session.activeTool = "search";
    bootstrap.session.toolStatesJson = JSON.stringify({
      search: { query: "persisted", regex: true, caseSensitive: false, extensions: "ts" },
    });
    bootstrap.session.sidebarWidth = 420;
    mocks.getSettings.mockResolvedValue(settings);
    mocks.getBootstrap.mockResolvedValueOnce(bootstrap);

    await renderAppAndWait();
    await waitForInitialEditor();
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Search in Project" })).toBeNull();
    const aside = document.querySelector("#sidebar-panel") as HTMLElement;
    await waitFor(() => expect(aside.style.width).toBe("260px"));

    // Switching the active tool still saves defaults instead of the ignored values.
    clickViewTool("Search");
    expect(screen.getByRole("region", { name: "Search in Project" })).toBeTruthy();
    const searchInput = screen.getByLabelText("Search for") as HTMLInputElement;
    expect(searchInput.value).toBe("");
    fireEvent.change(searchInput, { target: { value: "needle" } });
    await waitFor(
      () => {
        const snapshot = mocks.sessionSave.mock.calls.at(-1)?.[0] as
          | Bootstrap_Serialize["session"]
          | undefined;
        expect(snapshot?.activeTool).toBe("explorer");
        expect(snapshot?.toolStatesJson).toBe("{}");
        expect(snapshot?.sidebarWidth).toBe(260);
      },
      { timeout: 4000 },
    );
  });

  it("groups Diff, Tool Views, Terminal and Git settings in existing sections, saves and restores them", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    clickFileAction("Settings…");
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    const tabs = within(dialog).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Language",
      "Appearance",
      "Editor",
      "Session & Recovery",
      "Terminal",
      "Git",
    ]);

    fireEvent.click(within(dialog).getByRole("tab", { name: "Editor" }));
    expect(
      (within(dialog).getByLabelText(/^Default view mode/) as HTMLSelectElement).value,
    ).toBe("split");
    fireEvent.change(within(dialog).getByLabelText(/^Default view mode/), {
      target: { value: "unified" },
    });
    fireEvent.click(within(dialog).getByLabelText(/^Ignore whitespace by default/));
    fireEvent.click(within(dialog).getByLabelText(/^Synchronized scrolling/));
    fireEvent.click(within(dialog).getByLabelText(/^Show line numbers/));
    fireEvent.click(within(dialog).getByLabelText(/^Highlight inline changes/));
    fireEvent.click(within(dialog).getByLabelText(/^Auto-refresh comparison/));
    expect(
      (within(dialog).getByLabelText(/^Auto-refresh preview/) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (within(dialog).getByLabelText(/^Synchronize scroll position/) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (within(dialog).getByLabelText(/^Full-width preview/) as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (within(dialog).getByLabelText(/^Raw HTML in Markdown/) as HTMLSelectElement).value,
    ).toBe("escape");
    fireEvent.click(within(dialog).getByLabelText(/^Auto-refresh preview/));
    fireEvent.click(within(dialog).getByLabelText(/^Synchronize scroll position/));
    fireEvent.click(within(dialog).getByLabelText(/^Full-width preview/));
    fireEvent.click(within(dialog).getByLabelText(/^Wrap long code lines/));
    fireEvent.change(within(dialog).getByLabelText(/^Raw HTML in Markdown/), {
      target: { value: "strip" },
    });
    fireEvent.click(within(dialog).getByLabelText(/^Open local links inside cat#/));

    fireEvent.click(within(dialog).getByRole("tab", { name: "Session & Recovery" }));
    expect(
      (within(dialog).getByLabelText(/^Remember last tool/) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(within(dialog).getByLabelText(/^Remember last tool/));
    fireEvent.click(within(dialog).getByLabelText(/^Preserve tool state/));
    fireEvent.click(within(dialog).getByLabelText(/^Remember panel width/));

    fireEvent.click(within(dialog).getByRole("tab", { name: "Terminal" }));
    expect(
      (within(dialog).getByLabelText(/^Confirm stopping terminal/) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(within(dialog).getByLabelText(/^Auto-resize terminal/));
    fireEvent.click(within(dialog).getByLabelText(/^Show shell/));
    fireEvent.click(within(dialog).getByLabelText(/^Show working directory/));
    fireEvent.click(within(dialog).getByLabelText(/^Confirm stopping terminal/));

    fireEvent.click(within(dialog).getByRole("tab", { name: "Git" }));
    expect(
      (within(dialog).getByLabelText(/^Auto-refresh status/) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Refresh interval \(seconds\)/), {
      target: { value: "25" },
    });
    fireEvent.click(within(dialog).getByLabelText(/^Auto-refresh status/));
    fireEvent.click(within(dialog).getByLabelText(/^Show untracked files/));
    fireEvent.click(within(dialog).getByLabelText(/^Show branch details/));
    fireEvent.click(within(dialog).getByLabelText(/^Confirm destructive actions/));
    fireEvent.click(within(dialog).getByLabelText(/^Refresh after Git operations/));

    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledTimes(1));
    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.diff).toEqual({
      defaultViewMode: "unified",
      ignoreWhitespace: true,
      syncScroll: false,
      showLineNumbers: false,
      showIntraline: false,
      autoRefresh: false,
    });
    expect(saved.toolViews).toEqual({
      rememberActiveTool: false,
      preserveState: false,
      preservePanelWidth: false,
    });
    expect(saved.terminal).toEqual({
      shell: "powershell",
      workingDirectory: null,
      autoResize: false,
      showShell: false,
      showCwd: false,
      confirmStop: false,
    });
    expect(saved.git).toEqual({
      executablePath: null,
      autoRefresh: false,
      refreshIntervalSeconds: 25,
      showUntracked: false,
      showBranchDetails: false,
      confirmDestructive: false,
      autoRefreshAfterOperations: false,
    });
    expect(saved.markdown).toEqual({
      autoRefresh: false,
      syncScroll: false,
      fullWidth: true,
      wrapCodeBlocks: true,
      rawHtml: "strip",
      openLocalLinksInApp: false,
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
  });
});

describe("Stage 10 Markdown Preview", () => {
  it("opens Markdown Preview, follows unsaved edits, tabs and local links, and closes cleanly", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      {
        name: "README.md",
        text: "# Hello\n\nInitial **markdown** and [Notes](notes.txt).\n\n## Section\n\n![pic](missing.png)\n",
      },
      { name: "notes.txt", text: "plain notes\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "README.md" }));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("README.md"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("heading", { name: "Markdown Preview" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Hello" })).toBeTruthy();
    expect(document.querySelector(".markdown-preview__body strong")?.textContent).toBe("markdown");
    const rail = screen.getByRole("navigation", { name: "Tool views" });
    expect(within(rail).getByRole("button", { name: "Markdown Preview" }).getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".markdown-preview")?.hasAttribute("hidden")).toBe(false);
    expect(
      document.querySelector(
        'img[src="http://cat-asset.localhost/workspace/doc-README.md/missing.png"]',
      ),
    ).toBeTruthy();

    // Unsaved editor edits update the preview without saving.
    act(() => {
      const view = editorView();
      view.dispatch({ changes: { from: view.state.doc.length, insert: "\nunsaved **bold**\n" } });
    });
    await waitFor(() =>
      expect(document.querySelector(".markdown-preview__body")?.textContent).toContain("unsaved"),
    );

    // Local workspace link opens the target document in cat#; preview reports unsupported type.
    const preview = document.querySelector(".markdown-preview") as HTMLElement;
    fireEvent.click(within(preview).getByRole("link", { name: "Notes" }));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"),
    );
    expect(
      await within(preview as HTMLElement).findByText(/notes\.txt is not a Markdown file/),
    ).toBeTruthy();

    // Switching back to the Markdown tab restores the preview immediately.
    fireEvent.click(screen.getByRole("tab", { name: /README\.md/ }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Hello" })).toBeTruthy());

    // Closing the preview hides the tool and updates the editor/rail state.
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Markdown Preview" })).toBeNull());
    expect(within(rail).getByRole("button", { name: "Markdown Preview" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Hello" })).toBeTruthy();

    // Closing documents clears the preview to the no-document state.
    fireEvent.click(screen.getByRole("button", { name: "Close README.md" }));
    const dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Close notes.txt" }));
    await waitFor(() => expect(screen.queryByRole("tab", { name: /notes\.txt/ })).toBeNull());
    if (screen.queryByRole("button", { name: "Close Untitled 1" })) {
      fireEvent.click(screen.getByRole("button", { name: "Close Untitled 1" }));
    }
    await waitFor(() => expect(screen.queryByRole("tab")).toBeNull());
    expect(
      await screen.findByText("No document is open. Open a Markdown file to preview it."),
    ).toBeTruthy();
  });

  it("shows Markdown headings in the Outline tool, navigates the editor and saves activeTool=markdown", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([
      { name: "guide.md", text: "# First\n\nintro\n\n## Second\n\n### Привет\n" },
    ]);
    fireEvent.click(screen.getByRole("treeitem", { name: "guide.md" }));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("guide.md"),
    );

    const rail = screen.getByRole("navigation", { name: "Tool views" });
    fireEvent.click(within(rail).getByRole("button", { name: "Outline" }));
    expect(await screen.findByRole("navigation", { name: "Markdown headings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "First" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Second" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Привет" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    await waitFor(() => {
      const view = editorView();
      expect(view.state.selection.main.head).toBe(view.state.doc.toString().indexOf("## Second"));
    });

    // Outline updates after editing the document.
    act(() => {
      editorView().dispatch({ changes: { from: 0, insert: "# New Top\n\n" } });
    });
    expect(await screen.findByRole("button", { name: "New Top" })).toBeTruthy();

    // Opening Markdown Preview persists activeTool=markdown in the existing session envelope.
    fireEvent.click(within(rail).getByRole("button", { name: "Markdown Preview" }));
    expect(await screen.findByRole("heading", { level: 1, name: "New Top" })).toBeTruthy();
    await waitFor(
      () =>
        expect(
          mocks.sessionSave.mock.calls.some(
            (call) => (call[0] as { activeTool?: string }).activeTool === "markdown",
          ),
        ).toBe(true),
      { timeout: 4000 },
    );
  });

  it("localizes Markdown Preview, editor button and Outline in Russian", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();
    await openWorkspaceFiles([{ name: "README.md", text: "# Привет\n" }]);
    fireEvent.click(screen.getByRole("treeitem", { name: "README.md" }));
    await waitFor(() =>
      expect(screen.getByTestId("document-title").textContent).toContain("README.md"),
    );
    await switchLanguageViaSettings("ru");
    expect(await screen.findByRole("menuitem", { name: "Файл" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Предпросмотр" }));
    expect(
      await screen.findByRole("heading", { name: "Предпросмотр Markdown" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Привет" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Закрыть предпросмотр" }));
    const rail = screen.getByRole("navigation", { name: "Панели инструментов" });
    fireEvent.click(within(rail).getByRole("button", { name: "Структура" }));
    expect(await screen.findByRole("navigation", { name: "Заголовки Markdown" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Привет" })).toBeTruthy();
  });
});
