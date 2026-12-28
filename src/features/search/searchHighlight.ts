import type { SearchRange } from "../../services/search";

export type HighlightSegment = {
  text: string;
  highlighted: boolean;
};

/**
 * Splits a line into plain and highlighted segments using UTF-16 offsets.
 * JavaScript string indices are UTF-16 code units, matching the backend
 * `match_ranges` contract (Russian text and surrogate pairs stay intact).
 */
export function splitHighlightedLine(
  lineText: string,
  ranges: readonly SearchRange[],
): HighlightSegment[] {
  const length = lineText.length;
  const normalized = ranges
    .map((range) => {
      const start = Math.max(0, Math.min(length, Math.trunc(range.start)));
      const end = Math.max(0, Math.min(length, Math.trunc(range.end)));
      return { start, end };
    })
    .filter((range) => range.end > range.start)
    .sort((left, right) => left.start - right.start || left.end - right.end);

  if (normalized.length === 0) {
    return length === 0 ? [] : [{ text: lineText, highlighted: false }];
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const range of normalized) {
    const start = Math.max(range.start, cursor);
    if (range.end <= start) continue;
    if (start > cursor) {
      segments.push({ text: lineText.slice(cursor, start), highlighted: false });
    }
    segments.push({ text: lineText.slice(start, range.end), highlighted: true });
    cursor = range.end;
  }
  if (cursor < length) {
    segments.push({ text: lineText.slice(cursor), highlighted: false });
  }
  return segments;
}

/** Parses comma/whitespace separated extensions, stripping leading dots. */
export function parseExtensionFilter(input: string): string[] {
  const result: string[] = [];
  for (const raw of input.split(/[\s,;]+/)) {
    const extension = raw.trim().replace(/^\.+/, "").toLowerCase();
    if (extension.length > 0 && !result.includes(extension)) result.push(extension);
  }
  return result;
}
