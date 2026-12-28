import { commands } from "../bindings";
import type {
  Bootstrap_Serialize,
  DraftAck,
  DraftInfo,
  DraftRecovery_Serialize,
  SessionSnapshot_Deserialize,
  TextPatch,
} from "../bindings";
import { toAppError } from "./errors";

export type Bootstrap = Bootstrap_Serialize;
export type SessionSnapshot = SessionSnapshot_Deserialize;
export type DraftRecovery = DraftRecovery_Serialize;
export type { DraftAck, DraftInfo, TextPatch };

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toAppError(error);
  }
}

export function getBootstrap(): Promise<Bootstrap> {
  return call(() => commands.bootstrap());
}

export async function saveSession(snapshot: SessionSnapshot): Promise<void> {
  await call(() => commands.sessionSave(snapshot));
}

export function draftBegin(docId: string, text: string): Promise<DraftInfo> {
  return call(() => commands.draftBegin(docId, text));
}

export function draftAppend(
  draftId: string,
  generation: number,
  seq: number,
  patches: TextPatch[],
): Promise<DraftAck> {
  return call(() => commands.draftAppend(draftId, generation, seq, patches));
}

export function draftCheckpoint(
  draftId: string,
  generation: number,
  text: string,
): Promise<DraftInfo> {
  return call(() => commands.draftCheckpoint(draftId, generation, text));
}

export function draftRead(draftId: string): Promise<DraftRecovery> {
  return call(() => commands.draftRead(draftId));
}

export async function draftDelete(draftId: string): Promise<void> {
  await call(() => commands.draftDelete(draftId));
}
