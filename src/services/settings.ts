import { commands } from "../bindings";
import type { Settings } from "../bindings";
import { toAppError } from "./errors";

export async function getSettings(): Promise<Settings> {
  try {
    return await commands.getSettings();
  } catch (error) {
    throw toAppError(error);
  }
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  try {
    return await commands.setSettings(settings);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Native open dialog; `null` means cancelled. */
export async function importSettings(): Promise<Settings | null> {
  try {
    return await commands.importSettings();
  } catch (error) {
    throw toAppError(error);
  }
}

/** Native save dialog; returns the displayed path or `null` when cancelled. */
export async function exportSettings(): Promise<string | null> {
  try {
    return await commands.exportSettings();
  } catch (error) {
    throw toAppError(error);
  }
}
