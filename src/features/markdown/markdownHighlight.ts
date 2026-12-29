import * as Prism from "prismjs";
import "prismjs/components/prism-bash.js";
import "prismjs/components/prism-c.js";
import "prismjs/components/prism-cpp.js";
import "prismjs/components/prism-csharp.js";
import "prismjs/components/prism-go.js";
import "prismjs/components/prism-java.js";
import "prismjs/components/prism-json.js";
import "prismjs/components/prism-markdown.js";
import "prismjs/components/prism-python.js";
import "prismjs/components/prism-rust.js";
import "prismjs/components/prism-sql.js";
import "prismjs/components/prism-toml.js";
import "prismjs/components/prism-typescript.js";
import "prismjs/components/prism-yaml.js";

export type HighlightPart = string | { type: string; children: HighlightPart[] };

const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "typescript",
  rs: "rust",
  py: "python",
  pyw: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  html: "markup",
  htm: "markup",
  xml: "markup",
  xsd: "markup",
  xsl: "markup",
  svg: "markup",
  cs: "csharp",
  c: "c",
  h: "c",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  hxx: "cpp",
  yml: "yaml",
  md: "markdown",
  markdown: "markdown",
  jsonc: "json",
  toml: "toml",
};

/** Resolves a fence language label to a loaded Prism grammar name. */
export function resolveHighlightLanguage(language: string | null | undefined): string | null {
  if (!language) return null;
  const normalized = language.trim().toLowerCase();
  if (!normalized) return null;
  const mapped = LANGUAGE_ALIASES[normalized] ?? normalized;
  return Object.prototype.hasOwnProperty.call(Prism.languages, mapped) ? mapped : null;
}

function convertNode(node: unknown): HighlightPart[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) {
    const result: HighlightPart[] = [];
    for (const item of node) result.push(...convertNode(item));
    return result;
  }
  if (node && typeof node === "object" && "type" in node) {
    const token = node as { type?: unknown; content?: unknown; alias?: unknown };
    if (typeof token.type !== "string") return [];
    const aliases = Array.isArray(token.alias)
      ? token.alias.filter((alias): alias is string => typeof alias === "string")
      : typeof token.alias === "string"
        ? [token.alias]
        : [];
    const className = [token.type, ...aliases].join(" ");
    return [{ type: className, children: convertNode(token.content) }];
  }
  return [];
}

/**
 * Tokenizes code for the preview using Prism grammars already bundled with
 * the frontend. Returns null when the language is unknown so callers can fall
 * back to plain text.
 */
export function highlightCode(
  code: string,
  language: string | null | undefined,
): HighlightPart[] | null {
  const resolved = resolveHighlightLanguage(language);
  if (!resolved) return null;
  const grammar = Prism.languages[resolved];
  if (!grammar) return null;
  try {
    const tokens = Prism.tokenize(code, grammar);
    return convertNode(tokens);
  } catch {
    return null;
  }
}
