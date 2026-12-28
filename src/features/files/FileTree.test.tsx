import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import { DEFAULT_SETTINGS, SettingsProvider } from "../../stores/settings";
import { ToastProvider } from "../../components/Toast";
import { FileTree, type FileTreeProps } from "./FileTree";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  pickWorkspace: vi.fn(),
  closeWorkspace: vi.fn(),
  listWorkspace: vi.fn(),
  statWorkspace: vi.fn(),
  createWorkspaceEntry: vi.fn(),
  renameWorkspaceEntry: vi.fn(),
  copyWorkspaceEntry: vi.fn(),
  moveWorkspaceEntry: vi.fn(),
  deleteWorkspaceEntry: vi.fn(),
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));

vi.mock("../../services/files", () => ({
  pickWorkspace: mocks.pickWorkspace,
  closeWorkspace: mocks.closeWorkspace,
  listWorkspace: mocks.listWorkspace,
  statWorkspace: mocks.statWorkspace,
  createWorkspaceEntry: mocks.createWorkspaceEntry,
  renameWorkspaceEntry: mocks.renameWorkspaceEntry,
  copyWorkspaceEntry: mocks.copyWorkspaceEntry,
  moveWorkspaceEntry: mocks.moveWorkspaceEntry,
  deleteWorkspaceEntry: mocks.deleteWorkspaceEntry,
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

type Entry = { name: string; relPath: string; kind: "file" | "dir" | "reparse" };

let listings: Record<string, Entry[]>;

function entry(name: string, relPath: string, kind: Entry["kind"] = "file"): Entry {
  return { name, relPath, kind };
}

function renderTree(props: Partial<FileTreeProps> = {}) {
  return render(
    <SettingsProvider>
      <I18nProvider>
        <ToastProvider>
          <FileTree {...props} />
        </ToastProvider>
      </I18nProvider>
    </SettingsProvider>,
  );
}

async function openFolder(props: Partial<FileTreeProps> = {}) {
  mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
  const result = renderTree(props);
  fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
  await screen.findByRole("tree", { name: "Workspace files" });
  return result;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.saveSettings.mockImplementation(async (settings) => settings);
  mocks.pickWorkspace.mockResolvedValue(null);
  mocks.closeWorkspace.mockResolvedValue(undefined);
  listings = {};
  mocks.listWorkspace.mockImplementation(async (relDir: string) => ({
    entries: listings[relDir] ?? [],
  }));
  mocks.createWorkspaceEntry.mockReset();
  mocks.renameWorkspaceEntry.mockReset();
  mocks.copyWorkspaceEntry.mockReset();
  mocks.moveWorkspaceEntry.mockReset();
  mocks.deleteWorkspaceEntry.mockReset();
});

describe("FileTree workspace and lazy loading", () => {
  it("opens a folder, lists root lazily, distinguishes kinds and loads subfolders on demand", async () => {
    listings = {
      "": [
        entry("docs", "docs", "dir"),
        entry("readme.txt", "readme.txt"),
        entry("link", "link", "reparse"),
      ],
      docs: [entry("guide.md", "docs/guide.md"), entry("empty", "docs/empty", "dir")],
      "docs/empty": [],
    };
    const docsDeferred = deferred<{ entries: Entry[] }>();
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    mocks.listWorkspace.mockImplementation((relDir: string) => {
      if (relDir === "docs" && docsDeferred) {
        return docsDeferred.promise;
      }
      return Promise.resolve({ entries: listings[relDir] ?? [] });
    });

    renderTree();
    expect(screen.getByText("No folder open")).toBeTruthy();
    expect(screen.getByText("Open a folder to browse and edit its files.")).toBeTruthy();
    expect(mocks.listWorkspace).not.toHaveBeenCalled();

    // Explorer actions are one compact icon group in a stable order; the
    // workspace actions are disabled until a folder is open.
    const actions = screen.getByRole("toolbar", { name: "File actions" });
    const actionNames = () =>
      within(actions).getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    expect(actionNames()).toEqual([
      "Open Folder…",
      "Close Folder",
      "Refresh",
      "New File",
      "New Folder",
      "Open",
      "Rename",
      "Copy",
      "Move",
      "Delete",
    ]);
    expect((within(actions).getByRole("button", { name: "Open Folder…" }) as HTMLButtonElement).disabled).toBe(false);
    for (const name of ["Close Folder", "Refresh", "New File", "New Folder", "Open", "Rename", "Copy", "Move", "Delete"]) {
      expect((within(actions).getByRole("button", { name }) as HTMLButtonElement).disabled, name).toBe(true);
    }
    for (const button of within(actions).getAllByRole("button")) {
      const label = button.getAttribute("aria-label") ?? "";
      expect(button.getAttribute("title")).toBe(label);
      expect(button.querySelector("svg")).toBeTruthy();
      expect(button.textContent).toBe("");
      expect(button.getAttribute("type")).toBe("button");
    }

    fireEvent.click(within(actions).getByRole("button", { name: "Open Folder…" }));
    const tree = await screen.findByRole("tree", { name: "Workspace files" });
    expect(tree).toBeTruthy();
    expect(screen.getByText("demo")).toBeTruthy();
    // Only the root is read up front; child directories stay lazy.
    expect(mocks.listWorkspace).toHaveBeenCalledTimes(1);
    expect(mocks.listWorkspace).toHaveBeenCalledWith("");

    // All workspace actions live in the same group; no extra Refresh/Close
    // button remains in the workspace header.
    expect(actionNames()).toEqual([
      "Open Folder…",
      "Close Folder",
      "Refresh",
      "New File",
      "New Folder",
      "Open",
      "Rename",
      "Copy",
      "Move",
      "Delete",
    ]);
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Close Folder" })).toHaveLength(1);
    expect((within(actions).getByRole("button", { name: "Close Folder" }) as HTMLButtonElement).disabled).toBe(false);
    expect((within(actions).getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false);
    expect(within(actions).getByRole("button", { name: "Refresh" }).tabIndex).toBe(0);
    expect(screen.getAllByRole("button", { name: "Open Folder…" })).toHaveLength(1);
    expect(mocks.pickWorkspace).toHaveBeenCalledTimes(1);

    const docsRow = screen.getByRole("treeitem", { name: "docs" });
    const readmeRow = screen.getByRole("treeitem", { name: "readme.txt" });
    const linkRow = screen.getByRole("treeitem", { name: "link" });
    expect(docsRow.getAttribute("aria-level")).toBe("1");
    expect(docsRow.getAttribute("aria-expanded")).toBe("false");
    expect(readmeRow.getAttribute("aria-expanded")).toBeNull();
    expect(readmeRow.getAttribute("data-kind")).toBe("file");
    expect(linkRow.getAttribute("data-kind")).toBe("reparse");
    expect(linkRow.textContent).toContain("Link (not supported)");

    // Expanding the folder shows a loading state while the listing is pending.
    fireEvent.click(docsRow);
    expect(mocks.listWorkspace).toHaveBeenCalledWith("docs");
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(docsRow.getAttribute("aria-expanded")).toBe("true");

    await act(async () => {
      docsDeferred.resolve({ entries: listings.docs ?? [] });
    });
    const guideRow = await screen.findByRole("treeitem", { name: "guide.md" });
    expect(guideRow.getAttribute("aria-level")).toBe("2");
    expect(screen.queryByText("Loading…")).toBeNull();

    // Empty directories have an explicit state.
    fireEvent.click(screen.getByRole("treeitem", { name: "empty" }));
    expect(await screen.findByText("This folder is empty")).toBeTruthy();
    expect(mocks.listWorkspace).toHaveBeenCalledWith("docs/empty");

    // Collapsing hides children; cached data is reused on re-expand.
    fireEvent.click(screen.getByRole("treeitem", { name: "docs" }));
    expect(screen.queryByRole("treeitem", { name: "guide.md" })).toBeNull();
    const callsBefore = mocks.listWorkspace.mock.calls.length;
    fireEvent.click(screen.getByRole("treeitem", { name: "docs" }));
    expect(await screen.findByRole("treeitem", { name: "guide.md" })).toBeTruthy();
    expect(mocks.listWorkspace.mock.calls.length).toBe(callsBefore);
  });

  it("shows an error state with Retry for a failed listing and opens files on a single click", async () => {
    listings = {
      "": [entry("docs", "docs", "dir"), entry("readme.txt", "readme.txt")],
      docs: [entry("guide.md", "docs/guide.md")],
    };
    const onOpenFile = vi.fn();
    let failDocs = true;
    mocks.listWorkspace.mockImplementation(async (relDir: string) => {
      if (relDir === "docs" && failDocs) {
        failDocs = false;
        throw { code: "ACCESS_DENIED", kind: "user", params: {} };
      }
      return { entries: listings[relDir] ?? [] };
    });

    await openFolder({ onOpenFile });
    fireEvent.click(screen.getByRole("treeitem", { name: "docs" }));
    const alert = await screen.findByText("Access was denied.");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("treeitem", { name: "guide.md" })).toBeTruthy();
    expect(screen.queryByText("Access was denied.")).toBeNull();

    const readme = screen.getByRole("treeitem", { name: "readme.txt" });
    fireEvent.click(readme);
    expect(readme.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(readme);
    // A single click opens a file immediately (no double click required).
    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onOpenFile).toHaveBeenCalledWith("readme.txt");
    // The explicit Open toolbar action remains available for keyboard users.
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpenFile).toHaveBeenCalledTimes(2);
  });

  it("closes the workspace and restores the empty state", async () => {
    const onWorkspaceClosed = vi.fn();
    listings = { "": [entry("readme.txt", "readme.txt")] };
    await openFolder({ onWorkspaceClosed });

    fireEvent.click(screen.getByRole("button", { name: "Close Folder" }));
    await waitFor(() => expect(mocks.closeWorkspace).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("No folder open")).toBeTruthy();
    expect(onWorkspaceClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("tree", { name: "Workspace files" })).toBeNull();
    const actions = screen.getByRole("toolbar", { name: "File actions" });
    expect((within(actions).getByRole("button", { name: "Close Folder" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(actions).getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks document protection before closing or switching the workspace", async () => {
    listings = { "": [entry("readme.txt", "readme.txt")] };
    const onBeforeWorkspaceClose = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onWorkspaceClosed = vi.fn();
    const onWorkspaceReplaced = vi.fn();
    await openFolder({ onBeforeWorkspaceClose, onWorkspaceClosed, onWorkspaceReplaced });

    // Cancelled protection: workspace stays open and workspace_close is not called.
    fireEvent.click(screen.getByRole("button", { name: "Close Folder" }));
    await waitFor(() => expect(onBeforeWorkspaceClose).toHaveBeenCalledTimes(1));
    expect(mocks.closeWorkspace).not.toHaveBeenCalled();
    expect(screen.getByRole("tree", { name: "Workspace files" })).toBeTruthy();

    // Confirmed protection: the existing workspace_close command runs and the
    // tree returns to its empty state.
    fireEvent.click(screen.getByRole("button", { name: "Close Folder" }));
    await waitFor(() => expect(mocks.closeWorkspace).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("No folder open")).toBeTruthy();
    expect(onWorkspaceClosed).toHaveBeenCalledTimes(1);
    expect(onWorkspaceReplaced).not.toHaveBeenCalled();

    // Reopen a folder, then switch to another one: the same protection hook
    // runs before pick_workspace, and a successful switch notifies the store
    // that the old workspace was replaced.
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    await screen.findByRole("tree", { name: "Workspace files" });
    expect(onBeforeWorkspaceClose).toHaveBeenCalledTimes(2);

    onBeforeWorkspaceClose.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    await waitFor(() => expect(onBeforeWorkspaceClose).toHaveBeenCalledTimes(3));
    expect(mocks.pickWorkspace).toHaveBeenCalledTimes(2);

    onBeforeWorkspaceClose.mockResolvedValueOnce(true);
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\other" });
    fireEvent.click(screen.getByRole("button", { name: "Open Folder…" }));
    await waitFor(() => expect(mocks.pickWorkspace).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("other")).toBeTruthy();
    expect(onWorkspaceReplaced).toHaveBeenCalledTimes(1);
  });
});

describe("FileTree keyboard and ARIA navigation", () => {
  it("supports roving focus, expand/collapse and Enter to open", async () => {
    listings = {
      "": [
        entry("docs", "docs", "dir"),
        entry("readme.txt", "readme.txt"),
        entry("z.txt", "z.txt"),
      ],
      docs: [entry("a.txt", "docs/a.txt"), entry("b.txt", "docs/b.txt")],
    };
    const onOpenFile = vi.fn();
    await openFolder({ onOpenFile });

    const docs = screen.getByRole("treeitem", { name: "docs" });
    docs.focus();
    expect(document.activeElement).toBe(docs);
    expect(docs.getAttribute("tabindex")).toBe("0");
    expect(screen.getByRole("treeitem", { name: "readme.txt" }).getAttribute("tabindex")).toBe("-1");

    // ArrowRight expands and loads; a second ArrowRight enters the first child.
    fireEvent.keyDown(docs, { key: "ArrowRight" });
    const a = await screen.findByRole("treeitem", { name: "a.txt" });
    expect(docs.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(docs, { key: "ArrowRight" });
    expect(document.activeElement).toBe(a);

    fireEvent.keyDown(a, { key: "ArrowDown" });
    const b = screen.getByRole("treeitem", { name: "b.txt" });
    expect(document.activeElement).toBe(b);
    expect(b.getAttribute("aria-selected")).toBe("true");

    // ArrowLeft moves to the parent directory, then collapses it.
    fireEvent.keyDown(b, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(docs);
    fireEvent.keyDown(docs, { key: "ArrowLeft" });
    expect(docs.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("treeitem", { name: "a.txt" })).toBeNull();

    fireEvent.keyDown(docs, { key: "ArrowDown" });
    const readme = screen.getByRole("treeitem", { name: "readme.txt" });
    expect(document.activeElement).toBe(readme);
    fireEvent.keyDown(readme, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("treeitem", { name: "z.txt" }));
    fireEvent.keyDown(screen.getByRole("treeitem", { name: "z.txt" }), { key: "Home" });
    expect(document.activeElement).toBe(docs);

    fireEvent.keyDown(docs, { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("treeitem", { name: "readme.txt" }), { key: "Enter" });
    expect(onOpenFile).toHaveBeenCalledWith("readme.txt");

    // F2 opens rename, Delete opens confirmation; Escape closes without action.
    fireEvent.keyDown(screen.getByRole("treeitem", { name: "readme.txt" }), { key: "F2" });
    let dialog = await screen.findByRole("dialog", { name: "Rename" });
    expect((within(dialog).getByLabelText("New name") as HTMLInputElement).value).toBe("readme.txt");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.keyDown(screen.getByRole("treeitem", { name: "readme.txt" }), { key: "Delete" });
    dialog = await screen.findByRole("dialog", { name: "Delete" });
    expect(within(dialog).getByText("Move “readme.txt” to the Recycle Bin?")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.deleteWorkspaceEntry).not.toHaveBeenCalled();
  });
});

describe("FileTree operations", () => {
  it("creates files and folders in the selected directory and keeps modal errors inline", async () => {
    listings = { "": [], docs: [] };
    await openFolder();
    expect(screen.getByText("This folder is empty")).toBeTruthy();

    // Duplicate error keeps the dialog open with a localized error.
    mocks.createWorkspaceEntry.mockRejectedValueOnce({
      code: "ALREADY_EXISTS",
      kind: "user",
      params: {},
    });
    fireEvent.click(screen.getByRole("button", { name: "New File" }));
    const dialog = await screen.findByRole("dialog", { name: "New file" });
    const input = within(dialog).getByLabelText("Name");
    fireEvent.change(input, { target: { value: "notes.txt" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    const inlineError = await within(dialog).findByRole("alert");
    expect(inlineError.textContent).toBe("An item with this name already exists.");
    expect(mocks.createWorkspaceEntry).toHaveBeenCalledWith("", "notes.txt", "file");
    expect(screen.getByRole("dialog", { name: "New file" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Successful creation refreshes the parent directory and selects the entry.
    mocks.createWorkspaceEntry.mockImplementation(async (parentRel: string, name: string, kind: "file" | "dir") => {
      const relPath = parentRel ? `${parentRel}/${name}` : name;
      const created = { name, relPath, kind };
      listings[parentRel] = [...(listings[parentRel] ?? []), created];
      if (kind === "dir") listings[relPath] = [];
      return created;
    });
    fireEvent.click(screen.getByRole("button", { name: "New File" }));
    const createDialog = await screen.findByRole("dialog", { name: "New file" });
    fireEvent.change(within(createDialog).getByLabelText("Name"), {
      target: { value: "notes.txt" },
    });
    const callsBefore = mocks.listWorkspace.mock.calls.length;
    fireEvent.click(within(createDialog).getByRole("button", { name: "Create" }));
    const notesRow = await screen.findByRole("treeitem", { name: "notes.txt" });
    expect(notesRow.getAttribute("data-kind")).toBe("file");
    expect(notesRow.getAttribute("aria-selected")).toBe("true");
    expect(mocks.listWorkspace.mock.calls.length).toBe(callsBefore + 1);
    expect(mocks.listWorkspace).toHaveBeenLastCalledWith("");
    expect(screen.getByText("Created “notes.txt”")).toBeTruthy();

    // Creating a folder inside the selected directory uses its relPath as parent.
    fireEvent.click(screen.getByRole("button", { name: "New Folder" }));
    const folderDialog = await screen.findByRole("dialog", { name: "New folder" });
    fireEvent.change(within(folderDialog).getByLabelText("Name"), { target: { value: "sub" } });
    fireEvent.keyDown(within(folderDialog).getByLabelText("Name"), { key: "Enter" });
    // notes.txt is a file, so its parent is the workspace root.
    await waitFor(() => expect(mocks.createWorkspaceEntry).toHaveBeenLastCalledWith("", "sub", "dir"));
    const subRow = await screen.findByRole("treeitem", { name: "sub" });
    fireEvent.click(subRow);
    expect(await screen.findByText("This folder is empty")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "New File" }));
    const nestedDialog = await screen.findByRole("dialog", { name: "New file" });
    fireEvent.change(within(nestedDialog).getByLabelText("Name"), {
      target: { value: "inner.txt" },
    });
    fireEvent.click(within(nestedDialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mocks.createWorkspaceEntry).toHaveBeenLastCalledWith("sub", "inner.txt", "file"));
    expect(await screen.findByRole("treeitem", { name: "inner.txt" })).toBeTruthy();
  });

  it("renames, copies, moves and deletes with confirmation and refreshes affected folders", async () => {
    listings = {
      "": [entry("docs", "docs", "dir"), entry("archive", "archive", "dir")],
      docs: [entry("a.txt", "docs/a.txt")],
      archive: [],
    };
    const onEntryRenamed = vi.fn();
    const onEntryMoved = vi.fn();
    const onEntryDeleted = vi.fn();
    await openFolder({ onEntryRenamed, onEntryMoved, onEntryDeleted });

    mocks.renameWorkspaceEntry.mockImplementation(async (relPath: string, newName: string) => {
      const parent = relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : "";
      const updated = { name: newName, relPath: parent ? `${parent}/${newName}` : newName, kind: "file" as const };
      listings[parent] = (listings[parent] ?? []).map((item) => (item.relPath === relPath ? updated : item));
      return updated;
    });
    mocks.copyWorkspaceEntry.mockImplementation(async (srcRel: string, destDirRel: string) => {
      const name = srcRel.split("/").pop() ?? srcRel;
      const copied = { name, relPath: destDirRel ? `${destDirRel}/${name}` : name, kind: "file" as const };
      listings[destDirRel] = [...(listings[destDirRel] ?? []), copied];
      return copied;
    });
    mocks.moveWorkspaceEntry.mockImplementation(async (srcRel: string, destDirRel: string) => {
      const name = srcRel.split("/").pop() ?? srcRel;
      const oldParent = srcRel.includes("/") ? srcRel.slice(0, srcRel.lastIndexOf("/")) : "";
      listings[oldParent] = (listings[oldParent] ?? []).filter((item) => item.relPath !== srcRel);
      const moved = { name, relPath: destDirRel ? `${destDirRel}/${name}` : name, kind: "file" as const };
      listings[destDirRel] = [...(listings[destDirRel] ?? []), moved];
      return moved;
    });
    mocks.deleteWorkspaceEntry.mockImplementation(async (relPath: string) => {
      for (const key of Object.keys(listings)) {
        listings[key] = (listings[key] ?? []).filter((item) => item.relPath !== relPath);
      }
    });

    fireEvent.click(screen.getByRole("treeitem", { name: "docs" }));
    const aRow = await screen.findByRole("treeitem", { name: "a.txt" });
    fireEvent.click(aRow);

    // Rename
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const renameDialog = await screen.findByRole("dialog", { name: "Rename" });
    const renameInput = within(renameDialog).getByLabelText("New name");
    fireEvent.change(renameInput, { target: { value: "b.txt" } });
    fireEvent.click(within(renameDialog).getByRole("button", { name: "Rename" }));
    await waitFor(() => expect(mocks.renameWorkspaceEntry).toHaveBeenCalledWith("docs/a.txt", "b.txt"));
    const bRow = await screen.findByRole("treeitem", { name: "b.txt" });
    expect(screen.queryByRole("treeitem", { name: "a.txt" })).toBeNull();
    expect(onEntryRenamed).toHaveBeenCalledWith("docs/a.txt", "docs/b.txt");
    expect(screen.getByText("Renamed to “b.txt”")).toBeTruthy();

    // Copy into "archive" (typed as a workspace-relative destination folder).
    fireEvent.click(bRow);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    const copyDialog = await screen.findByRole("dialog", { name: "Copy" });
    fireEvent.change(within(copyDialog).getByLabelText(/Destination folder/), {
      target: { value: "archive" },
    });
    fireEvent.click(within(copyDialog).getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(mocks.copyWorkspaceEntry).toHaveBeenCalledWith("docs/b.txt", "archive"));
    const copiedRow = await waitFor(() => {
      const row = document.querySelector<HTMLElement>('[data-rel-path="archive/b.txt"]');
      expect(row).toBeTruthy();
      return row as HTMLElement;
    });
    expect(copiedRow.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Copied to archive/b.txt")).toBeTruthy();

    // Move docs/b.txt to the workspace root (empty destination).
    fireEvent.click(document.querySelector('[data-rel-path="docs/b.txt"]') as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    const moveDialog = await screen.findByRole("dialog", { name: "Move" });
    fireEvent.click(within(moveDialog).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(mocks.moveWorkspaceEntry).toHaveBeenCalledWith("docs/b.txt", ""));
    await waitFor(() =>
      expect(document.querySelector('[data-rel-path="docs/b.txt"]')).toBeNull(),
    );
    expect(document.querySelector('[data-rel-path="b.txt"]')).toBeTruthy();
    expect(onEntryMoved).toHaveBeenCalledWith("docs/b.txt", "b.txt");
    expect(screen.getByText("Moved to b.txt")).toBeTruthy();

    // Delete asks for confirmation first; Cancel is a no-op, Delete recycles.
    const rootB = document.querySelector('[data-rel-path="b.txt"]') as HTMLElement;
    fireEvent.click(rootB);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    let deleteDialog = await screen.findByRole("dialog", { name: "Delete" });
    expect(within(deleteDialog).getByText("Move “b.txt” to the Recycle Bin?")).toBeTruthy();
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.deleteWorkspaceEntry).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    deleteDialog = await screen.findByRole("dialog", { name: "Delete" });
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.deleteWorkspaceEntry).toHaveBeenCalledWith("b.txt"));
    await waitFor(() => expect(document.querySelector('[data-rel-path="b.txt"]')).toBeNull());
    expect(onEntryDeleted).toHaveBeenCalledWith("b.txt");
    expect(screen.getByText("“b.txt” moved to the Recycle Bin")).toBeTruthy();
  });

  it("shows backend operation errors inside the confirmation dialog", async () => {
    listings = { "": [entry("readme.txt", "readme.txt")] };
    await openFolder();
    fireEvent.click(screen.getByRole("treeitem", { name: "readme.txt" }));
    mocks.deleteWorkspaceEntry.mockRejectedValueOnce({
      code: "TRASH_FAILED",
      kind: "system",
      params: {},
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain("The item could not be moved to the Recycle Bin.");
    expect(alert.textContent).toContain("Error code: TRASH_FAILED");
    // Dialog stays open and the error does not remove the row.
    expect(screen.getByRole("treeitem", { name: "readme.txt" })).toBeTruthy();
  });

  it("lays out toolbar icons in an adaptive equal-gap grid as the panel width changes", async () => {
    let resizeCallback: ((entries: ResizeObserverEntry[]) => void) | null = null;
    class FakeResizeObserver {
      constructor(callback: (entries: ResizeObserverEntry[]) => void) {
        resizeCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const width = this.classList.contains("file-tree__actions") ? 244 : 0;
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: 0,
          width,
          height: 64,
          toJSON: () => ({}),
        } as DOMRect;
      });
    try {
      renderTree();
      const actions = screen.getByRole("toolbar", { name: "File actions" });
      await waitFor(() => expect(actions.style.getPropertyValue("--explorer-columns")).toBe("7"));
      expect(Number.parseFloat(actions.style.getPropertyValue("--explorer-gap"))).toBeGreaterThan(2);
      expect(actions.style.getPropertyValue("--explorer-icon-size")).toBe("28px");
      act(() => {
        resizeCallback?.([
          { contentRect: { width: 464 } } as ResizeObserverEntry,
        ]);
      });
      await waitFor(() => expect(actions.style.getPropertyValue("--explorer-columns")).toBe("10"));
      act(() => {
        resizeCallback?.([
          { contentRect: { width: 184 } } as ResizeObserverEntry,
        ]);
      });
      await waitFor(() => expect(actions.style.getPropertyValue("--explorer-columns")).toBe("5"));
    } finally {
      rectSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("localizes workspace states, actions and dialogs in Russian", async () => {
    mocks.getSettings.mockResolvedValue({
      ...structuredClone(DEFAULT_SETTINGS),
      interface: { theme: "light", language: "ru" },
    });
    listings = { "": [entry("readme.txt", "readme.txt")] };
    mocks.pickWorkspace.mockResolvedValueOnce({ rootPath: "C:\\work\\demo" });
    renderTree();
    const openButton = await screen.findByRole("button", { name: "Открыть папку…" });
    expect(screen.getByText("Папка не открыта")).toBeTruthy();
    fireEvent.click(openButton);
    expect(await screen.findByRole("tree", { name: "Файлы рабочей папки" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Новый файл" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Новая папка" })).toBeTruthy();
    for (const name of [
      "Открыть папку…",
      "Закрыть папку",
      "Обновить",
      "Новый файл",
      "Новая папка",
      "Открыть",
      "Переименовать",
      "Копировать",
      "Переместить",
      "Удалить",
    ]) {
      const button = screen.getByRole("button", { name });
      expect(button.getAttribute("title")).toBe(name);
      expect(button.querySelector("svg")).toBeTruthy();
      expect(button.textContent).toBe("");
    }

    fireEvent.click(screen.getByRole("treeitem", { name: "readme.txt" }));
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    const dialog = await screen.findByRole("dialog", { name: "Удалить" });
    expect(within(dialog).getByText("Переместить «readme.txt» в корзину?")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Отмена" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Удалить" })).toBeTruthy();
  });
});
