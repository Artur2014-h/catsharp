import { describe, expect, it } from "vitest";

import { parseExtensionFilter, splitHighlightedLine } from "./searchHighlight";

describe("project search highlight helpers", () => {
  it("highlights multiple UTF-16 ranges including Russian text and surrogate pairs", () => {
    const line = "😀 foo бар foo";
    const segments = splitHighlightedLine(line, [
      { start: 3, end: 6 },
      { start: 11, end: 14 },
    ]);
    expect(segments).toEqual([
      { text: "😀 ", highlighted: false },
      { text: "foo", highlighted: true },
      { text: " бар ", highlighted: false },
      { text: "foo", highlighted: true },
    ]);
    expect(segments.map((segment) => segment.text).join("")).toBe(line);
  });

  it("handles empty lines, plain text and overlapping or out-of-range ranges", () => {
    expect(splitHighlightedLine("", [])).toEqual([]);
    expect(splitHighlightedLine("text", [])).toEqual([{ text: "text", highlighted: false }]);
    expect(splitHighlightedLine("abcdef", [{ start: 1, end: 4 }, { start: 3, end: 9 }])).toEqual([
      { text: "a", highlighted: false },
      { text: "bcd", highlighted: true },
      { text: "ef", highlighted: true },
    ]);
    expect(splitHighlightedLine("abc", [{ start: 5, end: 8 }])).toEqual([
      { text: "abc", highlighted: false },
    ]);
  });

  it("parses comma and whitespace separated extensions", () => {
    expect(parseExtensionFilter(" .RS, ts  md; .rs\njson ")).toEqual(["rs", "ts", "md", "json"]);
    expect(parseExtensionFilter("  ")).toEqual([]);
  });
});
