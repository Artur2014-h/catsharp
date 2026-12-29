import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import type { DiffTextRequest, DiffResult } from "../../services/diff";
import type { DocumentViewState } from "../../stores/documents";
import { DEFAULT_SETTINGS, SettingsProvider } from "../../stores/settings";
import { DiffTool, type DiffToolProps, type DiffViewState } from "./DiffTool";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  computeDiff: vi.fn(),
  readDocumentDiskText: vi.fn(),
  pickSingleFileForCompare: vi.fn(),
  readGrantText: vi.fn(),
  getGitStatus: vi.fn(),
  getCommitFiles: vi.fn(),
  getWorktreeDiff: vi.fn(),
  getCommitDiff: vi.fn(),
  compareCommits: vi.fn(),
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: vi.fn(async (settings) => settings),
}));
vi.mock("../../services/diff", () => ({
  computeDiff: mocks.computeDiff,
  readDocumentDiskText: mocks.readDocumentDiskText,
}));
vi.mock("../../services/files", () => ({
  pickSingleFileForCompare: mocks.pickSingleFileForCompare,
  readGrantText: mocks.readGrantText,
}));
vi.mock("../../services/git", () => ({
  getGitStatus: mocks.getGitStatus,
  getCommitFiles: mocks.getCommitFiles,
  getWorktreeDiff: mocks.getWorktreeDiff,
  getCommitDiff: mocks.getCommitDiff,
  compareCommits: mocks.compareCommits,
}));

function makeDoc(docId: string, title: string, text: string): DocumentViewState {
  return {
    document: {
      docId,
      title,
      displayPath: `C:\\work\\${title}`,
      kind: "workspace",
      text: "",
      encoding: "utf8",
      eol: "lf",
      stamp: null,
      readOnly: false,
    },
    text,
    dirty: false,
    revision: 1,
  };
}

function diffResult(
  req: DiffTextRequest,
  rows: DiffResult["rows"],
  stats: DiffResult["stats"],
): DiffResult {
  return {
    leftLabel: req.leftLabel,
    rightLabel: req.rightLabel,
    rows,
    stats,
    large: false,
  };
}

const defaultRows: DiffResult["rows"] = [
  { kind: "equal", oldLine: 1, newLine: 1, oldText: "one", newText: null },
  { kind: "change", oldLine: 2, newLine: 2, oldText: "old", newText: "new" },
];

function renderTool(props: Partial<DiffToolProps> = {}) {
  const onViewStateChange = vi.fn();
  const documents = props.documents ?? {
    "doc-a": makeDoc("doc-a", "a.ts", "one\nold\n"),
    "doc-b": makeDoc("doc-b", "b.ts", "one\nnew\n"),
  };
  const result = render(
    <SettingsProvider>
      <I18nProvider>
        <DiffTool
          active
          request={null}
          documents={documents}
          onViewStateChange={onViewStateChange}
          {...props}
        />
      </I18nProvider>
    </SettingsProvider>,
  );
  return { ...result, onViewStateChange };
}

function fileCard(container: HTMLElement, side: "a" | "b"): HTMLElement {
  const card = container.querySelector(`.diff-file-card[data-file-side="${side}"]`);
  expect(card).toBeTruthy();
  return card as HTMLElement;
}

function mockPickedFiles(
  files: Record<string, { label: string; text: string }>,
  order: string[],
) {
  for (const grantId of order) {
    mocks.pickSingleFileForCompare.mockResolvedValueOnce({
      grantId,
      displayName: files[grantId]?.label ?? grantId,
    });
  }
  mocks.readGrantText.mockImplementation(async (grantId: string) => {
    const entry = files[grantId];
    if (!entry) throw new Error(`unexpected grant ${grantId}`);
    return entry;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.computeDiff.mockImplementation(async (req: DiffTextRequest) =>
    diffResult(req, defaultRows, { additions: 1, deletions: 1, changes: 1, unchanged: 1 }),
  );
  mocks.getGitStatus.mockResolvedValue({
    branch: "main",
    upstream: null,
    detached: false,
    ahead: 0,
    behind: 0,
    files: [],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DiffTool", () => {
  it("compares two open buffers in split and unified modes with navigation, go-to-line and settings", async () => {
    const docs = {
      "doc-a": makeDoc("doc-a", "a.ts", "one\nold\n"),
      "doc-b": makeDoc("doc-b", "b.ts", "one\nnew\n"),
    };
    const { container, onViewStateChange, unmount } = renderTool({ documents: docs });

    // Source selection and compare.
    const sourceSelect = screen.getByLabelText("Comparison source");
    expect((sourceSelect as HTMLSelectElement).value).toBe("files");
    fireEvent.change(sourceSelect, { target: { value: "buffers" } });
    fireEvent.change(screen.getByLabelText("Left document"), { target: { value: "doc-a" } });
    fireEvent.change(screen.getByLabelText("Right document"), { target: { value: "doc-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(1));
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toEqual({
      leftLabel: "Buffer: a.ts",
      rightLabel: "Buffer: b.ts",
      leftText: "one\nold\n",
      rightText: "one\nnew\n",
    });

    await waitFor(() => expect(container.querySelector(".diff-view")).toBeTruthy());
    const leftView = () =>
      container.querySelector('.diff-view[data-side="left"]') as HTMLElement;
    const rightView = () =>
      container.querySelector('.diff-view[data-side="right"]') as HTMLElement;
    expect(container.querySelector(".diff-split")).toBeTruthy();
    expect(leftView().dataset.mode).toBe("split");
    expect(leftView().textContent).toContain("one");
    expect(leftView().querySelector(".diff-cell--change")?.textContent).toContain("old");
    expect(rightView().textContent).toContain("new");
    expect(container.querySelectorAll(".diff-ln").length).toBeGreaterThan(0);
    expect(container.querySelector(".diff-intraline")?.textContent).toBe("old");
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText("-1")).toBeTruthy();
    expect(screen.getByText("Change 1 of 1")).toBeTruthy();
    expect(screen.getAllByText("Buffer: a.ts", { selector: ".diff-label" })).toHaveLength(1);

    // Read-only: no editable controls inside the diff result.
    const firstView = container.querySelector(".diff-view") as HTMLElement;
    expect(within(firstView).queryByRole("textbox")).toBeNull();
    expect(container.querySelectorAll('[contenteditable="true"]')).toHaveLength(0);

    // Unified mode converts each change pair into delete + add lines.
    fireEvent.click(screen.getByRole("button", { name: "Unified" }));
    const unifiedView = container.querySelector(".diff-view") as HTMLElement;
    expect(unifiedView.dataset.mode).toBe("unified");
    expect(unifiedView.querySelectorAll(".diff-row--unified")).toHaveLength(3);
    expect(unifiedView.querySelectorAll(".diff-cell--delete")).toHaveLength(1);
    expect(unifiedView.querySelectorAll(".diff-cell--add")).toHaveLength(1);
    expect(unifiedView.querySelector(".diff-intraline")?.textContent).toBe("old");
    fireEvent.click(screen.getByRole("button", { name: "Side-by-Side" }));
    expect(container.querySelectorAll('.diff-view[data-side="left"]')).toHaveLength(1);
    expect(container.querySelectorAll('.diff-view[data-side="right"]')).toHaveLength(1);

    // Go to line highlights the row; an unknown line shows an error.
    fireEvent.change(screen.getByLabelText("Go to line"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(container.querySelectorAll(".diff-cell--target").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Go to line"), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByText("Line not found in this comparison.")).toBeTruthy();

    // View state is reported for Tool Views persistence.
    expect(
      onViewStateChange.mock.calls.some((call) => {
        const state = call[0] as DiffViewState;
        return (
          state.mode === "unified" &&
          state.source?.kind === "buffers" &&
          state.source.leftDocId === "doc-a"
        );
      }),
    ).toBe(true);
    unmount();

    // Ignore-whitespace re-runs the diff on normalized sides.
    const spacedDocs = {
      "doc-a": makeDoc("doc-a", "a.ts", "a   b\nold\n"),
      "doc-b": makeDoc("doc-b", "b.ts", "a b\nnew\n"),
    };
    const second = renderTool({ documents: spacedDocs });
    fireEvent.change(
      within(second.container).getByLabelText("Comparison source"),
      { target: { value: "buffers" } },
    );
    fireEvent.change(within(second.container).getByLabelText("Left document"), {
      target: { value: "doc-a" },
    });
    fireEvent.change(within(second.container).getByLabelText("Right document"), {
      target: { value: "doc-b" },
    });
    mocks.computeDiff.mockClear();
    fireEvent.click(within(second.container).getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(1));
    fireEvent.click(within(second.container).getByLabelText("Ignore whitespace"));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(2));
    expect(mocks.computeDiff.mock.calls[1]?.[0]).toMatchObject({
      leftText: "a b\nold\n",
      rightText: "a b\nnew\n",
    });
  });

  it("compares the current buffer against disk", async () => {
    mocks.readDocumentDiskText.mockResolvedValue({
      label: "C:\\work\\a.ts",
      text: "one\nDISK\n",
    });
    renderTool();
    fireEvent.change(screen.getByLabelText("Comparison source"), {
      target: { value: "buffer-disk" },
    });
    fireEvent.change(screen.getByLabelText("Document"), { target: { value: "doc-a" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalled());
    expect(mocks.readDocumentDiskText).toHaveBeenCalledWith("doc-a");
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toEqual({
      leftLabel: "C:\\work\\a.ts",
      rightLabel: "Buffer: a.ts",
      leftText: "one\nDISK\n",
      rightText: "one\nold\n",
    });
  });

  it("selects File A and File B independently, compares when both are chosen and swaps/clears/resets", async () => {
    mockPickedFiles(
      {
        ga: { label: "C:\\left dir\\файл A.txt", text: "one\nold\n" },
        gb: { label: "D:\\other dir\\right.txt", text: "one\nnew\n" },
        gc: { label: "C:\\left dir\\замена.txt", text: "one\nnewer\n" },
      },
      ["ga", "gb", "gc"],
    );
    const { container, onViewStateChange } = renderTool();

    // Only File A selected: comparison is not started yet.
    fireEvent.click(screen.getByRole("button", { name: "Choose File A" }));
    await waitFor(() =>
      expect(fileCard(container, "a").textContent).toContain("C:\\left dir\\файл A.txt"),
    );
    expect(mocks.readGrantText).toHaveBeenCalledWith("ga");
    expect(mocks.computeDiff).not.toHaveBeenCalled();
    expect(screen.getByText("Select File B to start the comparison.")).toBeTruthy();
    expect(fileCard(container, "b").textContent).toContain("No file selected");

    // Choosing File B (different directory, Unicode and spaces) auto-compares.
    fireEvent.click(screen.getByRole("button", { name: "Choose File B" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(1));
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toMatchObject({
      leftLabel: "C:\\left dir\\файл A.txt",
      rightLabel: "D:\\other dir\\right.txt",
      leftText: "one\nold\n",
      rightText: "one\nnew\n",
    });
    await waitFor(() => expect(container.querySelector(".diff-view")).toBeTruthy());
    expect(fileCard(container, "a").textContent).toContain("C:\\left dir\\файл A.txt");
    expect(fileCard(container, "b").textContent).toContain("D:\\other dir\\right.txt");
    expect(screen.queryByText("Select both File A and File B to compare.")).toBeNull();

    // View state persists both labels for Tool Views sessions.
    await waitFor(() =>
      expect(
        onViewStateChange.mock.calls.some((call) => {
          const state = call[0] as DiffViewState;
          return (
            state.source?.kind === "files" &&
            state.source.leftLabel === "C:\\left dir\\файл A.txt" &&
            state.source.rightLabel === "D:\\other dir\\right.txt"
          );
        }),
      ).toBe(true),
    );

    // Changing File A replaces only A and re-compares automatically.
    fireEvent.click(screen.getByRole("button", { name: "Change File A" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(2));
    expect(mocks.computeDiff.mock.calls[1]?.[0]).toMatchObject({
      leftLabel: "C:\\left dir\\замена.txt",
      rightLabel: "D:\\other dir\\right.txt",
      leftText: "one\nnewer\n",
      rightText: "one\nnew\n",
    });

    // Swap reverses A and B in the result and the cards.
    fireEvent.click(screen.getByRole("button", { name: "Swap A/B" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(3));
    expect(mocks.computeDiff.mock.calls[2]?.[0]).toMatchObject({
      leftLabel: "D:\\other dir\\right.txt",
      rightLabel: "C:\\left dir\\замена.txt",
      leftText: "one\nnew\n",
      rightText: "one\nnewer\n",
    });
    await waitFor(() =>
      expect(fileCard(container, "a").textContent).toContain("D:\\other dir\\right.txt"),
    );

    // Clearing one side removes the result and asks for the missing side.
    fireEvent.click(screen.getByRole("button", { name: "Clear File A" }));
    expect(container.querySelector(".diff-view")).toBeNull();
    expect(fileCard(container, "a").textContent).toContain("No file selected");
    expect(fileCard(container, "b").textContent).toContain("C:\\left dir\\замена.txt");
    expect(screen.getByText("Select File A to start the comparison.")).toBeTruthy();

    // Reset clears both files and restores the initial prompt.
    fireEvent.click(screen.getByRole("button", { name: "Reset comparison" }));
    expect(fileCard(container, "a").textContent).toContain("No file selected");
    expect(fileCard(container, "b").textContent).toContain("No file selected");
    expect(screen.getByText("Select both File A and File B to compare.")).toBeTruthy();
  });

  it("warns when File A and File B point to the same file (case-insensitive) and blocks comparison", async () => {
    mockPickedFiles(
      {
        ga: { label: "C:\\Work\\Same File.txt", text: "one\n" },
        gb: { label: "c:/work/same file.TXT", text: "one\n" },
      },
      ["ga", "gb"],
    );
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: "Choose File A" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change File A" })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Choose File B" }));
    expect(
      await screen.findByText("File A and File B point to the same file. Choose different files."),
    ).toBeTruthy();
    expect(mocks.computeDiff).not.toHaveBeenCalled();
  });

  it("shows identical and both-empty states for selected files", async () => {
    mockPickedFiles(
      {
        ga: { label: "C:\\a.txt", text: "" },
        gb: { label: "C:\\b.txt", text: "" },
        gc: { label: "C:\\c.txt", text: "same\n" },
        gd: { label: "C:\\d.txt", text: "same\n" },
      },
      ["ga", "gb", "gc", "gd"],
    );
    mocks.computeDiff.mockImplementationOnce(async (req: DiffTextRequest) =>
      diffResult(req, [], { additions: 0, deletions: 0, changes: 0, unchanged: 0 }),
    );
    const { container, unmount } = renderTool();
    fireEvent.click(screen.getByRole("button", { name: "Choose File A" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change File A" })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Choose File B" }));
    expect(await screen.findByText("Both sides are empty.")).toBeTruthy();
    unmount();

    mocks.computeDiff.mockImplementationOnce(async (req: DiffTextRequest) =>
      diffResult(
        req,
        [{ kind: "equal", oldLine: 1, newLine: 1, oldText: "same", newText: "same" }],
        { additions: 0, deletions: 0, changes: 0, unchanged: 1 },
      ),
    );
    const second = renderTool();
    fireEvent.click(within(second.container).getByRole("button", { name: "Choose File A" }));
    await waitFor(() =>
      expect(
        within(second.container).getByRole("button", { name: "Change File A" }),
      ).toBeTruthy(),
    );
    fireEvent.click(within(second.container).getByRole("button", { name: "Choose File B" }));
    expect(await screen.findByText("The selected files are identical.")).toBeTruthy();
    expect(second.container.querySelector(".diff-view")).toBeTruthy();
    expect(container.querySelector(".diff-view")).toBeNull();
  });

  it("restores selected file labels from the session and asks to re-select them", async () => {
    const { container } = renderTool({
      initialViewState: {
        mode: "split",
        ignoreWhitespace: false,
        source: { kind: "files", leftLabel: "C:\\a.txt", rightLabel: "C:\\b.txt" },
        scrollTop: 0,
      },
    });
    expect(fileCard(container, "a").textContent).toContain("C:\\a.txt");
    expect(fileCard(container, "b").textContent).toContain("C:\\b.txt");
    expect(
      screen.getByText(
        "File contents are not stored in the session. Choose the files again to compare after restart.",
      ),
    ).toBeTruthy();
    expect(mocks.readGrantText).not.toHaveBeenCalled();
    expect(mocks.computeDiff).not.toHaveBeenCalled();
    expect(
      (screen.getByRole("button", { name: "Change File A" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByRole("button", { name: "Refresh comparison" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("applies Diff settings: default mode, ignore whitespace, line numbers and intraline", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      diff: {
        ...DEFAULT_SETTINGS.diff,
        defaultViewMode: "unified",
        ignoreWhitespace: true,
        showLineNumbers: false,
        showIntraline: false,
      },
    });
    const docs = {
      "doc-a": makeDoc("doc-a", "a.ts", "a   b\nold\n"),
      "doc-b": makeDoc("doc-b", "b.ts", "a b\nnew\n"),
    };
    const { container } = renderTool({ documents: docs });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Unified" }).getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    expect((screen.getByLabelText("Ignore whitespace") as HTMLInputElement).checked).toBe(true);

    fireEvent.change(screen.getByLabelText("Comparison source"), { target: { value: "buffers" } });
    fireEvent.change(screen.getByLabelText("Left document"), { target: { value: "doc-a" } });
    fireEvent.change(screen.getByLabelText("Right document"), { target: { value: "doc-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalled());
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toMatchObject({
      leftText: "a b\nold\n",
      rightText: "a b\nnew\n",
    });
    await waitFor(() => expect(container.querySelector(".diff-view--unified")).toBeTruthy());
    expect(container.querySelector(".diff-view--unified")?.getAttribute("data-mode")).toBe(
      "unified",
    );
    expect(container.querySelectorAll(".diff-ln")).toHaveLength(0);
    expect(container.querySelector(".diff-intraline")).toBeNull();
  });

  it("renders independent side-by-side panes and honors the synchronized scrolling setting", async () => {
    const docs = {
      "doc-a": makeDoc("doc-a", "a.ts", "one\nold\n"),
      "doc-b": makeDoc("doc-b", "b.ts", "one\nnew\n"),
    };
    const first = renderTool({ documents: docs });
    fireEvent.change(within(first.container).getByLabelText("Comparison source"), {
      target: { value: "buffers" },
    });
    fireEvent.change(within(first.container).getByLabelText("Left document"), {
      target: { value: "doc-a" },
    });
    fireEvent.change(within(first.container).getByLabelText("Right document"), {
      target: { value: "doc-b" },
    });
    fireEvent.click(within(first.container).getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(first.container.querySelector(".diff-split")).toBeTruthy());
    const left = first.container.querySelector(
      '.diff-view[data-side="left"]',
    ) as HTMLElement;
    const right = first.container.querySelector(
      '.diff-view[data-side="right"]',
    ) as HTMLElement;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(first.container.querySelector(".diff-split")?.getAttribute("data-sync-scroll")).toBe(
      "true",
    );
    left.scrollTop = 120;
    fireEvent.scroll(left);
    expect(right.scrollTop).toBe(120);
    first.unmount();

    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      diff: { ...DEFAULT_SETTINGS.diff, syncScroll: false, ignoreWhitespace: true },
    });
    const second = renderTool({ documents: docs });
    await waitFor(() =>
      expect((screen.getByLabelText("Ignore whitespace") as HTMLInputElement).checked).toBe(true),
    );
    fireEvent.change(within(second.container).getByLabelText("Comparison source"), {
      target: { value: "buffers" },
    });
    fireEvent.change(within(second.container).getByLabelText("Left document"), {
      target: { value: "doc-a" },
    });
    fireEvent.change(within(second.container).getByLabelText("Right document"), {
      target: { value: "doc-b" },
    });
    fireEvent.click(within(second.container).getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(second.container.querySelector(".diff-split")).toBeTruthy());
    const left2 = second.container.querySelector(
      '.diff-view[data-side="left"]',
    ) as HTMLElement;
    const right2 = second.container.querySelector(
      '.diff-view[data-side="right"]',
    ) as HTMLElement;
    expect(second.container.querySelector(".diff-split")?.getAttribute("data-sync-scroll")).toBe(
      "false",
    );
    left2.scrollTop = 140;
    right2.scrollTop = 0;
    fireEvent.scroll(left2);
    expect(right2.scrollTop).toBe(0);
  });

  it("skips auto refresh of buffer comparisons when autoRefresh is disabled", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      diff: { ...DEFAULT_SETTINGS.diff, autoRefresh: false, ignoreWhitespace: true },
    });
    const docs = {
      "doc-a": makeDoc("doc-a", "a.ts", "one\nold\n"),
      "doc-b": makeDoc("doc-b", "b.ts", "one\nnew\n"),
    };
    const { rerender } = renderTool({ documents: docs });
    await waitFor(() =>
      expect((screen.getByLabelText("Ignore whitespace") as HTMLInputElement).checked).toBe(true),
    );
    fireEvent.change(screen.getByLabelText("Comparison source"), { target: { value: "buffers" } });
    fireEvent.change(screen.getByLabelText("Left document"), { target: { value: "doc-a" } });
    fireEvent.change(screen.getByLabelText("Right document"), { target: { value: "doc-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(1));
    mocks.computeDiff.mockClear();
    const edited = {
      ...docs,
      "doc-a": makeDoc("doc-a", "a.ts", "one\nold changed\n"),
    };
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <DiffTool active request={null} documents={edited} />
        </I18nProvider>
      </SettingsProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(mocks.computeDiff).not.toHaveBeenCalled();
  });

  it("asks for confirmation on sides larger than 2 MiB and reports command errors", async () => {
    const largeText = "x".repeat(2 * 1024 * 1024 + 16);
    const docs = {
      "doc-a": makeDoc("doc-a", "large.txt", largeText),
      "doc-b": makeDoc("doc-b", "b.txt", "small\n"),
    };
    const first = renderTool({ documents: docs });
    const firstScope = within(first.container);
    fireEvent.change(firstScope.getByLabelText("Comparison source"), {
      target: { value: "buffers" },
    });
    fireEvent.change(firstScope.getByLabelText("Left document"), { target: { value: "doc-a" } });
    fireEvent.change(firstScope.getByLabelText("Right document"), { target: { value: "doc-b" } });
    fireEvent.click(firstScope.getByRole("button", { name: "Compare" }));
    const dialog = await screen.findByRole("dialog", { name: "Large comparison" });
    expect(mocks.computeDiff).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Compare anyway" }));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: "Large comparison" })).toBeNull();
    first.unmount();

    // Backend errors are displayed with a retry action.
    mocks.computeDiff.mockRejectedValueOnce({
      code: "DIFF_BINARY_UNSUPPORTED",
      kind: "user",
      params: {},
    });
    const second = renderTool();
    const secondScope = within(second.container);
    fireEvent.change(secondScope.getByLabelText("Comparison source"), {
      target: { value: "buffers" },
    });
    fireEvent.change(secondScope.getByLabelText("Left document"), { target: { value: "doc-a" } });
    fireEvent.change(secondScope.getByLabelText("Right document"), { target: { value: "doc-b" } });
    fireEvent.click(secondScope.getByRole("button", { name: "Compare" }));
    expect(
      await secondScope.findByText("The comparison source is binary or not UTF-8 text."),
    ).toBeTruthy();
    expect(secondScope.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("handles empty, equal and missing source states", async () => {
    const docs = {
      "doc-e": makeDoc("doc-e", "empty.txt", ""),
      "doc-f": makeDoc("doc-f", "same.txt", "same\n"),
    };
    const { container, unmount } = renderTool({ documents: docs });
    fireEvent.change(screen.getByLabelText("Comparison source"), { target: { value: "buffers" } });
    fireEvent.change(screen.getByLabelText("Left document"), { target: { value: "doc-e" } });
    fireEvent.change(screen.getByLabelText("Right document"), { target: { value: "doc-e" } });
    mocks.computeDiff.mockImplementationOnce(async (req: DiffTextRequest) =>
      diffResult(req, [], { additions: 0, deletions: 0, changes: 0, unchanged: 0 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("Both sides are empty.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Right document"), { target: { value: "doc-f" } });
    mocks.computeDiff.mockImplementationOnce(async (req: DiffTextRequest) =>
      diffResult(
        req,
        [{ kind: "equal", oldLine: 1, newLine: 1, oldText: "same", newText: "same" }],
        { additions: 0, deletions: 0, changes: 0, unchanged: 1 },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("No differences.")).toBeTruthy();
    expect(container.querySelector(".diff-view")).toBeTruthy();
    unmount();

    // A Git pair with both sides missing surfaces DIFF_SOURCE_NOT_FOUND.
    mocks.getWorktreeDiff.mockResolvedValueOnce({ left: null, right: null });
    const git = renderTool({ documents: {} });
    const gitScope = within(git.container);
    fireEvent.change(gitScope.getByLabelText("Comparison source"), { target: { value: "git-file" } });
    fireEvent.change(gitScope.getByLabelText("Repository-relative path"), {
      target: { value: "missing.txt" },
    });
    fireEvent.click(gitScope.getByRole("button", { name: "Compare" }));
    expect(await gitScope.findByText("A comparison source could not be found.")).toBeTruthy();
  });

  it("loads Git worktree, commit and two-commit requests passed from the Git tool", async () => {
    mocks.getWorktreeDiff.mockResolvedValue({
      left: { label: "Index:src/a.ts", text: "one\nold\n" },
      right: { label: "Working tree:src/a.ts", text: "one\nnew\n" },
    });
    const { rerender } = renderTool({
      request: { id: 1, kind: "git-worktree", path: "src/a.ts", scope: "working" },
    });
    await waitFor(() => expect(mocks.getWorktreeDiff).toHaveBeenCalledWith("src/a.ts", "working"));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalled());
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toMatchObject({
      leftLabel: "Index:src/a.ts",
      rightLabel: "Working tree:src/a.ts",
      leftText: "one\nold\n",
      rightText: "one\nnew\n",
    });

    mocks.compareCommits.mockResolvedValue({
      left: { label: "aaaaaaa:src/a.ts", text: "left\n" },
      right: { label: "bbbbbbb:src/a.ts", text: "right\n" },
    });
    const leftHash = "a".repeat(40);
    const rightHash = "b".repeat(40);
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <DiffTool
            active
            request={{ id: 2, kind: "git-commits", leftHash, rightHash, path: "src/a.ts" }}
            documents={{}}
          />
        </I18nProvider>
      </SettingsProvider>,
    );
    await waitFor(() =>
      expect(mocks.compareCommits).toHaveBeenCalledWith(leftHash, rightHash, "src/a.ts"),
    );
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalledTimes(2));
    expect(mocks.computeDiff.mock.calls[1]?.[0]).toMatchObject({
      leftLabel: "aaaaaaa:src/a.ts",
      rightLabel: "bbbbbbb:src/a.ts",
    });
  });

  it("restores persisted mode, settings, source and scroll from the session", async () => {
    mocks.readDocumentDiskText.mockResolvedValue({
      label: "C:\\work\\a.ts",
      text: "a  b\nold\n",
    });
    const { container, onViewStateChange } = renderTool({
      initialViewState: {
        mode: "unified",
        ignoreWhitespace: true,
        source: { kind: "buffer-disk", docId: "doc-a" },
        scrollTop: 40,
      },
    });
    await waitFor(() => expect(mocks.readDocumentDiskText).toHaveBeenCalledWith("doc-a"));
    await waitFor(() => expect(mocks.computeDiff).toHaveBeenCalled());
    expect(mocks.computeDiff.mock.calls[0]?.[0]).toMatchObject({
      leftText: "a b\nold\n",
      rightText: "one\nold\n",
    });
    expect(
      screen.getByRole("button", { name: "Unified" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect((screen.getByLabelText("Ignore whitespace") as HTMLInputElement).checked).toBe(true);
    expect(container.querySelector(".diff-view--unified")?.getAttribute("data-mode")).toBe(
      "unified",
    );
    await waitFor(() =>
      expect(
        onViewStateChange.mock.calls.some((call) => {
          const state = call[0] as DiffViewState;
          return (
            state.mode === "unified" &&
            state.ignoreWhitespace &&
            state.source?.kind === "buffer-disk" &&
            state.source.docId === "doc-a"
          );
        }),
      ).toBe(true),
    );
  });
});
