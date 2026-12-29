import type { DiffRow } from "../../services/diff";

export const DIFF_ROW_HEIGHT = 20;
export const DIFF_LARGE_WARNING_BYTES = 2 * 1024 * 1024;
export const DIFF_MAX_SIDE_BYTES = 32 * 1024 * 1024;
const MAX_WIDTH_CHARS = 2000;

export type IntralineSegment = {
  text: string;
  highlight: boolean;
};

export type IntralineParts = {
  oldParts: IntralineSegment[];
  newParts: IntralineSegment[];
};

export type UnifiedLine = {
  kind: "equal" | "add" | "delete";
  marker: " " | "+" | "-";
  oldLine: number | null;
  newLine: number | null;
  text: string;
  /** Index into the source rows for change pairs (used for intraline highlight). */
  pairId: number | null;
};

export type DiffPresentation = {
  unified: UnifiedLine[];
  splitChangeStarts: number[];
  unifiedChangeStarts: number[];
  maxChars: number;
};

/** UTF-8 byte length used for diff size limits and confirmations. */
export function utf8ByteLength(text: string): number {
  if (text.length === 0) return 0;
  return new TextEncoder().encode(text).length;
}

/** Collapses runs of whitespace per line without changing the line count. */
export function normalizeWhitespaceForDiff(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " "))
    .join("\n");
}

/** Splits text into display lines the same way the Rust diff engine does. */
export function splitSourceLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (normalized === "") return [];
  const lines = normalized.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * Reattaches original (not whitespace-normalized) line text to diff rows by
 * line number. When whitespace is ignored, the backend computes alignment on
 * normalized text and the UI still displays the user's real lines.
 */
export function mapRowsToOriginalTexts(
  rows: DiffRow[],
  leftText: string,
  rightText: string,
): DiffRow[] {
  const leftLines = splitSourceLines(leftText);
  const rightLines = splitSourceLines(rightText);
  return rows.map((row) => ({
    ...row,
    oldText:
      row.oldLine != null && row.oldLine >= 1 && row.oldLine <= leftLines.length
        ? (leftLines[row.oldLine - 1] ?? row.oldText ?? null)
        : (row.oldText ?? null),
    newText:
      row.newLine != null && row.newLine >= 1 && row.newLine <= rightLines.length
        ? (rightLines[row.newLine - 1] ?? row.newText ?? null)
        : (row.newText ?? null),
  }));
}

function segmentChars(chars: string[], start: number, end: number): IntralineSegment[] {
  const parts: IntralineSegment[] = [];
  const prefix = chars.slice(0, start).join("");
  const middle = chars.slice(start, end).join("");
  const suffix = chars.slice(end).join("");
  if (prefix) parts.push({ text: prefix, highlight: false });
  if (middle) parts.push({ text: middle, highlight: true });
  if (suffix) parts.push({ text: suffix, highlight: false });
  return parts;
}

/** Highlights only the differing middle span of a changed line pair. */
export function intralineSegments(oldText: string, newText: string): IntralineParts {
  const oldChars = Array.from(oldText);
  const newChars = Array.from(newText);
  let prefix = 0;
  while (
    prefix < oldChars.length &&
    prefix < newChars.length &&
    oldChars[prefix] === newChars[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < oldChars.length - prefix &&
    suffix < newChars.length - prefix &&
    oldChars[oldChars.length - 1 - suffix] === newChars[newChars.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return {
    oldParts: segmentChars(oldChars, prefix, oldChars.length - suffix),
    newParts: segmentChars(newChars, prefix, newChars.length - suffix),
  };
}

export function buildDiffPresentation(rows: DiffRow[]): DiffPresentation {
  const unified: UnifiedLine[] = [];
  const splitChangeStarts: number[] = [];
  const unifiedChangeStarts: number[] = [];
  let maxChars = 0;
  let inChangeBlock = false;

  const consider = (text: string | null) => {
    if (!text) return;
    maxChars = Math.max(maxChars, Math.min(MAX_WIDTH_CHARS, Array.from(text).length));
  };

  rows.forEach((row, index) => {
    consider(row.oldText ?? null);
    consider(row.newText ?? null);
    if (row.kind === "equal") {
      inChangeBlock = false;
      unified.push({
        kind: "equal",
        marker: " ",
        oldLine: row.oldLine ?? null,
        newLine: row.newLine ?? null,
        text: row.oldText ?? row.newText ?? "",
        pairId: null,
      });
      return;
    }
    if (!inChangeBlock) {
      inChangeBlock = true;
      splitChangeStarts.push(index);
      unifiedChangeStarts.push(unified.length);
    }
    if (row.kind === "delete") {
      unified.push({
        kind: "delete",
        marker: "-",
        oldLine: row.oldLine ?? null,
        newLine: null,
        text: row.oldText ?? "",
        pairId: null,
      });
    } else if (row.kind === "add") {
      unified.push({
        kind: "add",
        marker: "+",
        oldLine: null,
        newLine: row.newLine ?? null,
        text: row.newText ?? "",
        pairId: null,
      });
    } else {
      unified.push({
        kind: "delete",
        marker: "-",
        oldLine: row.oldLine ?? null,
        newLine: null,
        text: row.oldText ?? "",
        pairId: index,
      });
      unified.push({
        kind: "add",
        marker: "+",
        oldLine: null,
        newLine: row.newLine ?? null,
        text: row.newText ?? "",
        pairId: index,
      });
    }
  });

  return { unified, splitChangeStarts, unifiedChangeStarts, maxChars };
}

export function findLineIndex(
  presentation: DiffPresentation,
  rows: DiffRow[],
  mode: "split" | "unified",
  lineNumber: number,
): number {
  if (mode === "split") {
    return rows.findIndex((row) => row.oldLine === lineNumber || row.newLine === lineNumber);
  }
  return presentation.unified.findIndex(
    (line) => line.oldLine === lineNumber || line.newLine === lineNumber,
  );
}
