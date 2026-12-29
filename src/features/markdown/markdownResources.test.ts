import { describe, expect, it } from "vitest";

import {
  buildCatAssetUrl,
  resolveMarkdownImage,
  resolveMarkdownLink,
} from "./markdownResources";

const workspaceDoc = {
  docId: "doc-1",
  kind: "workspace" as const,
  displayPath: "docs/guide.md",
};
const externalDoc = {
  docId: "doc-2",
  kind: "external" as const,
  displayPath: "C:\\work\\external.md",
};
const untitledDoc = {
  docId: "doc-3",
  kind: "untitled" as const,
  displayPath: "Untitled 1",
};

describe("Markdown resource resolution", () => {
  it("builds encoded document-scoped and workspace-scoped cat-asset URLs", () => {
    expect(buildCatAssetUrl("doc-1", "images/my file.png", "workspace")).toBe(
      "http://cat-asset.localhost/workspace/doc-1/images/my%20file.png",
    );
    expect(buildCatAssetUrl("doc 2", "фото/кот.png")).toBe(
      "http://cat-asset.localhost/doc/doc%202/%D1%84%D0%BE%D1%82%D0%BE/%D0%BA%D0%BE%D1%82.png",
    );
  });

  it("resolves workspace images relative to the document within the workspace", () => {
    expect(resolveMarkdownImage("./local.png", workspaceDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/workspace/doc-1/docs/local.png",
      local: true,
    });
    expect(resolveMarkdownImage("my%20image.png", workspaceDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/workspace/doc-1/docs/my%20image.png",
      local: true,
    });
    expect(resolveMarkdownImage("../images/%D1%84%D0%BE%D1%82%D0%BE.png", workspaceDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/workspace/doc-1/images/%D1%84%D0%BE%D1%82%D0%BE.png",
      local: true,
    });
    expect(resolveMarkdownImage("../../secret.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("%2e%2e/%2e%2e/secret.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("sub/%2e%2e/%2e%2e/%2e%2e/secret.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("../../../etc/passwd", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("/absolute.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("C:%5Cwork%5Cpic.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "unsafe",
    });
    expect(resolveMarkdownImage("pic.png?v=1#top", workspaceDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/workspace/doc-1/docs/pic.png",
      local: true,
    });
  });

  it("resolves external and untitled images only inside their safe scope", () => {
    expect(resolveMarkdownImage("pic.png", externalDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/doc/doc-2/pic.png",
      local: true,
    });
    expect(resolveMarkdownImage("sub/my%20pic.png", externalDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/doc/doc-2/sub/my%20pic.png",
      local: true,
    });
    expect(resolveMarkdownImage("../outside.png", externalDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
    expect(resolveMarkdownImage("root.gif", untitledDoc)).toEqual({
      status: "ok",
      src: "http://cat-asset.localhost/doc/doc-3/root.gif",
      local: true,
    });
    expect(resolveMarkdownImage("../root.gif", untitledDoc)).toEqual({
      status: "blocked",
      reason: "outsideScope",
    });
  });

  it("blocks external/unsafe image sources and allows only safe raster data URLs", () => {
    expect(resolveMarkdownImage("https://example.com/pic.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "external",
    });
    expect(resolveMarkdownImage("//example.com/pic.png", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "external",
    });
    expect(resolveMarkdownImage("javascript:alert(1)", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "unsafe",
    });
    expect(resolveMarkdownImage("file:///C:/Windows/win.ini", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "unsafe",
    });
    expect(resolveMarkdownImage("data:image/png;base64,iVBORw0KGgo=", workspaceDoc)).toEqual({
      status: "ok",
      src: "data:image/png;base64,iVBORw0KGgo=",
      local: false,
    });
    expect(resolveMarkdownImage("data:image/svg+xml;base64,PHN2Zz4=", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "unsafe",
    });
    expect(resolveMarkdownImage("", workspaceDoc)).toEqual({
      status: "blocked",
      reason: "invalid",
    });
  });

  it("classifies links: external, anchors, relative workspace and blocked cases", () => {
    const open = { openLocalLinksInApp: true };
    expect(resolveMarkdownLink("https://example.com/a?b=1", workspaceDoc, open)).toEqual({
      kind: "external",
      url: "https://example.com/a?b=1",
    });
    expect(resolveMarkdownLink("mailto:cat@example.com", workspaceDoc, open)).toEqual({
      kind: "external",
      url: "mailto:cat@example.com",
    });
    expect(resolveMarkdownLink("#Привет%20мир", workspaceDoc, open)).toEqual({
      kind: "anchor",
      slug: "привет-мир",
      href: "#привет-мир",
    });
    expect(resolveMarkdownLink("../README.md#intro", workspaceDoc, open)).toEqual({
      kind: "workspace",
      relPath: "README.md",
      href: "README.md",
    });
    expect(resolveMarkdownLink("other%20file.md", workspaceDoc, open)).toEqual({
      kind: "workspace",
      relPath: "docs/other file.md",
      href: "docs/other file.md",
    });
    expect(resolveMarkdownLink("../../secret.md", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "outsideScope",
      href: "../../secret.md",
    });
    expect(resolveMarkdownLink("%2e%2e/%2e%2e/secret.md", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "outsideScope",
      href: "%2e%2e/%2e%2e/secret.md",
    });
    expect(resolveMarkdownLink("javascript:alert(1)", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "unsafeScheme",
      href: "javascript:alert(1)",
    });
    expect(resolveMarkdownLink("file:///C:/Windows/win.ini", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "unsafeScheme",
      href: "file:///C:/Windows/win.ini",
    });
    expect(resolveMarkdownLink("data:text/html,<script>1</script>", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "unsafeScheme",
      href: "data:text/html,<script>1</script>",
    });
    expect(resolveMarkdownLink("/absolute/path.md", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "outsideScope",
      href: "/absolute/path.md",
    });
    expect(resolveMarkdownLink("other.md", workspaceDoc, { openLocalLinksInApp: false })).toEqual({
      kind: "blocked",
      reason: "localDisabled",
      href: "other.md",
    });
    expect(resolveMarkdownLink("other.md", externalDoc, open)).toEqual({
      kind: "blocked",
      reason: "notWorkspace",
      href: "other.md",
    });
    expect(resolveMarkdownLink("", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "empty",
      href: "",
    });
    expect(resolveMarkdownLink("#", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "invalid",
      href: "#",
    });
    expect(resolveMarkdownLink("?query=1", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "invalid",
      href: "?query=1",
    });
    expect(resolveMarkdownLink("https://example.com/has space", workspaceDoc, open)).toEqual({
      kind: "blocked",
      reason: "invalid",
      href: "https://example.com/has space",
    });
  });
});
