import MarkdownIt, { type Token } from "markdown-it";

const markdown = new MarkdownIt({
  // Raw HTML is parsed into dedicated tokens but is never rendered as HTML:
  // the React renderer shows raw tokens as plain text or drops them depending
  // on the safe `rawHtml` setting. No `dangerouslySetInnerHTML` is used.
  html: true,
  linkify: false,
  breaks: false,
  typographer: false,
  xhtmlOut: false,
});

export type MarkdownHeading = {
  level: number;
  text: string;
  slug: string;
  /** One-based line number of the heading in the source document. */
  line: number;
};

export type MarkdownTokenNode = {
  token: Token;
  children: MarkdownTokenNode[];
};

export type ParsedMarkdown = {
  tokens: Token[];
  tree: MarkdownTokenNode[];
  headings: MarkdownHeading[];
  hasContent: boolean;
};

/** GitHub-style heading slug that preserves Unicode letters and digits. */
export function slugifyHeading(text: string): string {
  const normalized = text.trim().toLowerCase().normalize("NFC");
  const cleaned = normalized
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "section";
}

function inlinePlainText(token: Token): string {
  const parts: string[] = [];
  const visit = (children: Token[] | null | undefined) => {
    for (const child of children ?? []) {
      switch (child.type) {
        case "text":
        case "code_inline":
          parts.push(child.content);
          break;
        case "image":
          parts.push(child.content);
          break;
        case "softbreak":
        case "hardbreak":
          parts.push(" ");
          break;
        case "html_inline":
          break;
        default:
          if (child.children && child.children.length > 0) visit(child.children);
          break;
      }
    }
  };
  visit(token.children);
  return parts.join("");
}

/** Assigns unique slugs to every heading token and returns heading metadata. */
export function indexMarkdownHeadings(tokens: Token[]): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  const used = new Set<string>();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token || token.type !== "heading_open") continue;
    const level = Number.parseInt(token.tag.slice(1), 10);
    if (!Number.isFinite(level) || level < 1 || level > 6) continue;
    const inline = tokens[index + 1];
    const text = inline && inline.type === "inline" ? inlinePlainText(inline) : "";
    const base = slugifyHeading(text);
    let slug = base;
    let suffix = 1;
    while (used.has(slug)) {
      slug = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(slug);
    token.meta = {
      ...(token.meta && typeof token.meta === "object" ? token.meta : {}),
      headingSlug: slug,
    };
    const line = Array.isArray(token.map) && typeof token.map[0] === "number" ? token.map[0] + 1 : 1;
    headings.push({ level, text, slug, line });
  }
  return headings;
}

/**
 * Detects GitHub-style task list markers in the first inline paragraph of a
 * list item and strips the marker text, attaching `taskChecked` metadata.
 */
export function applyTaskListMetadata(tokens: Token[]): void {
  for (let index = 0; index < tokens.length; index += 1) {
    const item = tokens[index];
    if (!item || item.type !== "list_item_open") continue;
    let cursor = index + 1;
    while (
      cursor < tokens.length &&
      tokens[cursor]?.type !== "list_item_close" &&
      tokens[cursor]?.type !== "inline"
    ) {
      const type = tokens[cursor]?.type;
      if (
        type === "bullet_list_open" ||
        type === "ordered_list_open" ||
        type === "list_item_open"
      ) {
        break;
      }
      cursor += 1;
    }
    const inline = tokens[cursor];
    if (!inline || inline.type !== "inline" || !inline.children) continue;
    const first = inline.children[0];
    if (!first || first.type !== "text") continue;
    const match = /^\[([ xX])\](?:\s+|$)/.exec(first.content);
    if (!match) continue;
    const checked = match[1]?.toLowerCase() === "x";
    first.content = first.content.slice(match[0].length);
    if (first.content.length === 0) inline.children.shift();
    item.meta = {
      ...(item.meta && typeof item.meta === "object" ? item.meta : {}),
      taskChecked: checked,
    };
  }
}

export function buildTokenTree(tokens: Token[]): MarkdownTokenNode[] {
  const root: MarkdownTokenNode = {
    token: { type: "root", nesting: 0 } as Token,
    children: [],
  };
  const stack: MarkdownTokenNode[] = [root];
  for (const token of tokens) {
    if (token.nesting === -1) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const node: MarkdownTokenNode = {
      token,
      children:
        token.children && token.children.length > 0
          ? buildTokenTree(token.children)
          : [],
    };
    stack[stack.length - 1]?.children.push(node);
    if (token.nesting === 1) stack.push(node);
  }
  return root.children;
}

/** Parses Markdown once for preview rendering and Outline navigation. */
export function parseMarkdown(source: string): ParsedMarkdown {
  const env = {};
  const tokens = markdown.parse(source, env);
  applyTaskListMetadata(tokens);
  const headings = indexMarkdownHeadings(tokens);
  const tree = buildTokenTree(tokens);
  return {
    tokens,
    tree,
    headings,
    hasContent: tokens.length > 0,
  };
}

/** Lightweight heading extraction used by the Outline Tool View. */
export function extractMarkdownHeadings(source: string): MarkdownHeading[] {
  const tokens = markdown.parse(source, {});
  return indexMarkdownHeadings(tokens);
}

/** Plain text content of an inline token (used for image alt fallbacks). */
export function inlineTokenText(token: Token | undefined): string {
  return token ? inlinePlainText(token) : "";
}
