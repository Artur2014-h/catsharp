import { Channel } from "@tauri-apps/api/core";

import { commands } from "../bindings";
import type { SearchEvent, SearchRequest } from "../bindings";
import { toAppError } from "./errors";

export type { SearchEvent, SearchMatch, SearchRange, SearchRequest } from "../bindings";

/** UUID string for one concrete search operation. */
export type SearchId = string;

/**
 * Starts a project search and subscribes its events to the callback.
 * Returns the backend `SearchId` used for cancellation.
 */
export async function startProjectSearch(
  request: SearchRequest,
  onEvent: (event: SearchEvent) => void,
): Promise<SearchId> {
  const channel = new Channel<SearchEvent>();
  channel.onmessage = (event) => {
    onEvent(event);
  };
  try {
    return await commands.searchProject(request, channel);
  } catch (error) {
    throw toAppError(error);
  }
}

export async function cancelProjectSearch(searchId: SearchId): Promise<void> {
  try {
    await commands.searchCancel(searchId);
  } catch (error) {
    throw toAppError(error);
  }
}
