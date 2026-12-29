import { describe, expect, it } from "vitest";

import {
  applyTaskListMetadata,
  extractMarkdownHeadings,
  parseMarkdown,
  slugifyHeading,
} from "./markdown";

describe("Markdown parser helpers", () => {
  it("extracts H1-H6 headings with hierarchy, Unicode, duplicates and source lines", () => {
    const source = [
      "# Title",
      "",
      "## Раздел",
      "",
      "## Раздел",
      "",
      "### Подраздел с пробелами",
      "",
      "#### H4",
      "##### H5",
      "###### H6",
      "",
      "#",
    ].join("\n");
    const headings = extractMarkdownHeadings(source);
    expect(headings.map((heading) => [heading.level, heading.text])).toEqual([
      [1, "Title"],
      [2, "Раздел"],
      [2, "Раздел"],
      [3, "Подраздел с пробелами"],
      [4, "H4"],
      [5, "H5"],
      [6, "H6"],
      [1, ""],
    ]);
    expect(headings.map((heading) => heading.slug)).toEqual([
      "title",
      "раздел",
      "раздел-1",
      "подраздел-с-пробелами",
      "h4",
      "h5",
      "h6",
      "section",
    ]);
    expect(headings.map((heading) => heading.line)).toEqual([1, 3, 5, 7, 9, 10, 11, 13]);
  });

  it("slugifies Unicode and punctuation deterministically", () => {
    expect(slugifyHeading("Привет, Мир!")).toBe("привет-мир");
    expect(slugifyHeading("  A  B -- C  ")).toBe("a-b-c");
    expect(slugifyHeading("???")).toBe("section");
    expect(slugifyHeading("Café 42")).toBe("café-42");
  });

  it("marks GitHub-style task list items and strips the marker text", () => {
    const tokens = parseMarkdown("- [ ] todo\n- [x] done\n- [X] DONE\n- normal\n").tokens;
    const items = tokens.filter((token) => token.type === "list_item_open");
    expect(items.map((token) => (token.meta as { taskChecked?: boolean } | null)?.taskChecked)).toEqual([
      false,
      true,
      true,
      undefined,
    ]);
    const inlineTexts = tokens
      .filter((token) => token.type === "inline")
      .map((token) => (token.children ?? []).map((child) => child.content).join(""));
    expect(inlineTexts).toEqual(["todo", "done", "DONE", "normal"]);
  });

  it("does not treat nested list markers as outer task items", () => {
    const tokens = parseMarkdown("- parent\n  - [x] child\n").tokens;
    const items = tokens.filter((token) => token.type === "list_item_open");
    expect((items[0]?.meta as { taskChecked?: boolean } | null)?.taskChecked).toBeUndefined();
    expect((items[1]?.meta as { taskChecked?: boolean } | null)?.taskChecked).toBe(true);
  });

  it("builds a nested token tree for blocks and inline formatting", () => {
    const parsed = parseMarkdown("# Heading\n\nParagraph with **bold** and *italic*.\n");
    expect(parsed.hasContent).toBe(true);
    expect(parsed.tree.map((node) => node.token.type)).toEqual([
      "heading_open",
      "paragraph_open",
    ]);
    const paragraph = parsed.tree[1];
    const inline = paragraph?.children[0];
    expect(inline?.token.type).toBe("inline");
    expect(inline?.children.map((node) => node.token.type)).toEqual([
      "text",
      "strong_open",
      "text",
      "em_open",
      "text",
    ]);
  });

  it("parses large documents with many headings and long code blocks", () => {
    const sections = Array.from({ length: 400 }, (_, index) =>
      `## Heading ${index}\n\nParagraph text with **bold** and \`code\`.\n`,
    ).join("\n");
    const longCode = `\`\`\`js\n${"const value = 1234567890;\n".repeat(500)}\`\`\`\n`;
    const table = `| A | B | C |\n|---|---|---|\n${"| 1 | 2 | 3 |\n".repeat(200)}`;
    const parsed = parseMarkdown(`${sections}\n${longCode}\n${table}`);
    expect(parsed.headings).toHaveLength(400);
    expect(parsed.headings[399]?.text).toBe("Heading 399");
    expect(parsed.headings[399]?.line).toBeGreaterThan(700);
    expect(parsed.hasContent).toBe(true);
    expect(parsed.tree.some((node) => node.token.type === "table_open")).toBe(true);
    expect(parsed.tree.some((node) => node.token.type === "fence")).toBe(true);
  });

  it("keeps task metadata idempotent and ignores non-list tokens", () => {
    const tokens = parseMarkdown("Text [x] not a task\n").tokens;
    applyTaskListMetadata(tokens);
    expect(tokens.some((token) => token.meta && "taskChecked" in token.meta)).toBe(false);
  });
});
