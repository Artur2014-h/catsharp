import { commands } from "../bindings";
import type { FormatRequest, FormatResult } from "../bindings";
import { toAppError } from "./errors";

export type { FormatRequest, FormatResult };

/** Runs the allowlisted external formatter via the backend (no file writes). */
export async function formatDocument(req: FormatRequest): Promise<FormatResult> {
  try {
    return await commands.formatDocument(req);
  } catch (error) {
    throw toAppError(error);
  }
}
