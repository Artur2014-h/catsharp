import { commands } from "../bindings";
import type {
  DiffResult_Serialize,
  DiffRow_Serialize,
  DiffTextRequest,
  TextBlob,
} from "../bindings";
import { toAppError } from "./errors";

export type DiffResult = DiffResult_Serialize;
export type DiffRow = DiffRow_Serialize;
export type { DiffTextRequest, TextBlob };

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toAppError(error);
  }
}

export async function computeDiff(req: DiffTextRequest): Promise<DiffResult> {
  return call(() => commands.diffTexts(req));
}

/** Reads the current on-disk text of an open document for buffer-vs-disk diffs. */
export async function readDocumentDiskText(docId: string): Promise<TextBlob> {
  return call(() => commands.documentReadDiskText(docId));
}
