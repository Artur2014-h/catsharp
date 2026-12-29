import { commands } from "../bindings";
import type {
  DirListing,
  DocSummary_Serialize,
  FileStat_Serialize,
  GrantRef,
  LoadedDocument_Serialize,
  NewEntryKind,
  SaveAsRequest_Deserialize,
  SaveRequest_Deserialize,
  SavedDocument,
  StampStatus,
  TextBlob,
  WorkspaceInfo,
} from "../bindings";
import { toAppError } from "./errors";

export type {
  DirListing,
  DocumentKind,
  FileStamp,
  FsEntry,
  FsEntryKind,
  GrantRef,
  LineEnding,
  NewEntryKind,
  StampStatus,
  TextBlob,
  TextEncoding,
  WorkspaceInfo,
} from "../bindings";

export type FileStat = FileStat_Serialize;
export type DocSummary = DocSummary_Serialize;
export type LoadedDocument = LoadedDocument_Serialize;
export type SaveRequest = SaveRequest_Deserialize;
export type SaveAsRequest = SaveAsRequest_Deserialize;
export type { SavedDocument };

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toAppError(error);
  }
}

async function callVoid(operation: () => Promise<null>): Promise<void> {
  await call(operation);
}

// ---- Workspace ----------------------------------------------------------

/** Opens the native folder picker; `null` means the user cancelled. */
export function pickWorkspace(): Promise<WorkspaceInfo | null> {
  return call(() => commands.workspacePick());
}

export function closeWorkspace(): Promise<void> {
  return callVoid(() => commands.workspaceClose());
}

/** Lists one directory lazily (workspace-relative path, `""` = root). */
export function listWorkspace(relDir: string): Promise<DirListing> {
  return call(() => commands.workspaceList(relDir));
}

export function statWorkspace(relPath: string): Promise<FileStat> {
  return call(() => commands.workspaceStat(relPath));
}

export function createWorkspaceEntry(
  parentRel: string,
  name: string,
  kind: NewEntryKind,
): Promise<import("../bindings").FsEntry> {
  return call(() => commands.workspaceCreate(parentRel, name, kind));
}

export function renameWorkspaceEntry(
  relPath: string,
  newName: string,
): Promise<import("../bindings").FsEntry> {
  return call(() => commands.workspaceRename(relPath, newName));
}

export function copyWorkspaceEntry(
  srcRel: string,
  destDirRel: string,
): Promise<import("../bindings").FsEntry> {
  return call(() => commands.workspaceCopy(srcRel, destDirRel));
}

export function moveWorkspaceEntry(
  srcRel: string,
  destDirRel: string,
): Promise<import("../bindings").FsEntry> {
  return call(() => commands.workspaceMove(srcRel, destDirRel));
}

export function deleteWorkspaceEntry(relPath: string): Promise<void> {
  return callVoid(() => commands.workspaceDelete(relPath));
}

// ---- Grants & external files -------------------------------------------

/** Native multi-file picker; returns short-lived one-shot grant references. */
export function pickExternalFiles(): Promise<GrantRef[]> {
  return call(() => commands.documentsPickFiles());
}

export function pickFilesForCompare(): Promise<[GrantRef, GrantRef] | null> {
  return call(() => commands.documentsPickForCompare());
}

/** Native single-file picker used by independent Diff selectors (File A / File B). */
export function pickSingleFileForCompare(): Promise<GrantRef | null> {
  return call(() => commands.documentsPickSingleFile());
}

export function statGrant(grantId: string): Promise<FileStat> {
  return call(() => commands.grantStat(grantId));
}

export function readGrantText(grantId: string): Promise<TextBlob> {
  return call(() => commands.grantReadText(grantId));
}

// ---- Documents ----------------------------------------------------------

export function openWorkspaceDocument(relPath: string): Promise<LoadedDocument> {
  return call(() => commands.documentOpenWorkspace(relPath));
}

export function openGrantDocument(grantId: string): Promise<LoadedDocument> {
  return call(() => commands.documentOpenGrant(grantId));
}

export function createUntitledDocument(): Promise<DocSummary> {
  return call(() => commands.documentCreateUntitled());
}

export function loadDocument(docId: string): Promise<LoadedDocument> {
  return call(() => commands.documentLoad(docId));
}

export function saveDocument(req: SaveRequest): Promise<SavedDocument> {
  return call(() => commands.documentSave(req));
}

/** Native Save As dialog; `null` means the user cancelled. */
export function saveDocumentAs(req: SaveAsRequest): Promise<SavedDocument | null> {
  return call(() => commands.documentSaveAs(req));
}

export function checkDocumentStamp(docId: string): Promise<StampStatus> {
  return call(() => commands.documentCheckStamp(docId));
}

export function closeDocument(docId: string): Promise<void> {
  return callVoid(() => commands.documentClose(docId));
}
