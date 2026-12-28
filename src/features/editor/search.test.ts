import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import {
  buildSearchQuery,
  collectMatches,
  countMatches,
  findMatch,
  replacementFor,
} from "./search";

function state(doc: string): EditorState {
  return EditorState.create({ doc });
}

describe("document search engine", () => {
  it("finds matches with case, whole-word and regular-expression options", () => {
    const doc = state("Alpha alpha alphabet alpha");
    const insensitive = buildSearchQuery("alpha", "", {
      caseSensitive: false,
      regexp: false,
      wholeWord: false,
    });
    expect(countMatches(doc, insensitive)).toBe(4);
    const sensitive = buildSearchQuery("alpha", "", {
      caseSensitive: true,
      regexp: false,
      wholeWord: false,
    });
    expect(countMatches(doc, sensitive)).toBe(3);
    const wholeWord = buildSearchQuery("alpha", "", {
      caseSensitive: true,
      regexp: false,
      wholeWord: true,
    });
    expect(collectMatches(doc, wholeWord)).toEqual([
      { from: 6, to: 11 },
      { from: 21, to: 26 },
    ]);
    const regex = buildSearchQuery("\\balpha\\b", "", {
      caseSensitive: true,
      regexp: true,
      wholeWord: false,
    });
    expect(countMatches(doc, regex)).toBe(2);
  });

  it("handles empty and invalid queries without matching", () => {
    const doc = state("alpha");
    const empty = buildSearchQuery("", "", {
      caseSensitive: false,
      regexp: false,
      wholeWord: false,
    });
    expect(empty.search).toBe("");
    expect(empty.valid).toBe(false);
    expect(countMatches(doc, empty)).toBe(0);
    const invalid = buildSearchQuery("(", "", {
      caseSensitive: false,
      regexp: true,
      wholeWord: false,
    });
    expect(invalid.valid).toBe(false);
    expect(findMatch(doc, invalid, 0, false)).toBeNull();
  });

  it("moves next/previous with wrap-around and expands regex replacements", () => {
    const doc = state("one two one");
    const query = buildSearchQuery("one", "", {
      caseSensitive: true,
      regexp: false,
      wholeWord: false,
    });
    expect(findMatch(doc, query, 3, false)).toEqual({ from: 8, to: 11 });
    expect(findMatch(doc, query, 11, false)).toEqual({ from: 0, to: 3 });
    expect(findMatch(doc, query, 0, true)).toEqual({ from: 8, to: 11 });
    const regex = buildSearchQuery("(\\w+) (\\w+)", "$2-$1", {
      caseSensitive: true,
      regexp: true,
      wholeWord: false,
    });
    const match = findMatch(doc, regex, 0, false);
    expect(match).toEqual({ from: 0, to: 7 });
    expect(replacementFor(regex, doc.doc, match!)).toBe("two-one");
  });
});
