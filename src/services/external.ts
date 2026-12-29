import { commands } from "../bindings";
import { toAppError } from "./errors";

/** Opens an explicitly clicked http/https/mailto link through the safe Rust command. */
export async function openExternalLink(url: string): Promise<void> {
  try {
    await commands.openExternalLink(url);
  } catch (error) {
    throw toAppError(error);
  }
}
