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
