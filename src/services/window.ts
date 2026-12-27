import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { commands } from "../bindings";
import { toAppError } from "./errors";

/** Backend → frontend request emitted by the Rust close interception. */
export const CLOSE_REQUEST_EVENT = "app:close-requested";

/** Subscribes to the backend close request. The callback may be async. */
export function onCloseRequested(handler: () => void | Promise<void>): Promise<UnlistenFn> {
  return listen(CLOSE_REQUEST_EVENT, () => {
    void handler();
  });
}

/** Acknowledges the close request after the frontend finished its cleanup. */
export async function acknowledgeClose(): Promise<void> {
  try {
    await commands.closeReady();
  } catch (error) {
    throw toAppError(error);
  }
}
