import { describe, expect, it } from "vitest";

import type { DiffRow } from "../../services/diff";
import {
  buildDiffPresentation,
  findLineIndex,
  intralineSegments,
  mapRowsToOriginalTexts,
  normalizeWhitespaceForDiff,
  splitSourceLines,
  utf8ByteLength,
} from "./diffRender";

describe("diffRender helpers", () => {
  it("normalizes whitespace per line without changing line count", () => {
    expect(normalizeWhitespaceForDiff("a  b\tc\r\n  d e  \n")).toBe("a b c\nd e\n");
    expect(normalizeWhitespaceForDiff("")).toBe("");
    expect(normalizeWhitespaceForDiff("a\n\nb")).toBe("a\n\nb");
  });

  it("splits source lines for LF, CRLF and trailing newlines", () => {
    expect(splitSourceLines("")).toEqual([]);
    expect(splitSourceLines("a\nb\n")).toEqual(["a", "b"]);
    expect(splitSourceLines("a\r\nb\r\n")).toEqual(["a", "b"]);
    expect(splitSourceLines("a\nb")).toEqual(["a", "b"]);
    expect(splitSourceLines("\n")).toEqual([""]);
  });

  it("computes UTF-8 byte lengths including unicode", () => {
    expect(utf8ByteLength("")).toBe(0);
    expect(utf8ByteLength("abc")).toBe(3);
    expect(utf8ByteLength("привет")).toBe(12);
    expect(utf8ByteLength("😀")).toBe(4);
  });

  it("maps normalized diff rows back to original line text", () => {
    const rows: DiffRow[] = [
      { kind: "equal", oldLine: 1, newLine: 1, oldText: "a b", newText: null },
      { kind: "change", oldLine: 2, newLine: 2, oldText: "old", newText: "new" },
    ];
    const mapped = mapRowsToOriginalTexts(rows, "a   b\nold\n", "a b\nnew\n");
    expect(mapped[0]?.oldText).toBe("a   b");
    expect(mapped[0]?.newText).toBe("a b");
    expect(mapped[1]?.oldText).toBe("old");
    expect(mapped[1]?.newText).toBe("new");
  });

  it("highlights only the differing middle span and preserves unicode", () => {
    const parts = intralineSegments("const x = 1;", "const x = 2;");
    expect(parts.oldParts).toEqual([
      { text: "const x = ", highlight: false },
      { text: "1", highlight: true },
      { text: ";", highlight: false },
    ]);
    expect(parts.newParts[1]).toEqual({ text: "2", highlight: true });

    const emoji = intralineSegments("😀 one", "😀 two");
    expect(emoji.newParts.map((part) => part.text).join("")).toBe("😀 two");
    expect(emoji.newParts.find((part) => part.highlight)?.text).toBe("two");
  });

  it("builds unified lines and change blocks for navigation", () => {
    const rows: DiffRow[] = [
      { kind: "equal", oldLine: 1, newLine: 1, oldText: "same", newText: "same" },
      { kind: "change", oldLine: 2, newLine: 2, oldText: "old", newText: "new" },
      { kind: "add", oldLine: null, newLine: 3, oldText: null, newText: "added" },
      { kind: "equal", oldLine: 3, newLine: 4, oldText: "tail", newText: "tail" },
      { kind: "delete", oldLine: 4, newLine: null, oldText: "gone", newText: null },
    ];
    const presentation = buildDiffPresentation(rows);
    expect(presentation.unified).toHaveLength(6);
    expect(presentation.unified.map((line) => line.marker).join("")).toBe(" -++ -");
    expect(presentation.splitChangeStarts).toEqual([1, 4]);
    expect(presentation.unifiedChangeStarts).toEqual([1, 5]);
    expect(presentation.unified[1]?.pairId).toBe(1);
    expect(presentation.unified[2]?.pairId).toBe(1);
    expect(presentation.maxChars).toBe(5);
    expect(findLineIndex(presentation, rows, "split", 3)).toBe(2);
    expect(findLineIndex(presentation, rows, "unified", 4)).toBe(4);
    expect(findLineIndex(presentation, rows, "unified", 99)).toBe(-1);
  });
});
