import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import { DEFAULT_SETTINGS, SettingsProvider } from "../../stores/settings";
import type { GitBranches, GitStatus } from "../../services/git";
import { GitTool, type GitToolProps, type GitViewState } from "./GitTool";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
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
}));

vi.mock("../../services/settings", () => ({
  getSettings: mocks.getSettings,
  saveSettings: vi.fn(async (settings) => settings),
}));

vi.mock("../../services/git", () => ({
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
}));

const probeFixture = {
  available: true,
  version: "2.51.0",
  repoRoot: "C:\\work\\demo",
  branch: "main",
  reason: null,
};

function makeStatus(files: GitStatus["files"] = []): GitStatus {
  return {
    branch: "main",
    upstream: "origin/main",
    detached: false,
    ahead: 1,
    behind: 2,
    files,
  };
}

const file = (
  path: string,
  overrides: Partial<GitStatus["files"][number]> = {},
): GitStatus["files"][number] => ({
  path,
  origPath: null,
  indexStatus: ".",
  worktreeStatus: ".",
  staged: false,
  unstaged: false,
  untracked: false,
  conflicted: false,
  ...overrides,
});

const branchesFixture: GitBranches = {
  current: "main",
  local: [
    { name: "feature/test", isCurrent: false, upstream: null },
    { name: "main", isCurrent: true, upstream: "origin/main" },
  ],
  remote: [{ name: "origin/main", isCurrent: false, upstream: null }],
};

const commitA = {
  hash: "a".repeat(40),
  shortHash: "aaaaaaa",
  authorName: "Cat Tester",
  authorEmail: "cat@example.com",
  date: "2026-12-28T10:00:00+00:00",
  subject: "Latest change",
  body: "Body line",
};
const commitB = {
  hash: "b".repeat(40),
  shortHash: "bbbbbbb",
  authorName: "Cat Tester",
  authorEmail: "cat@example.com",
  date: "2026-12-27T10:00:00+00:00",
  subject: "Older change",
  body: "",
};
const commitC = {
  hash: "c".repeat(40),
  shortHash: "ccccccc",
  authorName: "Cat Tester",
  authorEmail: "cat@example.com",
  date: "2026-12-26T10:00:00+00:00",
  subject: "Oldest change",
  body: "",
};

function renderTool(props: Partial<GitToolProps> = {}) {
  const onViewStateChange = vi.fn();
  const onOpenDiff = vi.fn();
  const result = render(
    <SettingsProvider>
      <I18nProvider>
        <GitTool
          workspace={{ rootPath: "C:\\work\\demo" }}
          active
          onViewStateChange={onViewStateChange}
          onOpenDiff={onOpenDiff}
          {...props}
        />
      </I18nProvider>
    </SettingsProvider>,
  );
  return { ...result, onViewStateChange, onOpenDiff };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSettings.mockReturnValue(new Promise(() => {}));
  mocks.probeGit.mockResolvedValue(probeFixture);
  mocks.getGitStatus.mockResolvedValue(makeStatus());
  mocks.getGitBranches.mockResolvedValue(branchesFixture);
  mocks.getGitRemotes.mockResolvedValue([]);
  mocks.getGitHistory.mockResolvedValue({ commits: [], nextBeforeHash: null });
  mocks.getCommitFiles.mockResolvedValue([]);
  mocks.stagePaths.mockImplementation(async () => makeStatus());
  mocks.unstagePaths.mockImplementation(async () => makeStatus());
  mocks.discardPaths.mockImplementation(async () => makeStatus());
  mocks.commitChanges.mockResolvedValue({
    commitHash: "1".repeat(40),
    status: makeStatus(),
  });
  mocks.createBranch.mockResolvedValue(branchesFixture);
  mocks.deleteBranch.mockResolvedValue(branchesFixture);
  mocks.checkoutBranch.mockResolvedValue(makeStatus());
  mocks.fetchRemote.mockResolvedValue({ status: "ok", summary: "Fetched origin" });
  mocks.pullRemote.mockResolvedValue({ status: "ok", summary: "Already up to date." });
  mocks.pushRemote.mockResolvedValue({ status: "ok", summary: "Everything up-to-date" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GitTool", () => {
  it("explains missing Git, missing workspace and non-repository folders", async () => {
    mocks.probeGit.mockResolvedValueOnce({
      available: false,
      version: null,
      repoRoot: null,
      branch: null,
      reason: "not_found",
    });
    const first = renderTool();
    expect(
      await first.findByText(
        "Git was not found. Install Git or set the Git executable path in Settings.",
      ),
    ).toBeTruthy();
    first.unmount();

    mocks.probeGit.mockResolvedValueOnce({
      available: true,
      version: "2.51.0",
      repoRoot: null,
      branch: null,
      reason: "not_repository",
    });
    const second = renderTool();
    expect(
      await second.findByText("The open folder is not inside a Git repository."),
    ).toBeTruthy();
  });

  it("loads on activation, renders grouped status and supports stage, unstage, diff, discard and commit", async () => {
    const dirty = makeStatus([
      file("conflict.txt", {
        conflicted: true,
        staged: true,
        unstaged: true,
        indexStatus: "U",
        worktreeStatus: "U",
      }),
      file("src/app.ts", { staged: true, unstaged: true, indexStatus: "M", worktreeStatus: "M" }),
      file("new.txt", { staged: true, indexStatus: "A", worktreeStatus: "." }),
      file("renamed.txt", {
        staged: true,
        indexStatus: "R",
        worktreeStatus: ".",
        origPath: "old.txt",
      }),
      file("only-unstaged.txt", { unstaged: true, indexStatus: ".", worktreeStatus: "M" }),
      file("файл с пробелом.txt", { untracked: true, indexStatus: "?", worktreeStatus: "?" }),
    ]);
    mocks.getGitStatus.mockResolvedValue(dirty);
    mocks.stagePaths.mockResolvedValue(dirty);
    mocks.unstagePaths.mockResolvedValue(dirty);
    mocks.discardPaths.mockResolvedValue(dirty);

    const { rerender, onOpenDiff } = renderTool({ active: false });
    expect(mocks.probeGit).not.toHaveBeenCalled();
    rerender(
      <SettingsProvider>
        <I18nProvider>
          <GitTool workspace={{ rootPath: "C:\\work\\demo" }} active onOpenDiff={onOpenDiff} />
        </I18nProvider>
      </SettingsProvider>,
    );
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    expect(await screen.findByText("Conflicts (1)")).toBeTruthy();
    expect(screen.getByText("Staged (3)")).toBeTruthy();
    expect(screen.getByText("Changes (1)")).toBeTruthy();
    expect(screen.getByText("Untracked (1)")).toBeTruthy();
    expect(screen.getByRole("button", { name: /renamed\.txt/ })).toBeTruthy();
    expect(screen.getByText("from old.txt")).toBeTruthy();
    expect(screen.getByText("↑1 ↓2")).toBeTruthy();

    // Filter narrows the list by path.
    fireEvent.change(screen.getByLabelText("Filter files"), { target: { value: "app" } });
    expect(screen.queryByRole("button", { name: /new\.txt/ })).toBeNull();
    expect(screen.getByRole("button", { name: /src\/app\.ts/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter files"), { target: { value: "" } });

    // Selected file opens each diff scope.
    fireEvent.click(screen.getByRole("button", { name: /src\/app\.ts/ }));
    fireEvent.click(screen.getByRole("button", { name: "Changes diff" }));
    expect(onOpenDiff).toHaveBeenLastCalledWith({
      kind: "git-worktree",
      path: "src/app.ts",
      scope: "working",
    });
    fireEvent.click(screen.getByRole("button", { name: "Staged diff" }));
    expect(onOpenDiff).toHaveBeenLastCalledWith({
      kind: "git-worktree",
      path: "src/app.ts",
      scope: "staged",
    });
    fireEvent.click(screen.getByRole("button", { name: "Diff vs HEAD" }));
    expect(onOpenDiff).toHaveBeenLastCalledWith({
      kind: "git-worktree",
      path: "src/app.ts",
      scope: "head",
    });

    fireEvent.click(screen.getByRole("button", { name: "Stage" }));
    await waitFor(() => expect(mocks.stagePaths).toHaveBeenCalledWith(["src/app.ts"]));
    // Status stayed dirty from the mock, so select again to exercise unstage.
    fireEvent.click(await screen.findByRole("button", { name: /src\/app\.ts/ }));
    fireEvent.click(screen.getByRole("button", { name: "Unstage" }));
    await waitFor(() => expect(mocks.unstagePaths).toHaveBeenCalledWith(["src/app.ts"]));

    // Discard requires confirmation in a modal.
    fireEvent.click(await screen.findByRole("button", { name: /src\/app\.ts/ }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    const modal = await screen.findByRole("dialog", { name: "Discard changes" });
    expect(within(modal).getByText(/src\/app\.ts/)).toBeTruthy();
    expect(mocks.discardPaths).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(mocks.discardPaths).toHaveBeenCalledWith(["src/app.ts"]));

    // Commit requires a non-empty message and clears it after success.
    mocks.getGitStatus.mockResolvedValue(dirty);
    await waitFor(() => expect(screen.getByRole("button", { name: /src\/app\.ts/ })).toBeTruthy());
    const commitButton = () =>
      screen.getByRole("button", { name: "Commit" }) as HTMLButtonElement;
    expect(commitButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Commit message"), {
      target: { value: "  make changes  " },
    });
    expect(commitButton().disabled).toBe(false);
    fireEvent.click(commitButton());
    await waitFor(() => expect(mocks.commitChanges).toHaveBeenCalledWith("  make changes  "));
    expect(await screen.findByText("Committed 1111111.")).toBeTruthy();
    expect((screen.getByLabelText("Commit message") as HTMLTextAreaElement).value).toBe("");

    // Refresh reloads the dirty status, then Stage all / Unstage all send
    // every applicable path.
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    mocks.getGitStatus.mockResolvedValue(dirty);
    mocks.stagePaths.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /only-unstaged\.txt/ })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Stage all" }));
    await waitFor(() => expect(mocks.stagePaths).toHaveBeenCalled());
    expect(mocks.stagePaths.mock.calls[0]?.[0]).toContain("only-unstaged.txt");
    expect(mocks.stagePaths.mock.calls[0]?.[0]).toContain("файл с пробелом.txt");
    mocks.unstagePaths.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Unstage all" }));
    await waitFor(() => expect(mocks.unstagePaths).toHaveBeenCalled());
    expect(mocks.unstagePaths.mock.calls[0]?.[0]).toContain("src/app.ts");
    expect(mocks.unstagePaths.mock.calls[0]?.[0]).not.toContain("conflict.txt");
  });

  it("creates, switches and deletes branches with confirmation", async () => {
    mocks.getGitBranches.mockResolvedValue(branchesFixture);
    const created: GitBranches = {
      ...branchesFixture,
      local: [...branchesFixture.local, { name: "new-branch", isCurrent: false, upstream: null }],
    };
    mocks.createBranch.mockResolvedValue(created);
    mocks.deleteBranch.mockResolvedValue({
      ...branchesFixture,
      local: branchesFixture.local.filter((branch) => branch.name !== "feature/test"),
    });
    renderTool();
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: "Branches" }));
    expect(await screen.findByText("Local branches")).toBeTruthy();
    await waitFor(() => expect(mocks.getGitBranches).toHaveBeenCalled());
    expect(screen.getByText("Remote branches")).toBeTruthy();
    expect(screen.getByText("origin/main")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("New branch name"), {
      target: { value: "new-branch" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mocks.createBranch).toHaveBeenCalledWith("new-branch"));
    expect(await screen.findByText("Created branch “new-branch”.")).toBeTruthy();

    const featureRow = screen.getByText("feature/test").closest("li") as HTMLElement;
    fireEvent.click(within(featureRow).getByRole("button", { name: "Switch" }));
    await waitFor(() => expect(mocks.checkoutBranch).toHaveBeenCalledWith("feature/test"));
    expect(await screen.findByText("Switched to “feature/test”.")).toBeTruthy();

    const featureRow2 = screen.getByText("feature/test").closest("li") as HTMLElement;
    fireEvent.click(within(featureRow2).getByRole("button", { name: "Delete" }));
    const modal = await screen.findByRole("dialog", { name: "Delete branch" });
    expect(within(modal).getByText(/feature\/test/)).toBeTruthy();
    expect(mocks.deleteBranch).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.deleteBranch).toHaveBeenCalledWith("feature/test"));
    expect(await screen.findByText("Deleted branch “feature/test”.")).toBeTruthy();
  });

  it("loads history pages, shows commit files and opens commit and two-commit diffs", async () => {
    mocks.getGitHistory
      .mockResolvedValueOnce({ commits: [commitA, commitB], nextBeforeHash: "cursor" })
      .mockResolvedValueOnce({ commits: [commitC], nextBeforeHash: null });
    mocks.getCommitFiles.mockImplementation(async (hash: string) => [
      {
        path: hash === commitA.hash ? "src/a.ts" : "src/b.ts",
        origPath: hash === commitA.hash ? "src/old.ts" : null,
        status: hash === commitA.hash ? "M" : "A",
      },
    ]);
    const { onOpenDiff } = renderTool();
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    await waitFor(() => expect(mocks.getGitHistory).toHaveBeenCalledWith(30, null));
    expect(await screen.findByRole("button", { name: /Latest change/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Older change/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Latest change/ }));
    await waitFor(() => expect(mocks.getCommitFiles).toHaveBeenCalledWith(commitA.hash));
    expect(await screen.findByText("Body line")).toBeTruthy();
    expect(screen.getByText("from src/old.ts")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Diff" }));
    expect(onOpenDiff).toHaveBeenLastCalledWith({
      kind: "git-commit",
      hash: commitA.hash,
      path: "src/a.ts",
    });

    fireEvent.click(screen.getByRole("button", { name: "Compare from this commit" }));
    fireEvent.click(screen.getByRole("button", { name: /Older change/ }));
    await waitFor(() => expect(mocks.getCommitFiles).toHaveBeenCalledWith(commitB.hash));
    expect(await screen.findByText("Comparing aaaaaaa → bbbbbbb")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Diff" }));
    expect(onOpenDiff).toHaveBeenLastCalledWith({
      kind: "git-commits",
      leftHash: commitA.hash,
      rightHash: commitB.hash,
      path: "src/b.ts",
    });

    fireEvent.click(screen.getByRole("button", { name: "Clear base" }));
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(mocks.getGitHistory).toHaveBeenCalledWith(30, "cursor"));
    expect(await screen.findByRole("button", { name: /Oldest change/ })).toBeTruthy();
  });

  it("shows redacted remotes, performs explicit fetch/pull/push and reports errors", async () => {
    mocks.getGitRemotes.mockResolvedValue([
      {
        name: "origin",
        fetchUrl: "https://***@example.invalid/repo.git",
        pushUrl: "https://***@example.invalid/repo.git",
      },
    ]);
    mocks.fetchRemote.mockResolvedValue({ status: "ok", summary: "Fetched origin" });
    mocks.pullRemote.mockResolvedValue({ status: "ok", summary: "Already up to date." });
    mocks.pushRemote.mockRejectedValueOnce({
      code: "GIT_CONFLICT",
      kind: "user",
      params: {},
    });
    const { onViewStateChange } = renderTool();
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: "Remotes" }));
    await waitFor(() => expect(mocks.getGitRemotes).toHaveBeenCalled());
    expect(await screen.findByText("https://***@example.invalid/repo.git")).toBeTruthy();
    expect(
      screen.queryByText(/secret|token/i),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Fetch" }));
    await waitFor(() => expect(mocks.fetchRemote).toHaveBeenCalled());
    expect(await screen.findByText("Fetched origin")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Push" }));
    await waitFor(() => expect(mocks.pushRemote).toHaveBeenCalled());
    expect(
      await screen.findByText("Git reported a conflict or local changes that block this operation."),
    ).toBeTruthy();
    // Conflict refreshes status so conflicted files become visible.
    await waitFor(() => expect(mocks.getGitStatus.mock.calls.length).toBeGreaterThan(1));

    await waitFor(() =>
      expect(
        onViewStateChange.mock.calls.some((call) => (call[0] as GitViewState).tab === "remotes"),
      ).toBe(true),
    );
  });

  it("applies Git display, confirmation and post-operation refresh settings", async () => {
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      git: {
        ...DEFAULT_SETTINGS.git,
        autoRefresh: false,
        showUntracked: false,
        showBranchDetails: false,
        confirmDestructive: false,
        autoRefreshAfterOperations: false,
      },
    });
    const status = makeStatus([
      file("src/app.ts", { unstaged: true, indexStatus: ".", worktreeStatus: "M" }),
      file("new.txt", { untracked: true, indexStatus: "?", worktreeStatus: "?" }),
    ]);
    mocks.getGitStatus.mockResolvedValue(status);
    mocks.stagePaths.mockResolvedValue(status);
    mocks.discardPaths.mockResolvedValue(status);
    renderTool();

    // Wait until the tracked row is rendered and settings have been applied.
    expect(await screen.findByRole("button", { name: /src\/app\.ts/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: /new\.txt/ })).toBeNull());
    expect(screen.queryByText("Untracked (1)")).toBeNull();
    expect(screen.queryByText("↑1 ↓2")).toBeNull();

    // Stage all only includes visible (non-filtered) files.
    fireEvent.click(screen.getByRole("button", { name: "Stage all" }));
    await waitFor(() => expect(mocks.stagePaths).toHaveBeenCalledWith(["src/app.ts"]));

    // Destructive actions run immediately when confirmation is disabled.
    fireEvent.click(screen.getByRole("button", { name: /src\/app\.ts/ }));
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Discard" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(mocks.discardPaths).toHaveBeenCalledWith(["src/app.ts"]));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Branch details (upstream) are hidden too.
    fireEvent.click(screen.getByRole("tab", { name: "Branches" }));
    expect(await screen.findByText("Local branches")).toBeTruthy();
    expect(screen.queryByText(/tracks origin\/main/)).toBeNull();

    // Deleting a branch skips the confirmation modal and no extra branch
    // reload happens after the operation when post-operation refresh is off.
    await waitFor(() => expect(mocks.getGitBranches).toHaveBeenCalledTimes(1));
    const featureRow = screen.getByText("feature/test").closest("li") as HTMLElement;
    fireEvent.click(within(featureRow).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.deleteBranch).toHaveBeenCalledWith("feature/test"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.getGitBranches).toHaveBeenCalledTimes(1);

    // Switching branches does not reload branches afterwards either.
    const featureRow2 = screen.getByText("feature/test").closest("li") as HTMLElement;
    await waitFor(() =>
      expect(
        (within(featureRow2).getByRole("button", { name: "Switch" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(within(featureRow2).getByRole("button", { name: "Switch" }));
    await waitFor(() => expect(mocks.checkoutBranch).toHaveBeenCalledWith("feature/test"));
    expect(mocks.getGitBranches).toHaveBeenCalledTimes(1);
  });

  it("periodically refreshes only local status when auto-refresh is enabled", async () => {
    const intervals: Array<{ handler: TimerHandler; delay: number }> = [];
    vi.spyOn(window, "setInterval").mockImplementation(
      ((handler: TimerHandler, delay?: number) => {
        intervals.push({ handler, delay: delay ?? 0 });
        return 999 as unknown as number;
      }) as typeof window.setInterval,
    );
    vi.spyOn(window, "clearInterval").mockImplementation(() => undefined);
    mocks.getSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      git: {
        ...DEFAULT_SETTINGS.git,
        autoRefresh: true,
        refreshIntervalSeconds: 7,
        showUntracked: false,
      },
    });
    const status = makeStatus([
      file("src/app.ts", { unstaged: true, indexStatus: ".", worktreeStatus: "M" }),
      file("new.txt", { untracked: true, indexStatus: "?", worktreeStatus: "?" }),
    ]);
    mocks.getGitStatus.mockResolvedValue(status);
    renderTool();
    expect(await screen.findByRole("button", { name: /src\/app\.ts/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: /new\.txt/ })).toBeNull());

    await waitFor(() => expect(intervals.some((entry) => entry.delay === 7000)).toBe(true));
    const scheduled = [...intervals].reverse().find((entry) => entry.delay === 7000);
    expect(scheduled).toBeTruthy();
    const callsBefore = mocks.getGitStatus.mock.calls.length;
    act(() => {
      (scheduled?.handler as () => void)();
    });
    await waitFor(() =>
      expect(mocks.getGitStatus.mock.calls.length).toBeGreaterThan(callsBefore),
    );
    // Auto refresh never performs network operations.
    expect(mocks.fetchRemote).not.toHaveBeenCalled();
    expect(mocks.pullRemote).not.toHaveBeenCalled();
    expect(mocks.pushRemote).not.toHaveBeenCalled();
  });

  it("restores the saved tab, selected file and filter from the session", async () => {
    const dirty = makeStatus([file("notes.txt", { unstaged: true, worktreeStatus: "M", indexStatus: "." })]);
    mocks.getGitStatus.mockResolvedValue(dirty);
    renderTool({
      initialViewState: {
        tab: "changes",
        selectedPath: "notes.txt",
        filter: "notes",
        scrollTop: 0,
        baseCommitHash: null,
        selectedCommitHash: null,
      },
    });
    await waitFor(() => expect(mocks.getGitStatus).toHaveBeenCalled());
    expect((screen.getByLabelText("Filter files") as HTMLInputElement).value).toBe("notes");
    expect(await screen.findByLabelText("Selected file: notes.txt")).toBeTruthy();
  });
});
