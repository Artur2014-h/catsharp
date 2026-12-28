import { Channel, invoke } from "@tauri-apps/api/core";

import { commands } from "../bindings";
import type { TerminalExit, TerminalInfo, TerminalOpenRequest } from "../bindings";
import { toAppError } from "./errors";

export type { TerminalExit, TerminalInfo, TerminalOpenRequest } from "../bindings";

export type TerminalHandlers = {
  onOutput: (bytes: Uint8Array) => void;
  onExit: (exit: TerminalExit) => void;
};

/**
 * Opens the interactive terminal session. Raw output uses a binary Tauri
 * channel (ArrayBuffer chunks), so this command is invoked directly rather
 * than through Specta's typed command table.
 */
export async function openTerminal(
  req: TerminalOpenRequest,
  handlers: TerminalHandlers,
): Promise<TerminalInfo> {
  const output = new Channel<ArrayBuffer>();
  output.onmessage = (chunk) => {
    handlers.onOutput(
      chunk instanceof ArrayBuffer
        ? new Uint8Array(chunk)
        : new Uint8Array(chunk as unknown as ArrayBuffer),
    );
  };
  const exit = new Channel<TerminalExit>();
  exit.onmessage = (event) => {
    handlers.onExit(event);
  };
  try {
    return await invoke<TerminalInfo>("terminal_open", { req, output, exit });
  } catch (error) {
    throw toAppError(error);
  }
}

export async function writeTerminal(terminalId: string, dataBase64: string): Promise<void> {
  try {
    await commands.terminalWrite(terminalId, dataBase64);
  } catch (error) {
    throw toAppError(error);
  }
}

export async function resizeTerminal(
  terminalId: string,
  cols: number,
  rows: number,
): Promise<void> {
  try {
    await commands.terminalResize(terminalId, cols, rows);
  } catch (error) {
    throw toAppError(error);
  }
}

export async function closeTerminal(terminalId: string): Promise<void> {
  try {
    await commands.terminalClose(terminalId);
  } catch (error) {
    throw toAppError(error);
  }
}
