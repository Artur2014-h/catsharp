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
  version: "0.3.0",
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
  fireEvent.click(row);
  fireEvent.doubleClick(row);
  await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("notes.txt"));
}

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
    expect(await screen.findByText("Version v0.3.0")).toBeTruthy();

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
    expect(await screen.findByText("Версия v0.3.0")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ru");

    const saved = mocks.saveSettings.mock.calls[0]?.[0] as Settings;
    expect(saved.interface.language).toBe("ru");

    // New UI (About modal) uses the selected language too.
    fireEvent.click(screen.getByRole("menuitem", { name: "Справка" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "О программе cat#" }));
    const dialog = screen.getByRole("dialog", { name: "О программе cat#" });
    expect(dialog.textContent).toContain("Лёгкий текстовый редактор с возможностями минималистичной IDE.");
    expect(dialog.textContent).toContain("Версия v0.3.0");
    expect(dialog.querySelector("[data-autofocus]")).toBeTruthy();

    // Switch back to English and verify menus/status flip back.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Вид" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));
    expect(await screen.findByRole("heading", { name: "Explorer" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "File" })).toBeTruthy();
    expect(await screen.findByText("Version v0.3.0")).toBeTruthy();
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
    expect(dialog.textContent).toContain("Version v0.3.0");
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
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");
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

  it("supports New from the File menu and asks before discarding unsaved edits", async () => {
    await renderAppAndWait();
    await waitForInitialEditor();

    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "draft" } });
    });
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("•"));

    openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "New" }));
    const dialog = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(dialog.textContent).toContain("Untitled 1");
    expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("document-title").textContent).toContain("Untitled 1");
    expect(mocks.createUntitledDocument).toHaveBeenCalledTimes(1);

    mocks.createUntitledDocument.mockResolvedValueOnce({
      ...untitledFixture,
      docId: "doc-untitled-2",
      title: "Untitled 2",
      displayPath: "Untitled 2",
    });
    openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "New" }));
    const confirm = await screen.findByRole("dialog", { name: "Unsaved changes" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.getByTestId("document-title").textContent).toContain("Untitled 2"));
    expect(mocks.closeDocument).toHaveBeenCalledWith("doc-untitled-1");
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
    fireEvent.doubleClick(bigRow);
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
    fireEvent.doubleClick(binRow);
    const alert = await screen.findByText("The file is binary and cannot be opened as text.");
    expect(alert.closest(".toast")?.className).toContain("toast--error");
    expect(mocks.openWorkspaceDocument).not.toHaveBeenCalled();
  });
});
