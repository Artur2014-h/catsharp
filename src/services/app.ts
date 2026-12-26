import { Channel, invoke } from "@tauri-apps/api/core";

import { commands } from "../bindings";
import type { AppInfo, Stage1ChannelMessage } from "../bindings";
import { toAppError } from "./errors";

const PROBE_TIMEOUT_MS = 3000;

export async function getAppInfo(): Promise<AppInfo> {
  try {
    return await commands.appInfo();
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Compatibility probe for typed Tauri channels through generated bindings.
 * Temporary Stage 1 service; replaced by the real streaming services later.
 */
export async function runTypedChannelProbe(): Promise<Stage1ChannelMessage[]> {
  const messages: Stage1ChannelMessage[] = [];
  const channel = new Channel<Stage1ChannelMessage>();
  const received = new Promise<Stage1ChannelMessage[]>((resolve, reject) => {
    channel.onmessage = (message) => {
      messages.push(message);
      if (messages.length === 3) resolve(messages);
    };
    window.setTimeout(() => reject(new Error(`expected 3 typed messages, got ${messages.length}`)), PROBE_TIMEOUT_MS);
  });

  try {
    await commands.stage1ChannelSpike("stage1-probe", channel);
    return await received;
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Compatibility probe for raw binary Tauri channels (Channel<InvokeResponseBody>).
 * `invoke` is used directly here because raw channel payloads are intentionally
 * outside the Specta command metadata; this wrapper is the only IPC entry point.
 */
export async function runRawChannelProbe(): Promise<string> {
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  const channel = new Channel<ArrayBuffer>();
  const received = new Promise<string>((resolve, reject) => {
    channel.onmessage = (chunk) => {
      chunks.push(decoder.decode(chunk));
      if (chunks.length === 3) resolve(chunks.join("|"));
    };
    window.setTimeout(() => reject(new Error(`expected 3 raw chunks, got ${chunks.length}`)), PROBE_TIMEOUT_MS);
  });

  try {
    await invoke("stage1_raw_channel", { onChunk: channel });
    return await received;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Returns true when the given command is rejected by the backend/ACL. */
export async function isCommandRejected(command: string): Promise<boolean> {
  try {
    await invoke(command);
    return false;
  } catch {
    return true;
  }
}

export async function isInlineScriptBlocked(): Promise<boolean> {
  const marker = "__catStage1InlineScriptRan";
  const host = window as typeof window & Record<string, unknown>;
  host[marker] = false;

  const script = document.createElement("script");
  script.textContent = `window.${marker} = true;`;
  document.head.appendChild(script);
  script.remove();

  await new Promise((resolve) => window.setTimeout(resolve, 50));
  const ran = host[marker] === true;
  delete host[marker];
  return !ran;
}

export function loadAssetProbe(): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth === 1 && image.naturalHeight === 1);
    image.onerror = () => resolve(false);
    image.src = "http://cat-asset.localhost/stage1/pixel.png";
  });
}
