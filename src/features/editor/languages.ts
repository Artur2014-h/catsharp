import type { Extension } from "@codemirror/state";

import type { MessageKey } from "../../i18n";

/** All internal language IDs required by Q-07 (19 IDs across 16 groups). */
export const LANGUAGE_IDS = [
  "rust",
  "c",
  "cpp",
  "csharp",
  "python",
  "javascript",
  "typescript",
  "html",
  "css",
  "java",
  "go",
  "php",
  "sql",
  "json",
  "yaml",
  "toml",
  "xml",
  "markdown",
  "plaintext",
] as const;

export type LanguageId = (typeof LANGUAGE_IDS)[number];

export const LANGUAGE_LABEL_KEYS: Record<LanguageId, MessageKey> = {
  rust: "editor.language.rust",
  c: "editor.language.c",
  cpp: "editor.language.cpp",
  csharp: "editor.language.csharp",
  python: "editor.language.python",
  javascript: "editor.language.javascript",
  typescript: "editor.language.typescript",
  html: "editor.language.html",
  css: "editor.language.css",
  java: "editor.language.java",
  go: "editor.language.go",
  php: "editor.language.php",
  sql: "editor.language.sql",
  json: "editor.language.json",
  yaml: "editor.language.yaml",
  toml: "editor.language.toml",
  xml: "editor.language.xml",
  markdown: "editor.language.markdown",
  plaintext: "editor.language.plaintext",
};

export const LANGUAGE_BY_EXTENSION: Readonly<Record<string, LanguageId>> = {
  rs: "rust",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  hxx: "cpp",
  cs: "csharp",
  py: "python",
  pyw: "python",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "typescript",
  html: "html",
  htm: "html",
  css: "css",
  java: "java",
  go: "go",
  php: "php",
  sql: "sql",
  json: "json",
  jsonc: "json",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  xml: "xml",
  xsd: "xml",
  xsl: "xml",
  svg: "xml",
  md: "markdown",
  markdown: "markdown",
  mdown: "markdown",
  mkd: "markdown",
  mkdn: "markdown",
};

/** Languages covered by the three approved external formatters (Q-23). */
export const FORMATTABLE_LANGUAGE_IDS: ReadonlySet<LanguageId> = new Set<LanguageId>([
  "rust",
  "python",
  "javascript",
  "typescript",
  "json",
  "css",
  "html",
  "markdown",
]);

/** Maps a document title/path to one of the 19 internal language IDs. */
export function detectLanguageId(fileNameOrPath: string): LanguageId {
  const base = fileNameOrPath.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "plaintext";
  const extension = base.slice(dot + 1).toLowerCase();
  return LANGUAGE_BY_EXTENSION[extension] ?? "plaintext";
}

/** A manual tab override always wins; otherwise the file name decides. */
export function resolveLanguageId(fileNameOrPath: string, override: LanguageId | null): LanguageId {
  return override ?? detectLanguageId(fileNameOrPath);
}

export function canFormatLanguage(languageId: LanguageId): boolean {
  return FORMATTABLE_LANGUAGE_IDS.has(languageId);
}

export function isJsxFileName(fileNameOrPath: string): boolean {
  return /\.(jsx|tsx)$/i.test(fileNameOrPath);
}

/**
 * Loads one CodeMirror language extension on demand (no eager grammar bundle).
 * C and C++ share the Lezer C++ package but keep separate IDs and manual
 * selection; C#/Go/TOML use StreamLanguage modes from the internal set.
 */
export async function loadLanguageExtension(
  languageId: LanguageId,
  fileNameOrPath: string,
): Promise<Extension> {
  switch (languageId) {
    case "rust": {
      const { rust } = await import("@codemirror/lang-rust");
      return rust();
    }
    case "c":
    case "cpp": {
      const { cpp } = await import("@codemirror/lang-cpp");
      return cpp();
    }
    case "csharp": {
      const [{ StreamLanguage }, { csharp }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/clike"),
      ]);
      return StreamLanguage.define(csharp);
    }
    case "go": {
      const [{ StreamLanguage }, { go }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/go"),
      ]);
      return StreamLanguage.define(go);
    }
    case "python": {
      const { python } = await import("@codemirror/lang-python");
      return python();
    }
    case "javascript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return javascript({ jsx: isJsxFileName(fileNameOrPath), typescript: false });
    }
    case "typescript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return javascript({ jsx: isJsxFileName(fileNameOrPath), typescript: true });
    }
    case "html": {
      const { html } = await import("@codemirror/lang-html");
      return html();
    }
    case "css": {
      const { css } = await import("@codemirror/lang-css");
      return css();
    }
    case "java": {
      const { java } = await import("@codemirror/lang-java");
      return java();
    }
    case "php": {
      const { php } = await import("@codemirror/lang-php");
      return php();
    }
    case "sql": {
      const { sql } = await import("@codemirror/lang-sql");
      return sql();
    }
    case "json": {
      const { json } = await import("@codemirror/lang-json");
      return json();
    }
    case "yaml": {
      const { yaml } = await import("@codemirror/lang-yaml");
      return yaml();
    }
    case "toml": {
      const [{ StreamLanguage }, { toml }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/toml"),
      ]);
      return StreamLanguage.define(toml);
    }
    case "xml": {
      const { xml } = await import("@codemirror/lang-xml");
      return xml();
    }
    case "markdown": {
      const { markdown } = await import("@codemirror/lang-markdown");
      return markdown();
    }
    case "plaintext":
      return [];
  }
}
