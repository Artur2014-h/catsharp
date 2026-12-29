import { commands } from "../bindings";
import type {
  BranchInfo_Serialize,
  DiffPair_Serialize,
  GitBranches_Serialize,
  GitChangedFile_Serialize,
  GitCommit,
  GitCommitResult_Serialize,
  GitDiffScope,
  GitFileStatus_Serialize,
  GitOperationResult,
  GitProbe_Serialize,
  GitRemote,
  GitStatus_Serialize,
  HistoryPage_Serialize,
  TextBlob,
} from "../bindings";
import { toAppError } from "./errors";

export type GitProbe = GitProbe_Serialize;
export type GitStatus = GitStatus_Serialize;
export type GitFileStatus = GitFileStatus_Serialize;
export type GitBranches = GitBranches_Serialize;
export type BranchInfo = BranchInfo_Serialize;
export type GitChangedFile = GitChangedFile_Serialize;
export type GitCommitEntry = GitCommit;
export type HistoryPage = HistoryPage_Serialize;
export type GitCommitResult = GitCommitResult_Serialize;
export type GitDiffPair = DiffPair_Serialize;
export type GitRemoteInfo = GitRemote;
export type { GitDiffScope, GitOperationResult, TextBlob };

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toAppError(error);
  }
}

export async function probeGit(): Promise<GitProbe> {
  return call(() => commands.gitProbe());
}

export async function getGitStatus(): Promise<GitStatus> {
  return call(() => commands.gitStatus());
}

export async function getGitBranches(): Promise<GitBranches> {
  return call(() => commands.gitBranches());
}

export async function stagePaths(paths: string[]): Promise<GitStatus> {
  return call(() => commands.gitStage(paths));
}

export async function unstagePaths(paths: string[]): Promise<GitStatus> {
  return call(() => commands.gitUnstage(paths));
}

export async function discardPaths(paths: string[]): Promise<GitStatus> {
  return call(() => commands.gitDiscard(paths));
}

export async function commitChanges(message: string): Promise<GitCommitResult> {
  return call(() => commands.gitCommit(message));
}

export async function createBranch(name: string): Promise<GitBranches> {
  return call(() => commands.gitBranchCreate(name));
}

export async function deleteBranch(name: string): Promise<GitBranches> {
  return call(() => commands.gitBranchDelete(name));
}

export async function checkoutBranch(branch: string): Promise<GitStatus> {
  return call(() => commands.gitCheckout(branch));
}

export async function getGitRemotes(): Promise<GitRemoteInfo[]> {
  return call(() => commands.gitRemotes());
}

export async function fetchRemote(): Promise<GitOperationResult> {
  return call(() => commands.gitFetch());
}

export async function pullRemote(): Promise<GitOperationResult> {
  return call(() => commands.gitPull());
}

export async function pushRemote(): Promise<GitOperationResult> {
  return call(() => commands.gitPush());
}

export async function cancelGit(): Promise<void> {
  await call(() => commands.gitCancel());
}

export async function getGitHistory(
  limit: number,
  beforeHash: string | null,
): Promise<HistoryPage> {
  return call(() => commands.gitHistory(limit, beforeHash));
}

export async function getCommitFiles(hash: string): Promise<GitChangedFile[]> {
  return call(() => commands.gitCommitFiles(hash));
}

export async function getWorktreeDiff(
  path: string,
  scope: GitDiffScope,
): Promise<GitDiffPair> {
  return call(() => commands.gitWorktreeDiff(path, scope));
}

export async function getCommitDiff(hash: string, path: string): Promise<GitDiffPair> {
  return call(() => commands.gitCommitDiff(hash, path));
}

export async function compareCommits(
  leftHash: string,
  rightHash: string,
  path: string,
): Promise<GitDiffPair> {
  return call(() => commands.gitCompareCommits(leftHash, rightHash, path));
}
