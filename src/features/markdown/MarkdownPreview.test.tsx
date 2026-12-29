import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DocumentViewState } from "../../stores/documents";
import { DEFAULT_SETTINGS, SettingsProvider } from "../../stores/settings";
import { I18nProvider } from "../../i18n";
import { MarkdownPreview } from "./MarkdownPreview";
import { MarkdownOutline } from "./MarkdownOutline";

type DocumentsValue = ReturnType<typeof import("../../stores/documents").useDocuments>;

const state = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("../../stores/documents", () => ({
  useDocuments: () => state.current as unknown as DocumentsValue,
}));

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  openExternalLink: vi.fn(),
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: mocks.saveSettings,
}));
vi.mock("../../services/external", () => ({
  openExternalLink: mocks.openExternalLink,
}));

function makeDoc(
  docId: string,
  title: string,
  displayPath: string,
  kind: "workspace" | "external" | "untitled" = "workspace",
): DocumentViewState {
  return {
    document: {
      docId,
      title,
      displayPath,
      kind,
      text: "",
      encoding: "utf8",
      eol: "lf",
      stamp: null,
      readOnly: false,
    },
    text: "",
    dirty: false,
    revision: 1,
  };
}

function setDocuments(documentState: DocumentViewState | null, text = "") {
  const tabId = "tab-1";
  const tab = documentState
    ? { id: tabId, docId: documentState.document.docId, languageOverride: null }
    : null;
  const layout = {
    tree: { type: "pane" as const, paneId: "pane-1" },
    panes: {
      "pane-1": {
        id: "pane-1",
        tabIds: tab ? [tabId] : [],
        activeTabId: tab ? tabId : null,
      },
    },
    tabs: tab ? { [tabId]: tab } : {},
    activePaneId: "pane-1",
  };
  const value = {
    layout,
    document: documentState?.document ?? null,
    text,
    documentStates: documentState ? { [documentState.document.docId]: documentState } : {},
    activeTool: "markdown",
    sidebarVisible: true,
    toggleTool: vi.fn(),
    openWorkspaceFile: vi.fn(async () => "doc-opened"),
  };
  state.current = value;
  return value;
}

function renderPreview(active = true) {
  return render(
    <SettingsProvider>
      <I18nProvider>
        <MarkdownPreview active={active} />
      </I18nProvider>
    </SettingsProvider>,
  );
}

function rerenderPreview(
  rerender: ReturnType<typeof render>["rerender"],
  active = true,
) {
  rerender(
    <SettingsProvider>
      <I18nProvider>
        <MarkdownPreview active={active} />
      </I18nProvider>
    </SettingsProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.saveSettings.mockImplementation(async (settings) => settings);
  mocks.openExternalLink.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MarkdownPreview", () => {
  it("shows no-document, unsupported, markdown and document-switch states", async () => {
    const empty = setDocuments(null);
    const { rerender, unmount } = renderPreview(true);
    expect(screen.getByRole("heading", { name: "Markdown Preview" })).toBeTruthy();
    expect(screen.getByText(/No document is open/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(empty.toggleTool).toHaveBeenCalledWith("markdown");

    const plain = makeDoc("doc-plain", "notes.txt", "notes.txt");
    const next = setDocuments(plain, "# not markdown preview");
    rerenderPreview(rerender);
    expect(screen.getByText(/notes\.txt is not a Markdown file/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "not markdown preview" })).toBeNull();

    const readme = makeDoc("doc-md", "README.md", "docs/README.md");
    setDocuments(readme, "# Title\n\nBody text");
    rerenderPreview(rerender);
    expect(await screen.findByRole("heading", { level: 1, name: "Title" })).toBeTruthy();
    expect(screen.getByText("Body text")).toBeTruthy();
    expect(screen.getByText("README.md")).toBeTruthy();
    expect(next.openWorkspaceFile).not.toHaveBeenCalled();

    const other = makeDoc("doc-other", "OTHER.markdown", "OTHER.markdown");
    setDocuments(other, "# Other document");
    rerenderPreview(rerender);
    expect(await screen.findByRole("heading", { level: 1, name: "Other document" })).toBeTruthy();
    expect(screen.queryByText("Body text")).toBeNull();

    setDocuments(null);
    rerenderPreview(rerender);
    expect(screen.getByText(/No document is open/)).toBeTruthy();
    unmount();
  });

  it("updates from unsaved edits after a debounce and preserves scroll position", async () => {
    const doc = makeDoc("doc-md", "README.md", "README.md");
    setDocuments(doc, "# Initial\n\nold text");
    const { container, rerender } = renderPreview(true);
    expect(await screen.findByText("old text")).toBeTruthy();
    const body = container.querySelector(".markdown-preview__body") as HTMLElement;
    body.scrollTop = 80;

    // Editing the buffer (not saved) updates the preview after the debounce.
    setDocuments(doc, "# Initial\n\nupdated unsaved text");
    rerenderPreview(rerender);
    expect(await screen.findByText("updated unsaved text")).toBeTruthy();
    expect(screen.queryByText("old text")).toBeNull();
    expect(body.scrollTop).toBe(80);
  });

  it("respects autoRefresh=false, shows stale state and updates on manual refresh", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      markdown: {
        ...DEFAULT_SETTINGS.markdown,
        autoRefresh: false,
        syncScroll: false,
      },
    });
    const doc = makeDoc("doc-md", "README.md", "README.md");
    setDocuments(doc, "# Title\n\nfirst");
    const { container, rerender } = renderPreview(true);
    const section = container.querySelector(".markdown-preview") as HTMLElement;
    await waitFor(() => expect(section.getAttribute("data-sync-scroll")).toBe("false"));
    expect(screen.getByText("first")).toBeTruthy();

    setDocuments(doc, "# Title\n\nsecond");
    rerenderPreview(rerender);
    await new Promise((resolve) => setTimeout(resolve, 220));
    expect(screen.getByText("first")).toBeTruthy();
    expect(screen.queryByText("second")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Auto-refresh is off");

    fireEvent.click(screen.getByRole("button", { name: "Refresh preview" }));
    expect(await screen.findByText("second")).toBeTruthy();
    expect(screen.queryByText("first")).toBeNull();
    expect(screen.queryByText(/Auto-refresh is off/)).toBeNull();
  });

  it("routes external, local and anchor links and reports errors/missing headings", async () => {
    const doc = makeDoc("doc-md", "README.md", "docs/README.md");
    const docs = setDocuments(
      doc,
      [
        "## Section",
        "",
        "[external](https://example.com/docs) [local](other.md) [anchor](#section)",
        "[missing](#nope)",
      ].join("\n"),
    );
    const { container } = renderPreview(true);
    const heading = (await screen.findByRole("heading", { level: 2, name: "Section" })) as HTMLElement;
    const scrollIntoView = vi.fn();
    heading.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole("link", { name: "external" }));
    await waitFor(() => expect(mocks.openExternalLink).toHaveBeenCalledWith("https://example.com/docs"));

    fireEvent.click(screen.getByRole("link", { name: "local" }));
    await waitFor(() => expect(docs.openWorkspaceFile).toHaveBeenCalledWith("docs/other.md"));

    fireEvent.click(screen.getByRole("link", { name: "anchor" }));
    expect(scrollIntoView).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("link", { name: "missing" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByText("Heading not found: nope")).toBeTruthy();

    mocks.openExternalLink.mockRejectedValueOnce({
      code: "INTERNAL",
      kind: "system",
      params: {},
    });
    fireEvent.click(screen.getByRole("link", { name: "external" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("An internal error occurred."),
    );
    expect(container.querySelector(".markdown-preview__notice")).toBeTruthy();
  });

  it("synchronizes editor and preview scroll approximately in both directions", async () => {
    const doc = makeDoc("doc-md", "README.md", "README.md");
    setDocuments(doc, `# Title\n\n${"Paragraph text.\n\n".repeat(40)}`);
    const editor = document.createElement("div");
    editor.className = "cm-scroller";
    const pane = document.createElement("div");
    pane.className = "editor-pane";
    pane.dataset.activePane = "true";
    pane.appendChild(editor);
    document.body.appendChild(pane);
    Object.defineProperty(editor, "scrollHeight", { value: 500, configurable: true });
    Object.defineProperty(editor, "clientHeight", { value: 100, configurable: true });

    const { container, unmount } = renderPreview(true);
    await screen.findByRole("heading", { level: 1, name: "Title" });
    const preview = container.querySelector(".markdown-preview__body") as HTMLElement;
    Object.defineProperty(preview, "scrollHeight", { value: 300, configurable: true });
    Object.defineProperty(preview, "clientHeight", { value: 100, configurable: true });

    preview.scrollTop = 100;
    fireEvent.scroll(preview);
    expect(editor.scrollTop).toBe(200);

    // Let the programmatic-scroll guard expire before scrolling the editor.
    await new Promise((resolve) => setTimeout(resolve, 70));
    editor.scrollTop = 300;
    fireEvent.scroll(editor);
    expect(preview.scrollTop).toBe(150);

    unmount();
    pane.remove();
  });

  it("shows blocked-link notice when a local link is clicked with local links disabled", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      markdown: { ...DEFAULT_SETTINGS.markdown, openLocalLinksInApp: false, syncScroll: false },
    });
    const doc = makeDoc("doc-md", "README.md", "docs/README.md");
    const docs = setDocuments(doc, "[local](other.md)");
    const { container } = renderPreview(true);
    const section = container.querySelector(".markdown-preview") as HTMLElement;
    await waitFor(() => expect(section.getAttribute("data-sync-scroll")).toBe("false"));
    const blocked = screen.getByText("local");
    expect(blocked.className).toContain("markdown-link--blocked");
    fireEvent.click(blocked);
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByText("Local link opening is disabled in Settings")).toBeTruthy();
    expect(docs.openWorkspaceFile).not.toHaveBeenCalled();
  });
});

describe("MarkdownOutline", () => {
  it("lists Markdown headings with hierarchy, Unicode, duplicates and updates after editing", async () => {
    const doc = makeDoc("doc-md", "README.md", "README.md");
    setDocuments(doc, "# One\n\n## Two\n\n## Two\n\n### Привет мир\n");
    const onNavigate = vi.fn();
    const { rerender } = render(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownOutline active onNavigate={onNavigate} />
        </I18nProvider>
      </SettingsProvider>,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "One" })).toBeTruthy());
    const twos = screen.getAllByRole("button", { name: "Two" });
    expect(twos).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Привет мир" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Markdown headings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "One" }).closest("li")?.getAttribute("data-level")).toBe(
      "1",
    );
    expect(twos[0]?.closest("li")?.getAttribute("data-level")).toBe("2");
    expect(
      screen.getByRole("button", { name: "Привет мир" }).closest("li")?.getAttribute("data-level"),
    ).toBe("3");

    fireEvent.click(twos[0]!);
    expect(onNavigate).toHaveBeenLastCalledWith(3);
    fireEvent.click(twos[1]!);
    expect(onNavigate).toHaveBeenLastCalledWith(5);

    // Editing the document updates the outline after the debounce.
    setDocuments(doc, "# Updated heading\n");
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownOutline active onNavigate={onNavigate} />
        </I18nProvider>
      </SettingsProvider>,
    );
    expect(await screen.findByRole("button", { name: "Updated heading" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "One" })).toBeNull();
  });

  it("shows empty, unsupported and no-document states", async () => {
    setDocuments(null);
    const { rerender } = render(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownOutline active onNavigate={vi.fn()} />
        </I18nProvider>
      </SettingsProvider>,
    );
    expect(screen.getByText("No document is open.")).toBeTruthy();

    setDocuments(makeDoc("doc-plain", "notes.txt", "notes.txt"), "# not markdown");
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownOutline active onNavigate={vi.fn()} />
        </I18nProvider>
      </SettingsProvider>,
    );
    expect(screen.getByText(/notes\.txt is not a Markdown file/)).toBeTruthy();

    setDocuments(makeDoc("doc-md", "README.md", "README.md"), "plain text without headings");
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownOutline active onNavigate={vi.fn()} />
        </I18nProvider>
      </SettingsProvider>,
    );
    expect(screen.getByText("This Markdown document has no headings.")).toBeTruthy();
  });
});
