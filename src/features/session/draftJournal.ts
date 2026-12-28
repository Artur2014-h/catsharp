import type { DraftAck, DraftInfo, DraftRecovery, TextPatch } from "../../bindings";
import { toAppError } from "../../services/errors";

/** Frontend checkpoint thresholds from DATABASE.md §3.3. */
export const DRAFT_IDLE_CHECKPOINT_MS = 2000;
export const DRAFT_JOURNAL_MAX_PATCHES = 500;
export const DRAFT_JOURNAL_MAX_BYTES = 1024 * 1024;

export type DraftJournalApi = {
  begin: (docId: string, text: string) => Promise<DraftInfo>;
  append: (
    draftId: string,
    generation: number,
    seq: number,
    patches: TextPatch[],
  ) => Promise<DraftAck>;
  checkpoint: (draftId: string, generation: number, text: string) => Promise<DraftInfo>;
  read: (draftId: string) => Promise<DraftRecovery>;
  remove: (draftId: string) => Promise<void>;
};

export type DraftJournalCallbacks = {
  onDraftChanged?: (docId: string, draftId: string | null) => void;
  onWarning?: (error: unknown) => void;
};

export type DraftRestoreResult = {
  text: string;
  truncated: boolean;
  complete: boolean;
  generation: number;
  validThroughSeq: number;
  appliedPatches: number;
};

type ChangeGroup = {
  patches: TextPatch[];
  bytes: number;
};

type Runtime = {
  docId: string;
  draftId: string | null;
  generation: number;
  nextSeq: number;
  starting: boolean;
  snapshotText: string;
  journalText: string;
  pending: ChangeGroup[];
  patchesSinceCheckpoint: number;
  bytesSinceCheckpoint: number;
  needsCheckpoint: boolean;
  checkpointAfterDrain: boolean;
  drainScheduled: boolean;
  epoch: number;
  chain: Promise<void>;
  idleTimer: ReturnType<typeof setTimeout> | null;
};

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Computes a single CodeMirror-compatible UTF-16 patch transforming `before`
 * into `after`. Boundaries never split a surrogate pair, so the inserted
 * string is valid Unicode for Rust/JSON.
 */
export function computeTextPatch(before: string, after: string): TextPatch | null {
  if (before === after) return null;
  const minLength = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < minLength && before.charCodeAt(prefix) === after.charCodeAt(prefix)) {
    prefix += 1;
  }
  // A shared high surrogate without its low surrogate is not a shared code
  // point; back off, then recompute the suffix against the new boundary.
  if (prefix > 0 && isHighSurrogate(before.charCodeAt(prefix - 1))) {
    prefix -= 1;
  }
  let suffix = 0;
  while (
    suffix < minLength - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  // A suffix starting on a low surrogate would split its pair.
  if (
    suffix > 0 &&
    isLowSurrogate(before.charCodeAt(before.length - suffix))
  ) {
    suffix -= 1;
  }
  const from = prefix;
  const to = before.length - suffix;
  const insert = after.slice(prefix, after.length - suffix);
  return { from, to, insert };
}

/** Applies UTF-16 patches sequentially; stops at the first invalid offset. */
export function applyTextPatches(
  snapshot: string,
  patches: TextPatch[],
): { text: string; applied: number; complete: boolean } {
  let text = snapshot;
  let applied = 0;
  for (const patch of patches) {
    const from = patch.from;
    const to = patch.to;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to < from ||
      to > text.length
    ) {
      break;
    }
    text = text.slice(0, from) + patch.insert + text.slice(to);
    applied += 1;
  }
  return { text, applied, complete: applied === patches.length };
}

function ignoreNotFound(error: unknown): void {
  try {
    if (toAppError(error).code === "DRAFT_NOT_FOUND") return;
  } catch {
    // fall through to warning
  }
  throw error;
}

/**
 * Serializes begin/append/checkpoint/delete operations per document and keeps
 * editing safe while the first draft_begin is in flight. Dependencies are
 * injected so unit tests can exercise ordering, thresholds and failures.
 */
export class DraftJournal {
  private readonly api: DraftJournalApi;
  private readonly callbacks: DraftJournalCallbacks;
  private readonly runtimes = new Map<string, Runtime>();
  private readonly idleDelayMs: number;
  private disposed = false;

  constructor(
    api: DraftJournalApi,
    callbacks: DraftJournalCallbacks = {},
    options: { idleDelayMs?: number } = {},
  ) {
    this.api = api;
    this.callbacks = callbacks;
    this.idleDelayMs = options.idleDelayMs ?? DRAFT_IDLE_CHECKPOINT_MS;
  }

  getDraftId(docId: string): string | null {
    return this.runtimes.get(docId)?.draftId ?? null;
  }

  getDraftIds(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [docId, runtime] of this.runtimes) {
      if (runtime.draftId) result[docId] = runtime.draftId;
    }
    return result;
  }

  private createRuntime(docId: string, text: string): Runtime {
    return {
      docId,
      draftId: null,
      generation: 0,
      nextSeq: 1,
      starting: false,
      snapshotText: text,
      journalText: text,
      pending: [],
      patchesSinceCheckpoint: 0,
      bytesSinceCheckpoint: 0,
      needsCheckpoint: false,
      checkpointAfterDrain: false,
      drainScheduled: false,
      epoch: 0,
      chain: Promise.resolve(),
      idleTimer: null,
    };
  }

  private emitChanged(docId: string, draftId: string | null): void {
    this.callbacks.onDraftChanged?.(docId, draftId);
  }

  private reportWarning(error: unknown): void {
    this.callbacks.onWarning?.(error);
  }

  private clearIdle(runtime: Runtime): void {
    if (runtime.idleTimer !== null) {
      clearTimeout(runtime.idleTimer);
      runtime.idleTimer = null;
    }
  }

  private scheduleIdle(runtime: Runtime): void {
    if (this.disposed) return;
    this.clearIdle(runtime);
    const epoch = runtime.epoch;
    runtime.idleTimer = setTimeout(() => {
      runtime.idleTimer = null;
      if (this.disposed || runtime.epoch !== epoch) return;
      if (this.runtimes.get(runtime.docId) !== runtime) return;
      if (!runtime.draftId && !runtime.starting) return;
      void this.checkpoint(runtime.docId);
    }, this.idleDelayMs);
  }

  private enqueue(runtime: Runtime, task: () => Promise<void>): Promise<void> {
    const run = runtime.chain.then(async () => {
      if (this.disposed) return;
      try {
        await task();
      } catch (error) {
        if (runtime.epoch >= 0) this.reportWarning(error);
      }
    });
    runtime.chain = run.catch(() => {});
    return run;
  }

  /** Starts a new draft snapshot for the latest dirty text. */
  private startDraft(runtime: Runtime, text: string): void {
    runtime.starting = true;
    runtime.snapshotText = text;
    runtime.journalText = text;
    runtime.pending = [];
    runtime.patchesSinceCheckpoint = 0;
    runtime.bytesSinceCheckpoint = 0;
    runtime.needsCheckpoint = false;
    runtime.checkpointAfterDrain = false;
    const epoch = runtime.epoch;
    void this.enqueue(runtime, async () => {
      if (runtime.epoch !== epoch || runtime.draftId) return;
      try {
        const info = await this.api.begin(runtime.docId, runtime.snapshotText);
        if (runtime.epoch !== epoch) {
          // A discard raced with begin: remove the newly created journal.
          await this.api.remove(info.draftId).catch(ignoreNotFound).catch(() => {});
          return;
        }
        runtime.draftId = info.draftId;
        runtime.generation = info.generation;
        runtime.nextSeq = info.nextSeq;
        runtime.starting = false;
        this.emitChanged(runtime.docId, info.draftId);
        await this.drainPending(runtime);
      } catch (error) {
        if (runtime.epoch !== epoch) return;
        runtime.starting = false;
        runtime.draftId = null;
        runtime.pending = [];
        this.reportWarning(error);
      }
    });
    this.scheduleIdle(runtime);
  }

  private enqueueDrain(runtime: Runtime): void {
    if (runtime.drainScheduled) return;
    runtime.drainScheduled = true;
    const epoch = runtime.epoch;
    void this.enqueue(runtime, async () => {
      runtime.drainScheduled = false;
      if (runtime.epoch !== epoch) return;
      await this.drainPending(runtime);
    });
  }

  private async drainPending(runtime: Runtime): Promise<void> {
    if (runtime.starting || !runtime.draftId) return;
    const epoch = runtime.epoch;
    while (runtime.pending.length > 0 && runtime.draftId) {
      if (runtime.epoch !== epoch) return;
      if (runtime.needsCheckpoint) {
        // A checkpoint snapshots the latest text (journalText), so queued
        // patches computed against older text are superseded.
        runtime.pending = [];
        runtime.needsCheckpoint = false;
        await this.doCheckpoint(runtime, runtime.journalText);
        if (runtime.epoch !== epoch) return;
        continue;
      }
      const group = runtime.pending.shift()!;
      try {
        const seq = runtime.nextSeq;
        const ack = await this.api.append(
          runtime.draftId,
          runtime.generation,
          seq,
          group.patches,
        );
        if (runtime.epoch !== epoch) return;
        runtime.nextSeq = ack.nextSeq;
        runtime.patchesSinceCheckpoint += group.patches.length;
        runtime.bytesSinceCheckpoint += group.bytes;
        if (
          runtime.patchesSinceCheckpoint >= DRAFT_JOURNAL_MAX_PATCHES ||
          runtime.bytesSinceCheckpoint >= DRAFT_JOURNAL_MAX_BYTES
        ) {
          runtime.checkpointAfterDrain = true;
        }
      } catch (error) {
        if (runtime.epoch !== epoch) return;
        const code = toAppError(error).code;
        this.reportWarning(error);
        if (code === "DRAFT_GENERATION_STALE" || code === "DRAFT_SEQUENCE_GAP") {
          runtime.pending = [];
          await this.recoverAfterProtocolError(runtime, error);
          if (runtime.epoch !== epoch) return;
          continue;
        }
        if (code === "DRAFT_IO" || code === "DRAFT_CORRUPT") {
          runtime.pending = [];
          runtime.needsCheckpoint = true;
          continue;
        }
        if (code === "DRAFT_NOT_FOUND") {
          runtime.pending = [];
          runtime.draftId = null;
          runtime.starting = false;
          runtime.generation = 0;
          runtime.nextSeq = 1;
          this.emitChanged(runtime.docId, null);
          // The next edit starts a fresh draft with the latest text.
          continue;
        }
        // Other errors (for example backend disconnected): retry on the next
        // edit; keep this change queued rather than silently dropping it.
        runtime.pending.unshift(group);
        runtime.needsCheckpoint = true;
        return;
      }
    }
    if (runtime.pending.length === 0 && runtime.draftId && runtime.checkpointAfterDrain) {
      runtime.checkpointAfterDrain = false;
      await this.doCheckpoint(runtime, runtime.journalText);
    }
  }

  private async recoverAfterProtocolError(runtime: Runtime, error: unknown): Promise<void> {
    // DRAFT_GENERATION_STALE / DRAFT_SEQUENCE_GAP: fetch authoritative
    // generation and create a new checkpoint with the current full text.
    const draftId = runtime.draftId;
    if (!draftId) return;
    try {
      const recovery = await this.api.read(draftId);
      runtime.generation = recovery.generation;
      runtime.nextSeq = recovery.validThroughSeq + 1;
      await this.doCheckpoint(runtime, runtime.journalText);
    } catch (recoveryError) {
      // Keep the original warning; a later edit can retry via checkpoint.
      runtime.needsCheckpoint = true;
      this.reportWarning(recoveryError);
    }
    void error;
  }

  private async doCheckpoint(runtime: Runtime, text: string): Promise<void> {
    if (!runtime.draftId) return;
    const epoch = runtime.epoch;
    const draftId = runtime.draftId;
    const generation = runtime.generation;
    try {
      const info = await this.api.checkpoint(draftId, generation, text);
      if (runtime.epoch !== epoch) return;
      runtime.generation = info.generation;
      runtime.nextSeq = info.nextSeq;
      runtime.patchesSinceCheckpoint = 0;
      runtime.bytesSinceCheckpoint = 0;
      runtime.needsCheckpoint = false;
      runtime.checkpointAfterDrain = false;
    } catch (error) {
      if (runtime.epoch !== epoch) return;
      const code = toAppError(error).code;
      if (code === "DRAFT_GENERATION_STALE") {
        // Synchronize generation once and checkpoint again with current text.
        try {
          const recovery = await this.api.read(draftId);
          if (runtime.epoch !== epoch) return;
          runtime.generation = recovery.generation;
          const retried = await this.api.checkpoint(draftId, recovery.generation, text);
          if (runtime.epoch !== epoch) return;
          runtime.generation = retried.generation;
          runtime.nextSeq = retried.nextSeq;
          runtime.patchesSinceCheckpoint = 0;
          runtime.bytesSinceCheckpoint = 0;
          runtime.needsCheckpoint = false;
          return;
        } catch (retryError) {
          if (runtime.epoch === epoch) {
            runtime.needsCheckpoint = true;
            this.reportWarning(retryError);
          }
          return;
        }
      }
      runtime.needsCheckpoint = true;
      this.reportWarning(error);
    }
  }

  /**
   * Called after every buffer edit. `nextText` is the complete new buffer;
   * patches are computed against the last snapshot/queued buffer text.
   */
  textChanged(docId: string, nextText: string): void {
    if (this.disposed) return;
    let runtime = this.runtimes.get(docId);
    if (!runtime) {
      runtime = this.createRuntime(docId, nextText);
      this.runtimes.set(docId, runtime);
      this.startDraft(runtime, nextText);
      return;
    }
    if (!runtime.draftId && !runtime.starting) {
      // Previous begin failed or the draft was lost; restart from full text.
      this.startDraft(runtime, nextText);
      return;
    }
    if (runtime.needsCheckpoint) {
      runtime.journalText = nextText;
      runtime.pending = [];
      runtime.needsCheckpoint = false;
      runtime.checkpointAfterDrain = true;
      this.enqueueDrain(runtime);
      this.scheduleIdle(runtime);
      return;
    }
    const patch = computeTextPatch(runtime.journalText, nextText);
    runtime.journalText = nextText;
    if (!patch) return;
    runtime.pending.push({
      patches: [patch],
      bytes: patch.insert.length + 24,
    });
    this.enqueueDrain(runtime);
    this.scheduleIdle(runtime);
  }

  /**
   * Ensures pending appends are sent and writes a checkpoint with the latest
   * text. Used on idle, threshold, tabs close, save and window close.
   */
  checkpoint(docId: string): Promise<void> {
    const runtime = this.runtimes.get(docId);
    if (!runtime) return Promise.resolve();
    this.clearIdle(runtime);
    const epoch = runtime.epoch;
    return this.enqueue(runtime, async () => {
      if (runtime.epoch !== epoch) return;
      if (runtime.starting) return;
      if (!runtime.draftId) return;
      await this.drainPending(runtime);
      if (runtime.epoch !== epoch || !runtime.draftId) return;
      if (runtime.pending.length === 0) {
        await this.doCheckpoint(runtime, runtime.journalText);
      }
    });
  }

  /**
   * Protects dirty text on tab/window close. If no draft exists yet (e.g. the
   * first begin failed), starts one with the complete latest text.
   */
  protect(docId: string, text: string): Promise<void> {
    let runtime = this.runtimes.get(docId);
    if (!runtime) {
      runtime = this.createRuntime(docId, text);
      this.runtimes.set(docId, runtime);
      this.startDraft(runtime, text);
    } else if (!runtime.draftId && !runtime.starting) {
      this.startDraft(runtime, text);
    } else if (runtime.starting && runtime.journalText !== text) {
      runtime.journalText = text;
    }
    return this.checkpoint(docId);
  }

  /**
   * Deletes the draft and detaches the runtime. Used for explicit discard,
   * reload, workspace close and successful save cleanup.
   */
  discard(docId: string): Promise<void> {
    const runtime = this.runtimes.get(docId);
    if (!runtime) return Promise.resolve();
    this.clearIdle(runtime);
    runtime.epoch += 1;
    runtime.pending = [];
    runtime.starting = false;
    runtime.needsCheckpoint = false;
    runtime.checkpointAfterDrain = false;
    const oldDraftId = runtime.draftId;
    runtime.draftId = null;
    runtime.generation = 0;
    runtime.nextSeq = 1;
    if (this.runtimes.get(docId) === runtime) this.runtimes.delete(docId);
    const previous = runtime.chain;
    const cleanup = previous.then(async () => {
      if (oldDraftId) {
        try {
          await this.api.remove(oldDraftId);
        } catch (error) {
          if (toAppError(error).code !== "DRAFT_NOT_FOUND") {
            this.reportWarning(error);
          }
        }
      }
      this.emitChanged(docId, null);
    });
    return cleanup.catch(() => {});
  }

  /**
   * Called after a successful user-file save. The backend has already removed
   * the old draft; any edits typed while the save was in flight start a new
   * draft containing the current text.
   */
  didSave(docId: string, savedText: string, currentText: string): void {
    const runtime = this.runtimes.get(docId);
    if (runtime) {
      this.clearIdle(runtime);
      runtime.epoch += 1;
      runtime.pending = [];
      runtime.starting = false;
      runtime.needsCheckpoint = false;
      runtime.checkpointAfterDrain = false;
      runtime.draftId = null;
      runtime.generation = 0;
      runtime.nextSeq = 1;
      if (this.runtimes.get(docId) === runtime) this.runtimes.delete(docId);
      this.emitChanged(docId, null);
    }
    if (currentText !== savedText && !this.disposed) {
      const next = this.createRuntime(docId, currentText);
      this.runtimes.set(docId, next);
      this.startDraft(next, currentText);
    }
  }

  /**
   * Restores a draft during session recovery. Reads snapshot + frames,
   * applies patches until the first invalid offset and initializes sequence
   * state for subsequent edits.
   */
  async restore(docId: string, draftId: string): Promise<DraftRestoreResult> {
    const recovery = await this.api.read(draftId);
    const applied = applyTextPatches(recovery.snapshot, recovery.patches);
    const truncated = recovery.truncated || !applied.complete;
    const runtime = this.createRuntime(docId, applied.text);
    runtime.draftId = draftId;
    runtime.generation = recovery.generation;
    runtime.nextSeq = recovery.validThroughSeq + 1;
    // A truncated journal tail (or an unapplied patch) must be replaced by a
    // fresh checkpoint before any further append so the journal stays valid.
    runtime.needsCheckpoint = truncated;
    if (truncated) {
      runtime.pending = [];
    }
    this.runtimes.set(docId, runtime);
    return {
      text: applied.text,
      truncated,
      complete: applied.complete,
      generation: recovery.generation,
      validThroughSeq: recovery.validThroughSeq,
      appliedPatches: applied.applied,
    };
  }

  /** Discards one or more drafts awaiting restoration (unused draft cleanup). */
  async dispose(): Promise<void> {
    this.disposed = true;
    const tasks: Promise<void>[] = [];
    for (const runtime of this.runtimes.values()) {
      this.clearIdle(runtime);
      runtime.epoch += 1;
      tasks.push(runtime.chain.catch(() => {}));
    }
    this.runtimes.clear();
    await Promise.all(tasks);
  }
}
