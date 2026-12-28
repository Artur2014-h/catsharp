import { SearchQuery } from "@codemirror/search";
import type { EditorState, Text } from "@codemirror/state";

export type SearchOptions = {
  caseSensitive: boolean;
  regexp: boolean;
  wholeWord: boolean;
};

export type SearchMatch = {
  from: number;
  to: number;
};

export function buildSearchQuery(
  search: string,
  replace: string,
  options: SearchOptions,
): SearchQuery {
  return new SearchQuery({
    search,
    replace,
    caseSensitive: options.caseSensitive,
    regexp: options.regexp,
    wholeWord: options.wholeWord,
    literal: false,
  });
}

function docText(stateOrDoc: EditorState | Text): Text {
  return "doc" in stateOrDoc ? stateOrDoc.doc : stateOrDoc;
}

/** Collects non-overlapping matches in document order. */
export function collectMatches(
  stateOrDoc: EditorState | Text,
  query: SearchQuery,
  from = 0,
  to?: number,
): SearchMatch[] {
  if (!query.valid || query.search.length === 0) return [];
  const doc = docText(stateOrDoc);
  const end = to ?? doc.length;
  const matches: SearchMatch[] = [];
  const cursor = query.getCursor(doc, from, end);
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    matches.push({ from: next.value.from, to: next.value.to });
    if (next.value.from === next.value.to) {
      // Zero-length regular-expression matches still advance via the cursor.
      // Guard against an unexpectedly non-advancing iterator.
      if (matches.length > doc.length + 1) break;
    }
  }
  return matches;
}

export function countMatches(stateOrDoc: EditorState | Text, query: SearchQuery): number {
  return collectMatches(stateOrDoc, query).length;
}

/**
 * Finds the next (or previous) match relative to `position` and wraps around.
 */
export function findMatch(
  state: EditorState,
  query: SearchQuery,
  position: number,
  backwards = false,
): SearchMatch | null {
  const matches = collectMatches(state, query);
  if (matches.length === 0) return null;
  if (!backwards) {
    return matches.find((match) => match.from >= position) ?? matches[0] ?? null;
  }
  const reversed = [...matches].reverse();
  return reversed.find((match) => match.to <= position) ?? reversed[0] ?? null;
}

function expandReplacement(
  query: SearchQuery,
  doc: Text,
  match: SearchMatch,
): string {
  if (!query.regexp) {
    return query.replace
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t");
  }
  const source = doc.sliceString(match.from, match.to);
  const flags = query.caseSensitive ? "" : "i";
  let regex: RegExp;
  try {
    regex = new RegExp(query.search, flags);
  } catch {
    return query.replace;
  }
  const result = regex.exec(source);
  if (!result) return query.replace;
  return query.replace.replace(/\$(\$|&|\d+)/g, (_all, token: string) => {
    if (token === "$") return "$";
    if (token === "&") return result[0] ?? "";
    const index = Number.parseInt(token, 10);
    return result[index] ?? "";
  });
}

export function replacementFor(
  query: SearchQuery,
  doc: Text,
  match: SearchMatch,
): string {
  return expandReplacement(query, doc, match);
}
