import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "../../i18n";
import { SettingsProvider } from "../../stores/settings";
import { MarkdownContent, type MarkdownContentProps } from "./MarkdownContent";

vi.mock("../../services/settings", () => ({
  getSettings: vi.fn(() => new Promise(() => {})),
  saveSettings: vi.fn(async (settings) => settings),
}));

const workspaceDocument = {
  docId: "doc-1",
  kind: "workspace" as const,
  displayPath: "docs/guide.md",
};

function renderContent(props: Partial<MarkdownContentProps> = {}) {
  const onOpenExternal = vi.fn();
  const onOpenAnchor = vi.fn();
  const onOpenLocal = vi.fn();
  const onBlockedLink = vi.fn();
  const result = render(
    <SettingsProvider>
      <I18nProvider>
        <MarkdownContent
          source={props.source ?? ""}
          document={props.document ?? workspaceDocument}
          rawHtml={props.rawHtml ?? "escape"}
          wrapCodeBlocks={props.wrapCodeBlocks ?? false}
          openLocalLinksInApp={props.openLocalLinksInApp ?? true}
          onOpenExternal={props.onOpenExternal ?? onOpenExternal}
          onOpenAnchor={props.onOpenAnchor ?? onOpenAnchor}
          onOpenLocal={props.onOpenLocal ?? onOpenLocal}
          onBlockedLink={props.onBlockedLink ?? onBlockedLink}
        />
      </I18nProvider>
    </SettingsProvider>,
  );
  return { ...result, onOpenExternal, onOpenAnchor, onOpenLocal, onBlockedLink };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MarkdownContent rendering", () => {
  it("renders headings, paragraphs, inline formatting, quotes, lists, tables, code and Unicode", () => {
    const source = [
      "# Заголовок 1",
      "## H2",
      "### H3",
      "#### H4",
      "##### H5",
      "###### H6",
      "",
      "Обычный **жирный** и *курсив* и ~~зачёркнутый~~ и `inline`.",
      "",
      "> Цитата",
      "",
      "3. Third",
      "4. Fourth",
      "",
      "- One",
      "  - Nested",
      "- Two",
      "",
      "---",
      "",
      "| Left | Center | Right |",
      "|:-----|:------:|------:|",
      "| a | b | c |",
      "",
      "```js",
      "const value = 42;",
      "```",
      "",
      "    indented code",
      "",
      "- [ ] todo item",
      "- [x] done item",
    ].join("\n");
    const { container } = renderContent({ source });

    for (let level = 1; level <= 6; level += 1) {
      expect(
        screen.getByRole("heading", { level, name: level === 1 ? "Заголовок 1" : `H${level}` }),
      ).toBeTruthy();
    }
    expect(container.querySelectorAll(".markdown-heading")).toHaveLength(6);
    expect(container.querySelector("strong")?.textContent).toBe("жирный");
    expect(container.querySelector("em")?.textContent).toBe("курсив");
    expect(container.querySelector("del")?.textContent).toBe("зачёркнутый");
    expect(container.querySelector(".markdown-inline-code")?.textContent).toBe("inline");
    expect(container.querySelector("blockquote")?.textContent).toContain("Цитата");
    const ordered = container.querySelector("ol");
    expect(ordered?.getAttribute("start")).toBe("3");
    const nested = container.querySelector("ul ul");
    expect(nested?.textContent).toContain("Nested");
    expect(container.querySelector("hr.markdown-hr")).toBeTruthy();

    const table = container.querySelector(".markdown-table-wrap table");
    expect(table).toBeTruthy();
    expect(container.querySelector(".markdown-table-wrap")?.getAttribute("tabindex")).toBe("0");
    const headers = [...container.querySelectorAll("th")];
    expect(headers.map((cell) => cell.textContent)).toEqual(["Left", "Center", "Right"]);
    expect((headers[0] as HTMLElement).style.textAlign).toBe("left");
    expect((headers[1] as HTMLElement).style.textAlign).toBe("center");
    expect((headers[2] as HTMLElement).style.textAlign).toBe("right");
    const cells = [...container.querySelectorAll("td")];
    expect(cells.map((cell) => cell.textContent)).toEqual(["a", "b", "c"]);

    const codeBlock = container.querySelector(".markdown-code-block");
    expect(codeBlock?.getAttribute("data-language")).toBe("js");
    expect(codeBlock?.textContent).toContain("const value = 42;");
    expect(container.querySelector(".markdown-code-block__lang")?.textContent).toBe("js");
    expect(container.querySelector(".markdown-code-block .token.keyword")?.textContent).toBe(
      "const",
    );
    expect(container.querySelector(".markdown-code-block-wrap code")?.textContent).toContain(
      "const value = 42;",
    );
    expect(container.querySelectorAll(".markdown-code-block")).toHaveLength(2);

    const tasks = container.querySelectorAll<HTMLInputElement>(".markdown-task-checkbox");
    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.checked).toBe(false);
    expect(tasks[1]?.checked).toBe(true);
    expect(tasks[0]?.disabled).toBe(true);
    expect(screen.getByLabelText("Incomplete task")).toBe(tasks[0]);
    expect(screen.getByLabelText("Completed task")).toBe(tasks[1]);
    expect(container.textContent).toContain("todo item");
    expect(container.textContent).toContain("done item");
  });

  it("renders empty document state and plain code blocks with wrapping option", () => {
    const empty = renderContent({ source: "   \n" });
    expect(screen.getByText("This Markdown document is empty.")).toBeTruthy();
    empty.unmount();

    const { container } = renderContent({
      source: "```\nplain code\n```",
      wrapCodeBlocks: true,
    });
    const pre = container.querySelector(".markdown-code-block");
    expect(pre?.className).toContain("markdown-code-block--wrap");
    expect(pre?.textContent).toBe("plain code");
  });

  it("never executes raw HTML and blocks unsafe HTML/URLs", () => {
    const source = [
      "<script>window.__markdownXss = true</script>",
      "",
      '<img src="x" onerror="window.__markdownXss = true">',
      "",
      "Inline <b>html</b> and [js](javascript:alert(1)) and [data](data:text/html,<script>1</script>)",
      "",
      "[file](file:///C:/Windows/win.ini) [bad](vbscript:msgbox(1))",
      "",
      "![remote](https://example.com/pic.png)",
      "![svg](data:image/svg+xml;base64,PHN2Zz4=)",
      "![escape](../../secret.png)",
    ].join("\n");
    const { container } = renderContent({ source, rawHtml: "escape" });

    expect((window as unknown as Record<string, unknown>).__markdownXss).toBeUndefined();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[onerror]")).toBeNull();
    expect(container.querySelector("img[src^='https://']")).toBeNull();
    expect(container.querySelector("img[src^='data:image/svg']")).toBeNull();
    for (const anchor of container.querySelectorAll("a")) {
      const href = anchor.getAttribute("href") ?? "";
      expect(href.startsWith("javascript:")).toBe(false);
      expect(href.startsWith("vbscript:")).toBe(false);
      expect(href.startsWith("data:")).toBe(false);
      expect(href.startsWith("file:")).toBe(false);
    }
    expect(container.textContent).toContain("<script>");
    expect(container.textContent).toContain("<b>");
    expect(container.textContent).toContain("External images are blocked");
    expect(container.textContent).toContain(
      "Blocked image: the path is outside the allowed scope",
    );
    expect(container.textContent).toContain("data:image/svg+xml");
  });

  it("strips raw HTML tokens when configured without injecting elements", () => {
    const source = [
      "<script>window.__markdownStrip = true</script>",
      "",
      "Visible <b>bold</b> text",
    ].join("\n");
    const { container } = renderContent({ source, rawHtml: "strip" });
    expect((window as unknown as Record<string, unknown>).__markdownStrip).toBeUndefined();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).not.toContain("<script>");
    expect(container.textContent).not.toContain("<b>");
    expect(container.textContent).toContain("Visible bold text");
  });

  it("handles links, blocked links and image loading errors with callbacks", () => {
    const source = [
      "[external](https://example.com/docs)",
      "[anchor](#заголовок)",
      "[local](other%20file.md)",
      "[outside](../../secret.md)",
      "[js](javascript:alert(1))",
      "",
      "![local image](../images/my%20pic.png)",
      "![missing](missing.png)",
    ].join("\n");
    const { container, onOpenExternal, onOpenAnchor, onOpenLocal, onBlockedLink } = renderContent({
      source,
      openLocalLinksInApp: true,
    });

    fireEvent.click(screen.getByRole("link", { name: "external" }));
    expect(onOpenExternal).toHaveBeenCalledWith("https://example.com/docs");

    fireEvent.click(screen.getByRole("link", { name: "anchor" }));
    expect(onOpenAnchor).toHaveBeenCalledWith("заголовок");

    fireEvent.click(screen.getByRole("link", { name: "local" }));
    expect(onOpenLocal).toHaveBeenCalledWith("docs/other file.md");

    const blocked = screen.getByText("outside");
    expect(blocked.className).toContain("markdown-link--blocked");
    expect(blocked.getAttribute("title")).toBe(
      "Blocked link: the path is outside the allowed scope",
    );
    fireEvent.click(blocked);
    expect(onBlockedLink).toHaveBeenCalledWith("../../secret.md", "outsideScope");
    expect(screen.queryByRole("link", { name: "js" })).toBeNull();

    const localImage = container.querySelector(
      'img[src="http://cat-asset.localhost/workspace/doc-1/images/my%20pic.png"]',
    ) as HTMLImageElement;
    expect(localImage).toBeTruthy();
    expect(localImage.getAttribute("alt")).toBe("local image");
    fireEvent.error(localImage);
    expect(screen.getByText("local image: The image could not be loaded")).toBeTruthy();

    const missingImage = container.querySelector(
      'img[src="http://cat-asset.localhost/workspace/doc-1/docs/missing.png"]',
    ) as HTMLImageElement;
    expect(missingImage).toBeTruthy();
    fireEvent.error(missingImage);
    expect(screen.getByText("missing: The image could not be loaded")).toBeTruthy();
  });

  it("blocks local links when the setting is disabled and supports external document images", () => {
    const { rerender } = renderContent({
      source: "[local](other.md) [ext](https://example.com)",
      openLocalLinksInApp: false,
    });
    const blocked = screen.getByText("local");
    expect(blocked.className).toContain("markdown-link--blocked");
    expect(blocked.getAttribute("title")).toBe("Local link opening is disabled in Settings");
    expect(screen.getByRole("link", { name: "ext" })?.getAttribute("href")).toBe(
      "https://example.com",
    );

    rerender(
      <SettingsProvider>
        <I18nProvider>
          <MarkdownContent
            source="![pic](pic.png)"
            document={{ docId: "doc-2", kind: "external", displayPath: "C:\\work\\external.md" }}
            rawHtml="escape"
            wrapCodeBlocks={false}
            openLocalLinksInApp
            onOpenExternal={vi.fn()}
            onOpenAnchor={vi.fn()}
            onOpenLocal={vi.fn()}
          />
        </I18nProvider>
      </SettingsProvider>,
    );
    expect(
      document.querySelector('img[src="http://cat-asset.localhost/doc/doc-2/pic.png"]'),
    ).toBeTruthy();
  });
});
