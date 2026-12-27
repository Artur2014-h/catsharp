import type { LoadedDocument } from "../../services/files";

export type DocumentLocationInfo = Pick<LoadedDocument, "kind" | "title" | "displayPath">;

/**
 * Returns only the directory part of a document's display path, so the editor
 * header never repeats the file name next to the document title.
 *
 * - Untitled documents have no meaningful path -> `null`.
 * - Workspace root files (`README.md`) -> `null` (the title already is the name).
 * - Workspace nested files (`src/README.md`) -> `src`.
 * - External files (`C:\work\README.md`) -> `C:\work`.
 */
export function documentDirectoryHint(document: DocumentLocationInfo): string | null {
  if (document.kind === "untitled") return null;
  const path = document.displayPath.trim();
  if (!path) return null;
  const separatorIndex = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (separatorIndex < 0) return null;
  const parent = path.slice(0, separatorIndex);
  if (!parent || parent === ".") return null;
  // Guard against a provider that already returned only the parent folder.
  if (parent.toLowerCase() === document.title.trim().toLowerCase()) return null;
  return parent;
}
