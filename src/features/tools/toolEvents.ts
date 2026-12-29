import type { GitDiffScope } from "../../services/git";

/** Git → Diff navigation target raised from the Git tool. */
export type GitDiffTarget =
  | { kind: "git-worktree"; path: string; scope: GitDiffScope }
  | { kind: "git-commit"; hash: string; path: string }
  | { kind: "git-commits"; leftHash: string; rightHash: string; path: string };

let requestCounter = 0;

export function nextDiffRequestId(): number {
  requestCounter += 1;
  return requestCounter;
}
