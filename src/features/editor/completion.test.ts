import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { LANGUAGE_KEYWORDS, createCatCompletionSource } from "./completion";
import { LANGUAGE_IDS } from "./languages";

function complete(doc: string, languageId: Parameters<typeof createCatCompletionSource>[0], explicit = false) {
  const state = EditorState.create({ doc });
  const source = createCatCompletionSource(languageId);
  return source(new CompletionContext(state, doc.length, explicit)) as CompletionResult | null;
}

describe("context completion without LSP", () => {
  it("provides keyword/standard-construct tables for every internal language", () => {
    expect(Object.keys(LANGUAGE_KEYWORDS).sort()).toEqual([...LANGUAGE_IDS].sort());
    expect(LANGUAGE_KEYWORDS.rust).toContain("fn");
    expect(LANGUAGE_KEYWORDS.python).toContain("def");
    expect(LANGUAGE_KEYWORDS.typescript).toContain("interface");
    expect(LANGUAGE_KEYWORDS.sql).toContain("SELECT");
  });

  it("suggests language keywords and current-document identifiers by prefix", () => {
    const rustDoc = "fn helper() {}\nlet customer = 1;\ncu";
    const rust = complete(rustDoc, "rust");
    expect(rust).not.toBeNull();
    const labels = rust?.options.map((option) => option.label) ?? [];
    expect(labels).toContain("customer");
    expect(labels).not.toContain("fn");
    expect(rust?.from).toBe(rustDoc.length - 2);

    const python = complete("def calculate_total():\n    return 1\nc", "python");
    expect(python?.options.map((option) => option.label)).toContain("calculate_total");
    expect(python?.options.map((option) => option.label)).toContain("class");
  });

  it("uses document identifiers as member suggestions after a dot/arrow/::", () => {
    const doc = "const alpha = 1;\nconst beta = 2;\nalpha.al";
    const result = complete(doc, "javascript");
    const options = result?.options ?? [];
    expect(options.map((option) => option.label)).toEqual(["alpha"]);
    expect(options[0]?.type).toBe("property");
    // Keyword tables are not offered in member context.
    expect(options.map((option) => option.label)).not.toContain("async");

    const rust = complete("struct Foo { bar: i32 }\nfn f(x: Foo) { x.ba", "rust");
    expect(rust?.options.map((option) => option.label)).toContain("bar");
    expect(rust?.options[0]?.type).toBe("property");
  });

  it("returns null for empty non-explicit input and supports explicit completion", () => {
    expect(complete("", "rust")).toBeNull();
    expect(complete("fn ", "rust")).toBeNull();
    const explicit = complete("", "javascript", true);
    expect(explicit?.options.map((option) => option.label)).toContain("function");
  });

  it("deduplicates identifiers and keeps the completion list bounded", () => {
    const many = Array.from({ length: 350 }, (_, index) => `identifier_${index}`).join("\n");
    const result = complete(`${many}\nident`, "plaintext");
    expect(result?.options.length).toBeLessThanOrEqual(300);
    const labels = result?.options.map((option) => option.label) ?? [];
    expect(new Set(labels).size).toBe(labels.length);
  });
});
