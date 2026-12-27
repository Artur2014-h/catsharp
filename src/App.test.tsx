import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type {
  AppInfo,
  DocSummary_Serialize,
  LoadedDocument_Serialize,
  SavedDocument,
  Settings,
} from "./bindings";
import { DEFAULT_SETTINGS } from "./stores/settings";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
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
  version: "0.3.1",
  identifier: "com.catsharp.desktop",
  settingsSchemaVersion: 1,
  dbSchemaVersion: 1,
};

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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockResolvedValue(structuredClone(DEFAULT_SETTINGS));
  mocks.saveSettings.mockImplementation(async (settings: Settings) => settings);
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

async function waitForInitialEditor() {
  await waitFor(() => expect(document.querySelector(".cm-editor")).toBeTruthy());
  await waitFor(() => expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(1));
  await screen.findByTestId("document-title");
}

function openViewMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
}

function openFileMenu() {
  fireEvent.click(screen.getByRole("menuitem", { name: "File" }));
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
  it("renders menu, toolbar, fixed panels, editor and status bar", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    expect(screen.getByRole("menubar", { name: "Application menu" })).toBeTruthy();
    expect(screen.getByRole("toolbar", { name: "Main toolbar" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Editor" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Terminal" })).toBeNull();
    expect(document.querySelector(".cm-editor")).toBeTruthy();
    expect(await screen.findByText("Version v0.3.1")).toBeTruthy();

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
    expect(screen.getByText("Папка не открыта")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Открыть папку…" })).toBeTruthy();
    expect(await screen.findByText("Версия v0.3.1")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ru");

    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.interface.language).toBe("ru");

    // New UI (About modal) uses the selected language too.
    fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "О программе cat#" }));
    const dialog = screen.getByRole("dialog", { name: "О программе cat#" });
    expect(dialog.textContent).toContain("Лёгкий текстовый редактор с возможностями минималистичной IDE.");
    expect(dialog.textContent).toContain("Версия v0.3.1");
    expect(dialog.querySelector("[data-autofocus]")).toBeTruthy();

    // Switch back to English and verify menus/status flip back.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Вид" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));
    expect(await screen.findByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "File" })).toBeTruthy();
    expect(await screen.findByText("Version v0.3.1")).toBeTruthy();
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
    expect(dialog.textContent).toContain("Version v0.3.1");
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
    expect(alert.textContent).toContain(
      "Settings could not be saved. The change will not persist after restart.",
    );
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
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog", { name: "File changed on disk" });
    expect(dialog.textContent).toContain("modified by another application");
    expect(mocks.saveDocument).toHaveBeenCalledTimes(1);
    const firstRequest = mocks.saveDocument.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(firstRequest).toMatchObject({
      docId: "doc-notes",
      text: "hello\nworld\n",
      force: false,
      draftId: null,
    });
    expect((firstRequest.expectedStamp as { fileId: string }).fileId).toBe(stampFixture.fileId);

    // Cancel writes nothing and keeps the dirty buffer.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.saveDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("document-title").textContent).toContain("•");
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false),
    );

    // Overwrite requires a second, explicit forced save.
    mocks.saveDocument.mockRejectedValueOnce({
      code: "DOCUMENT_CHANGED_ON_DISK",
      kind: "user",
      params: {},
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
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
    fireEvent.click(screen.getByRole("menuitem", { name: "New" }));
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

    fireEvent.click(screen.getByRole("button", { name: "Close document" }));
    let dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("Untitled 1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.closeDocument).not.toHaveBeenCalled();
    expect(screen.getByTestId("document-title").textContent).toContain("•");

    fireEvent.click(screen.getByRole("button", { name: "Close document" }));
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

describe("App UI hotfix v0.3.1", () => {
  it("resizes the sidebar via its own separator, clamps width and keeps it across hide/show", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const aside = document.querySelector("#sidebar-panel") as HTMLElement;
    const separator = screen.getByRole("separator", { name: "Resize sidebar" });
    const editorArea = document.querySelector(".editor-area") as HTMLElement;
    expect(aside.tagName).toBe("ASIDE");
    expect(aside.getAttribute("aria-label")).toBe("Explorer");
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

    // Existing toolbar command hides/shows the whole panel + separator and
    // the custom width survives the toggle.
    fireEvent.click(screen.getByRole("button", { name: "Hide sidebar" }));
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).toBeNull();
    expect(document.querySelector("#sidebar-panel")).toBeNull();
    expect(document.querySelector(".editor-area")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show sidebar" }));
    const restoredAside = document.querySelector("#sidebar-panel") as HTMLElement;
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

  it("renders compact editor actions as icon buttons with localized labels, tooltips and keyboard focus", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const actions = screen.getByRole("toolbar", { name: "Document actions" });
    for (const name of ["New File", "Open File…", "Save", "Save As…", "Close document"]) {
      const button = within(actions).getByRole("button", { name });
      expect(button.getAttribute("title")).toBe(name);
      expect(button.getAttribute("aria-label")).toBe(name);
      expect(button.querySelector("svg")).toBeTruthy();
      expect(button.textContent).toBe("");
      expect(button.getAttribute("type")).toBe("button");
      button.focus();
      expect(document.activeElement).toBe(button);
    }

    // Localized tooltips and accessibility labels switch with the UI language.
    openViewMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Русский" }));
    await screen.findByRole("heading", { name: "Проводник" });
    const ruActions = screen.getByRole("toolbar", { name: "Действия с документом" });
    for (const name of ["Новый файл", "Открыть файл…", "Сохранить", "Сохранить как…", "Закрыть документ"]) {
      const button = within(ruActions).getByRole("button", { name });
      expect(button.getAttribute("title")).toBe(name);
      expect(button.querySelector("svg")).toBeTruthy();
      expect(button.textContent).toBe("");
    }
    const ruSeparator = screen.getByRole("separator", { name: "Изменить ширину боковой панели" });
    expect(ruSeparator.getAttribute("title")).toBe(
      "Перетащите, чтобы изменить ширину. Двойной клик — сбросить.",
    );
  });
});
