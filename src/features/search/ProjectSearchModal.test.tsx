import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import { SettingsProvider } from "../../stores/settings";
import type { SearchEvent, SearchMatch } from "../../services/search";
import { ProjectSearchModal } from "./ProjectSearchModal";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  startProjectSearch: vi.fn(),
  cancelProjectSearch: vi.fn(),
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: vi.fn(async (settings) => settings),
}));

vi.mock("../../services/search", () => ({
  startProjectSearch: mocks.startProjectSearch,
  cancelProjectSearch: mocks.cancelProjectSearch,
}));

const workspace = { rootPath: "C:\\work\\demo" };

const russianMatch: SearchMatch = {
  relativePath: "src/ru.txt",
  lineNumber: 2,
  lineText: "😀 foo бар foo",
  matchRanges: [
    { start: 3, end: 6 },
    { start: 11, end: 14 },
  ],
};

function renderModal(props: Partial<Parameters<typeof ProjectSearchModal>[0]> = {}) {
  const onOpenResult = vi.fn();
  const onClose = vi.fn();
  const result = render(
    <SettingsProvider>
      <I18nProvider>
        <ProjectSearchModal
          open
          workspace={workspace}
          onClose={onClose}
          onOpenResult={onOpenResult}
          {...props}
        />
      </I18nProvider>
    </SettingsProvider>,
  );
  return { ...result, onOpenResult, onClose };
}

async function startSearch(query = "foo") {
  const input = screen.getByLabelText("Search for");
  fireEvent.change(input, { target: { value: query } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(mocks.startProjectSearch).toHaveBeenCalled());
  await act(async () => {
    await Promise.resolve();
  });
  const call = mocks.startProjectSearch.mock.calls.at(-1);
  return call?.[1] as (event: SearchEvent) => void;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.cancelProjectSearch.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ProjectSearchModal", () => {
  it("starts a search with filters, renders UTF-16 highlights and opens a result", async () => {
    mocks.startProjectSearch.mockImplementation(async (_request, handler) => {
      await Promise.resolve();
      // Handler is used by the test to emit events.
      void handler;
      return "search-1";
    });
    const { onOpenResult } = renderModal();
    fireEvent.change(screen.getByLabelText("File extensions"), {
      target: { value: ".RS, ts" },
    });
    fireEvent.click(screen.getByLabelText("Match case"));
    const emit = await startSearch("foo");

    expect(mocks.startProjectSearch).toHaveBeenCalledWith(
      { query: "foo", regex: false, caseSensitive: true, extensions: ["rs", "ts"] },
      expect.any(Function),
    );

    act(() => {
      emit({ type: "batch", matches: [russianMatch] });
    });
    expect(await screen.findByText("src/ru.txt:2")).toBeTruthy();
    const marks = document.querySelectorAll(".project-search__highlight");
    expect([...marks].map((mark) => mark.textContent)).toEqual(["foo", "foo"]);

    fireEvent.click(screen.getByRole("button", { name: "Open src/ru.txt at line 2" }));
    await waitFor(() => expect(onOpenResult).toHaveBeenCalledWith(russianMatch));
  });

  it("shows summary, skipped and truncated warnings, and empty results", async () => {
    mocks.startProjectSearch.mockResolvedValue("search-2");
    renderModal();
    const emit = await startSearch("missing");
    act(() => {
      emit({
        type: "done",
        status: "completed",
        reason: "resultLimit",
        totalMatches: 0,
        filesScanned: 4,
        skippedFiles: 2,
        truncated: true,
        elapsedMs: 12,
      });
    });
    expect(await screen.findByText("Matches: 0 · Files: 4")).toBeTruthy();
    expect(screen.getByText("No matches")).toBeTruthy();
    expect(
      screen.getByText("Skipped files: 2 (binary, non-text, larger than 4 MiB, links, or unreadable)."),
    ).toBeTruthy();
    expect(
      screen.getByText("Result limit reached: showing the first 0 matches."),
    ).toBeTruthy();
  });

  it("cancels the concrete running search and displays cancelled state", async () => {
    mocks.startProjectSearch.mockResolvedValue("search-42");
    renderModal();
    await startSearch("foo");
    fireEvent.click(screen.getByRole("button", { name: "Cancel search" }));
    await waitFor(() => expect(mocks.cancelProjectSearch).toHaveBeenCalledWith("search-42"));

    const emit = mocks.startProjectSearch.mock.calls[0]?.[1] as (event: SearchEvent) => void;
    act(() => {
      emit({
        type: "done",
        status: "cancelled",
        reason: "cancelled",
        totalMatches: 0,
        filesScanned: 0,
        skippedFiles: 0,
        truncated: false,
        elapsedMs: 3,
      });
    });
    expect(await screen.findByText("Search cancelled.")).toBeTruthy();
  });

  it("ignores stale events from the previous search after a new search starts", async () => {
    const handlers: Array<(event: SearchEvent) => void> = [];
    mocks.startProjectSearch.mockImplementation(async (_request, handler) => {
      handlers.push(handler as (event: SearchEvent) => void);
      return `search-${handlers.length}`;
    });
    renderModal();
    const firstEmit = await startSearch("old");
    const oldMatch: SearchMatch = {
      relativePath: "old.txt",
      lineNumber: 1,
      lineText: "old value",
      matchRanges: [{ start: 0, end: 3 }],
    };
    act(() => {
      firstEmit({ type: "batch", matches: [oldMatch] });
      firstEmit({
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
    expect(await screen.findByText("old.txt:1")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search for"), { target: { value: "new" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(handlers.length).toBe(2));
    expect(screen.queryByText("old.txt:1")).toBeNull();

    act(() => {
      firstEmit({ type: "batch", matches: [oldMatch] });
    });
    expect(screen.queryByText("old.txt:1")).toBeNull();

    const secondEmit = handlers[1]!;
    const newMatch: SearchMatch = {
      relativePath: "new.txt",
      lineNumber: 3,
      lineText: "new value",
      matchRanges: [{ start: 0, end: 3 }],
    };
    act(() => {
      secondEmit({ type: "batch", matches: [newMatch] });
    });
    expect(await screen.findByText("new.txt:3")).toBeTruthy();
    expect(screen.queryByText("old.txt:1")).toBeNull();
  });

  it("shows backend errors, allows retry, and disables search when there is no workspace", async () => {
    mocks.startProjectSearch.mockRejectedValue({
      code: "SEARCH_INVALID_REGEX",
      kind: "user",
      params: {},
    });
    const { unmount } = renderModal();
    await startSearch("(");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Invalid regular expression.",
    );
    // After a failed start the user can edit the query and try again.
    expect((screen.getByRole("button", { name: "Search" }) as HTMLButtonElement).disabled).toBe(false);
    unmount();

    renderModal({ workspace: null });
    expect(screen.getByText("Open a folder to search the project.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Search" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("cancels an active search when the dialog closes", async () => {
    mocks.startProjectSearch.mockResolvedValue("search-close");
    const { onClose } = renderModal();
    await startSearch("foo");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(mocks.cancelProjectSearch).toHaveBeenCalledWith("search-close"));
    expect(onClose).toHaveBeenCalled();
  });
});
