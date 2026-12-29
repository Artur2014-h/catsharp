import { describe, expect, it } from "vitest";

import { highlightCode, resolveHighlightLanguage, type HighlightPart } from "./markdownHighlight";

function flatten(parts: HighlightPart[]): HighlightPart[] {
  const result: HighlightPart[] = [];
  for (const part of parts) {
    if (typeof part === "string") result.push(part);
    else result.push({ type: part.type, children: flatten(part.children) });
  }
  return result;
}

describe("Markdown code highlighting", () => {
  it("maps common aliases to loaded Prism grammars", () => {
    expect(resolveHighlightLanguage("js")).toBe("javascript");
    expect(resolveHighlightLanguage("ts")).toBe("typescript");
    expect(resolveHighlightLanguage("rs")).toBe("rust");
    expect(resolveHighlightLanguage("c")).toBe("c");
    expect(resolveHighlightLanguage("HTML")).toBe("markup");
    expect(resolveHighlightLanguage("unknown-lang")).toBeNull();
    expect(resolveHighlightLanguage(null)).toBeNull();
  });

  it("tokenizes Rust and TypeScript while unknown languages fall back", () => {
    const rust = highlightCode("fn main() { let x = 1; }", "rust");
    expect(rust).not.toBeNull();
    const types = flatten(rust ?? []).filter(
      (part): part is { type: string; children: HighlightPart[] } => typeof part !== "string",
    );
    expect(types.some((part) => part.type === "keyword")).toBe(true);

    const ts = highlightCode("const value: number = 42;", "ts");
    expect(ts).not.toBeNull();
    expect(flatten(ts ?? []).some((part) => typeof part !== "string" && part.type.includes("keyword"))).toBe(true);

    expect(highlightCode("fn main() {}", "no-such-language")).toBeNull();
    expect(highlightCode("any text", null)).toBeNull();
  });
});
