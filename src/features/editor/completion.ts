import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";

import type { LanguageId } from "./languages";

/**
 * Built-in keyword/standard-construct tables (Q-09). They are intentionally
 * static: cat# has no LSP and no Tree-sitter; language grammars still provide
 * highlighting while completion combines these tables, the current document
 * identifiers and the syntactic member-access context.
 */
export const LANGUAGE_KEYWORDS: Readonly<Record<LanguageId, readonly string[]>> = {
  rust: [
    "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum", "extern",
    "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod", "move", "mut", "pub",
    "ref", "return", "self", "Self", "static", "struct", "super", "trait", "true", "type", "unsafe",
    "use", "where", "while", "String", "Vec", "Option", "Result", "Some", "None", "Ok", "Err", "Box",
  ],
  c: [
    "auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum",
    "extern", "float", "for", "goto", "if", "inline", "int", "long", "register", "restrict", "return",
    "short", "signed", "sizeof", "static", "struct", "switch", "typedef", "union", "unsigned", "void",
    "volatile", "while", "NULL", "size_t", "bool",
  ],
  cpp: [
    "alignas", "auto", "bool", "break", "case", "catch", "char", "class", "const", "constexpr",
    "continue", "default", "delete", "do", "double", "else", "enum", "explicit", "extern", "false",
    "float", "for", "friend", "if", "inline", "int", "long", "namespace", "new", "noexcept", "nullptr",
    "operator", "private", "protected", "public", "return", "short", "signed", "sizeof", "static",
    "struct", "switch", "template", "this", "throw", "true", "try", "typedef", "typename", "union",
    "unsigned", "using", "virtual", "void", "volatile", "while", "std", "string", "vector",
  ],
  csharp: [
    "abstract", "as", "async", "await", "base", "bool", "break", "byte", "case", "catch", "char",
    "checked", "class", "const", "continue", "decimal", "default", "delegate", "do", "double", "else",
    "enum", "event", "explicit", "extern", "false", "finally", "fixed", "float", "for", "foreach",
    "get", "goto", "if", "implicit", "in", "int", "interface", "internal", "is", "lock", "long",
    "namespace", "new", "null", "object", "operator", "out", "override", "params", "private",
    "protected", "public", "readonly", "record", "ref", "return", "set", "short", "static", "string",
    "struct", "switch", "this", "throw", "true", "try", "typeof", "uint", "ulong", "unchecked",
    "using", "var", "virtual", "void", "while", "yield",
  ],
  python: [
    "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else",
    "except", "False", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda",
    "None", "nonlocal", "not", "or", "pass", "raise", "return", "True", "try", "while", "with",
    "yield", "print", "len", "range", "enumerate", "int", "str", "list", "dict", "set", "tuple",
  ],
  javascript: [
    "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger", "default",
    "delete", "do", "else", "export", "extends", "false", "finally", "for", "function", "if", "import",
    "in", "instanceof", "let", "new", "null", "of", "return", "static", "super", "switch", "this",
    "throw", "true", "try", "typeof", "undefined", "var", "void", "while", "with", "yield", "console",
    "document", "window", "Promise", "Array", "Object", "Map", "Set", "JSON",
  ],
  typescript: [
    "abstract", "any", "as", "async", "await", "boolean", "break", "case", "catch", "class", "const",
    "constructor", "continue", "declare", "default", "delete", "do", "else", "enum", "export",
    "extends", "false", "finally", "for", "from", "function", "get", "if", "implements", "import",
    "in", "infer", "instanceof", "interface", "is", "keyof", "let", "module", "namespace", "never",
    "new", "null", "number", "of", "private", "protected", "public", "readonly", "return", "set",
    "static", "string", "super", "switch", "symbol", "this", "throw", "true", "try", "type", "typeof",
    "undefined", "unknown", "var", "void", "while", "yield", "Promise", "Record", "Partial",
  ],
  html: [
    "html", "head", "body", "title", "meta", "link", "script", "style", "div", "span", "header",
    "footer", "main", "section", "article", "nav", "form", "input", "button", "label", "select",
    "option", "table", "thead", "tbody", "tr", "td", "th", "ul", "ol", "li", "a", "img", "p", "h1",
    "h2", "h3", "class", "id", "href", "src", "alt", "type", "value", "name",
  ],
  css: [
    "color", "background", "background-color", "border", "margin", "padding", "display", "flex",
    "grid", "position", "top", "right", "bottom", "left", "width", "height", "max-width", "min-width",
    "font-family", "font-size", "font-weight", "line-height", "text-align", "gap", "align-items",
    "justify-content", "overflow", "cursor", "opacity", "z-index", "transition", "transform",
  ],
  java: [
    "abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const",
    "continue", "default", "do", "double", "else", "enum", "extends", "final", "finally", "float",
    "for", "if", "implements", "import", "instanceof", "int", "interface", "long", "native", "new",
    "null", "package", "private", "protected", "public", "record", "return", "short", "static",
    "strictfp", "super", "switch", "synchronized", "this", "throw", "throws", "transient", "true",
    "false", "try", "var", "void", "volatile", "while", "String", "System", "List", "Map",
  ],
  go: [
    "break", "case", "chan", "const", "continue", "default", "defer", "else", "fallthrough", "for",
    "func", "go", "goto", "if", "import", "interface", "map", "package", "range", "return", "select",
    "struct", "switch", "type", "var", "bool", "byte", "error", "float64", "int", "int64", "rune",
    "string", "nil", "true", "false", "make", "new", "len", "append", "fmt",
  ],
  php: [
    "abstract", "and", "array", "as", "break", "callable", "case", "catch", "class", "clone", "const",
    "continue", "declare", "default", "do", "echo", "else", "elseif", "empty", "enddeclare", "endfor",
    "endforeach", "endif", "endswitch", "endwhile", "enum", "extends", "final", "finally", "fn", "for",
    "foreach", "function", "global", "if", "implements", "include", "instanceof", "interface", "isset",
    "list", "match", "namespace", "new", "null", "or", "print", "private", "protected", "public",
    "readonly", "require", "return", "static", "switch", "throw", "trait", "true", "false", "try",
    "unset", "use", "var", "while", "yield", "string", "int", "float", "bool",
  ],
  sql: [
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE",
    "TABLE", "ALTER", "DROP", "INDEX", "VIEW", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "OUTER",
    "ON", "AS", "AND", "OR", "NOT", "NULL", "IS", "IN", "EXISTS", "BETWEEN", "LIKE", "ORDER", "BY",
    "GROUP", "HAVING", "LIMIT", "OFFSET", "DISTINCT", "UNION", "ALL", "CASE", "WHEN", "THEN", "ELSE",
    "END", "PRIMARY", "KEY", "FOREIGN", "REFERENCES", "DEFAULT", "COUNT", "SUM", "AVG", "MIN", "MAX",
  ],
  json: ["true", "false", "null"],
  yaml: ["true", "false", "null", "yes", "no", "on", "off"],
  toml: ["true", "false"],
  xml: ["xml", "version", "encoding", "standalone", "xmlns", "xmlns:xsi", "xsi:noNamespaceSchemaLocation"],
  markdown: ["#", "##", "###", "- ", "* ", "1. ", "> ", "```", "---", "**bold**", "*italic*", "[text](url)"],
  plaintext: [],
};

const IDENTIFIER_RE = /[A-Za-z_$][\w$]*/g;
const MAX_DOCUMENT_IDENTIFIERS = 200;

function collectDocumentIdentifiers(text: string, excludeFrom: number, excludeTo: number, exclude: string): Completion[] {
  const seen = new Set<string>();
  const options: Completion[] = [];
  // Large documents only contribute a bounded slice; completion never blocks on huge files (Q-33).
  const source = text.length > 256 * 1024 ? text.slice(0, 256 * 1024) : text;
  IDENTIFIER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IDENTIFIER_RE.exec(source)) !== null) {
    const word = match[0];
    const start = match.index;
    if (start >= excludeFrom && start < excludeTo) continue;
    if (word === exclude || word.length < 2 || seen.has(word)) continue;
    seen.add(word);
    options.push({ label: word, type: "variable" });
    if (options.length >= MAX_DOCUMENT_IDENTIFIERS) break;
  }
  return options;
}

/**
 * Context-aware completion source:
 * - language keyword / standard construct table for the active language;
 * - identifiers collected from the current document;
 * - member-access context after `.`, `->` or `::` prefers document identifiers
 *   (type information/LSP is intentionally absent).
 */
export function createCatCompletionSource(languageId: LanguageId): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[\w$]*/);
    const typed = word?.text ?? "";
    if (!context.explicit && typed.length === 0) return null;
    const from = word?.from ?? context.pos;
    const line = context.state.doc.lineAt(context.pos);
    const beforeCursor = line.text.slice(0, context.pos - line.from);
    const memberAccess = /(?:\.|->|::)\s*[\w$]*$/.test(beforeCursor);
    const prefix = typed.toLowerCase();

    const keywords: Completion[] = memberAccess
      ? []
      : LANGUAGE_KEYWORDS[languageId].map((label) => ({ label, type: "keyword" }));
    const identifiers = collectDocumentIdentifiers(
      context.state.doc.toString(),
      from,
      context.pos,
      typed,
    ).map((option): Completion => (memberAccess ? { ...option, type: "property" } : option));

    const seen = new Set<string>();
    const options: Completion[] = [];
    for (const option of [...keywords, ...identifiers]) {
      if (seen.has(option.label)) continue;
      if (!option.label.toLowerCase().startsWith(prefix)) continue;
      seen.add(option.label);
      options.push(option);
      if (options.length >= 300) break;
    }
    if (options.length === 0) return null;
    return {
      from,
      options,
      validFor: /^[\w$]*$/,
    };
  };
}
