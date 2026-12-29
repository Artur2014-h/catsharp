import { describe, expect, it } from "vitest";

import {
  FORMATTABLE_LANGUAGE_IDS,
  LANGUAGE_IDS,
  LANGUAGE_LABEL_KEYS,
  canFormatLanguage,
  detectLanguageId,
  loadLanguageExtension,
  resolveLanguageId,
} from "./languages";

describe("editor language registry", () => {
  it("defines all 19 internal IDs with localization keys", () => {
    expect(LANGUAGE_IDS).toHaveLength(19);
    expect(new Set(LANGUAGE_IDS).size).toBe(19);
    for (const id of LANGUAGE_IDS) {
      expect(LANGUAGE_LABEL_KEYS[id]).toBeTruthy();
    }
    // C and C++ are separate IDs, as are JavaScript and TypeScript.
    expect(LANGUAGE_IDS).toContain("c");
    expect(LANGUAGE_IDS).toContain("cpp");
    expect(LANGUAGE_IDS).toContain("javascript");
    expect(LANGUAGE_IDS).toContain("typescript");
    expect(LANGUAGE_IDS).toContain("html");
    expect(LANGUAGE_IDS).toContain("css");
  });

  it("detects every extension group, including ambiguous .h/.hpp rules", () => {
    const cases: Array<[string, string]> = [
      ["main.rs", "rust"],
      ["main.c", "c"],
      ["include/header.h", "c"],
      ["main.cpp", "cpp"],
      ["main.cc", "cpp"],
      ["main.cxx", "cpp"],
      ["include/header.hpp", "cpp"],
      ["include/header.hh", "cpp"],
      ["include/header.hxx", "cpp"],
      ["Program.cs", "csharp"],
      ["script.py", "python"],
      ["script.pyw", "python"],
      ["app.js", "javascript"],
      ["app.mjs", "javascript"],
      ["app.cjs", "javascript"],
      ["app.jsx", "javascript"],
      ["app.ts", "typescript"],
      ["app.mts", "typescript"],
      ["app.cts", "typescript"],
      ["app.tsx", "typescript"],
      ["index.html", "html"],
      ["index.htm", "html"],
      ["style.css", "css"],
      ["Main.java", "java"],
      ["main.go", "go"],
      ["index.php", "php"],
      ["query.sql", "sql"],
      ["data.json", "json"],
      ["settings.jsonc", "json"],
      ["config.yaml", "yaml"],
      ["config.yml", "yaml"],
      ["Cargo.toml", "toml"],
      ["layout.xml", "xml"],
      ["schema.xsd", "xml"],
      ["style.xsl", "xml"],
      ["image.svg", "xml"],
      ["README.md", "markdown"],
      ["NOTES.markdown", "markdown"],
      ["readme.mdown", "markdown"],
      ["notes.mkd", "markdown"],
      ["doc.mkdn", "markdown"],
      ["LICENSE", "plaintext"],
      ["file.unknown", "plaintext"],
      ["file.", "plaintext"],
      ["C:\\work\\src\\MAIN.RS", "rust"],
    ];
    for (const [name, expected] of cases) {
      expect(detectLanguageId(name), name).toBe(expected);
    }
  });

  it("uses the per-tab override before file-name detection", () => {
    expect(resolveLanguageId("notes.txt", null)).toBe("plaintext");
    expect(resolveLanguageId("notes.txt", "rust")).toBe("rust");
    expect(resolveLanguageId("main.c", "cpp")).toBe("cpp");
    expect(resolveLanguageId("main.cpp", "c")).toBe("c");
  });

  it("supports only the three approved formatter families", () => {
    const formattable = LANGUAGE_IDS.filter((id) => canFormatLanguage(id));
    expect(formattable).toEqual([
      "rust",
      "python",
      "javascript",
      "typescript",
      "html",
      "css",
      "json",
      "markdown",
    ]);
    expect(FORMATTABLE_LANGUAGE_IDS.size).toBe(8);
    expect(canFormatLanguage("cpp")).toBe(false);
    expect(canFormatLanguage("csharp")).toBe(false);
  });

  it("loads CodeMirror language extensions lazily for all IDs", async () => {
    for (const id of LANGUAGE_IDS) {
      const extension = await loadLanguageExtension(id, `sample.${id}`);
      expect(extension, id).toBeDefined();
    }
    // JSX/TSX file hints are accepted without changing the internal ID.
    expect(await loadLanguageExtension("typescript", "Component.tsx")).toBeDefined();
    expect(await loadLanguageExtension("javascript", "Component.jsx")).toBeDefined();
  }, 30_000);
});
