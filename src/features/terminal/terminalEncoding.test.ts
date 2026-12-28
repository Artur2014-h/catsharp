import { describe, expect, it } from "vitest";

import { encodeTerminalInput } from "./terminalEncoding";

function decodeBase64Utf8(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

describe("terminal input encoding", () => {
  it("encodes empty and ASCII input as UTF-8 base64", () => {
    expect(encodeTerminalInput("")).toBe("");
    expect(encodeTerminalInput("echo hi\r\n")).toBe("ZWNobyBoaQ0K");
  });

  it("preserves Cyrillic and surrogate-pair characters", () => {
    for (const data of ["привет\r", "😀", "echo привет 😀\n"]) {
      const encoded = encodeTerminalInput(data);
      expect(encoded).not.toBe(data);
      expect(decodeBase64Utf8(encoded)).toBe(data);
    }
  });
});
