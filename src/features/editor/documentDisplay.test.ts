import { describe, expect, it } from "vitest";

import { documentDirectoryHint } from "./documentDisplay";

describe("documentDirectoryHint", () => {
  it("never repeats the file name or shows a path for untitled/root workspace files", () => {
    expect(
      documentDirectoryHint({ kind: "untitled", title: "Untitled 1", displayPath: "Untitled 1" }),
    ).toBeNull();
    expect(
      documentDirectoryHint({ kind: "workspace", title: "README.md", displayPath: "README.md" }),
    ).toBeNull();
    expect(
      documentDirectoryHint({ kind: "workspace", title: "README.md", displayPath: "./README.md" }),
    ).toBeNull();
    expect(
      documentDirectoryHint({ kind: "external", title: "notes.txt", displayPath: "notes.txt" }),
    ).toBeNull();
    expect(documentDirectoryHint({ kind: "workspace", title: "a.txt", displayPath: "" })).toBeNull();
  });

  it("returns only the directory for nested workspace and external files", () => {
    expect(
      documentDirectoryHint({ kind: "workspace", title: "guide.md", displayPath: "docs/guide.md" }),
    ).toBe("docs");
    expect(
      documentDirectoryHint({
        kind: "workspace",
        title: "main.rs",
        displayPath: "src/features/main.rs",
      }),
    ).toBe("src/features");
    expect(
      documentDirectoryHint({
        kind: "external",
        title: "notes.txt",
        displayPath: "C:\\work\\demo\\notes.txt",
      }),
    ).toBe("C:\\work\\demo");
    expect(
      documentDirectoryHint({
        kind: "external",
        title: "notes.txt",
        displayPath: "C:/work/demo/notes.txt",
      }),
    ).toBe("C:/work/demo");
    expect(
      documentDirectoryHint({ kind: "external", title: "notes.txt", displayPath: "C:\\notes.txt" }),
    ).toBe("C:");
  });

  it("does not duplicate the title if the provider already returned only a folder", () => {
    expect(
      documentDirectoryHint({ kind: "external", title: "Work", displayPath: "work" }),
    ).toBeNull();
    expect(
      documentDirectoryHint({ kind: "workspace", title: "Readme", displayPath: "readme" }),
    ).toBeNull();
  });
});
