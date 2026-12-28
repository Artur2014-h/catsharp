import { afterEach, describe, expect, it, vi } from "vitest";

import type { DraftAck, DraftInfo, DraftRecovery, TextPatch } from "../../bindings";
import {
  DRAFT_IDLE_CHECKPOINT_MS,
  DRAFT_JOURNAL_MAX_PATCHES,
  DraftJournal,
  applyTextPatches,
  computeTextPatch,
  type DraftJournalApi,
} from "./draftJournal";

function applyPatch(text: string, patch: TextPatch): string {
  return text.slice(0, patch.from) + patch.insert + text.slice(patch.to);
}

function createFakeApi(initial = "") {
  let snapshot = initial;
  let generation = 0;
  let seq = 0;
  const appended: Array<{ seq: number; patches: TextPatch[]; generation: number }> = [];
  const checkpoints: Array<{ generation: number; text: string }> = [];
  const deletions: string[] = [];
  const api: DraftJournalApi = {
    begin: vi.fn(async (_docId: string, text: string): Promise<DraftInfo> => {
      snapshot = text;
      generation = 0;
      seq = 0;
      return { draftId: "draft-1", generation: 0, nextSeq: 1 };
    }),
    append: vi.fn(
      async (
        _draftId: string,
        gen: number,
        nextSeq: number,
        patches: TextPatch[],
      ): Promise<DraftAck> => {
        for (const patch of patches) snapshot = applyPatch(snapshot, patch);
        appended.push({ seq: nextSeq, patches, generation: gen });
        seq = nextSeq;
        return { generation: gen, lastSeq: seq, nextSeq: seq + 1 };
      },
    ),
    checkpoint: vi.fn(async (_draftId: string, gen: number, text: string): Promise<DraftInfo> => {
      checkpoints.push({ generation: gen, text });
      snapshot = text;
      generation = gen + 1;
      seq = 0;
      return { draftId: "draft-1", generation, nextSeq: 1 };
    }),
    read: vi.fn(async (): Promise<DraftRecovery> => ({
      base: null,
      generation: 0,
      snapshot,
      patches: [],
      validThroughSeq: 0,
      truncated: false,
    })),
    remove: vi.fn(async (draftId: string) => {
      deletions.push(draftId);
    }),
  };
  return {
    api,
    appended,
    checkpoints,
    deletions,
    currentSnapshot: () => snapshot,
  };
}

async function flushAsync(rounds = 6) {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("draft patches", () => {
  it("computes insert/delete/replace patches in UTF-16 offsets", () => {
    expect(computeTextPatch("abc", "abc")).toBeNull();
    expect(computeTextPatch("abc", "abXc")).toEqual({ from: 2, to: 2, insert: "X" });
    expect(computeTextPatch("abc", "ac")).toEqual({ from: 1, to: 2, insert: "" });
    expect(computeTextPatch("hello", "hallo")).toEqual({ from: 1, to: 2, insert: "a" });
  });

  it("never splits surrogate pairs when emoji are edited", () => {
    const oldText = "a😀b";
    const newText = "a😁b";
    const patch = computeTextPatch(oldText, newText);
    expect(patch).toEqual({ from: 1, to: 3, insert: "😁" });
    expect(applyPatch(oldText, patch!)).toBe(newText);

    const appendEmoji = computeTextPatch("😀", "😀🚀");
    expect(appendEmoji).toEqual({ from: 2, to: 2, insert: "🚀" });
    const removeEmoji = computeTextPatch("🚀😀", "😀");
    expect(removeEmoji).toEqual({ from: 0, to: 2, insert: "" });
    expect(applyPatch("🚀😀", removeEmoji!)).toBe("😀");
  });

  it("applies patches sequentially and stops at the first invalid offset", () => {
    const patches: TextPatch[] = [
      { from: 1, to: 3, insert: "🚀" },
      { from: 0, to: 0, insert: "Δ" },
    ];
    expect(applyTextPatches("a😀b", patches)).toEqual({
      text: "Δa🚀b",
      applied: 2,
      complete: true,
    });
    const invalid = applyTextPatches("a😀b", [
      { from: 1, to: 3, insert: "🚀" },
      { from: 99, to: 99, insert: "x" },
    ]);
    expect(invalid.text).toBe("a🚀b");
    expect(invalid.applied).toBe(1);
    expect(invalid.complete).toBe(false);
  });
});

describe("DraftJournal", () => {
  it("queues edits while draft_begin is pending and sends strict sequential patches", async () => {
    const fake = createFakeApi();
    let releaseBegin!: (info: DraftInfo) => void;
    const beginGate = new Promise<DraftInfo>((resolve) => {
      releaseBegin = resolve;
    });
    let beginText = "";
    const originalBegin = fake.api.begin;
    fake.api.begin = vi.fn(async (docId: string, text: string) => {
      beginText = text;
      const info = await beginGate;
      return originalBegin(docId, text).then(() => info);
    });
    const changed: Array<[string, string | null]> = [];
    const journal = new DraftJournal(fake.api, {
      onDraftChanged: (docId, draftId) => changed.push([docId, draftId]),
    });

    journal.textChanged("doc-1", "a");
    journal.textChanged("doc-1", "ab");
    journal.textChanged("doc-1", "abc");
    await flushAsync();
    expect(fake.api.begin).toHaveBeenCalledTimes(1);
    expect(beginText).toBe("a");
    expect(fake.api.append).not.toHaveBeenCalled();

    releaseBegin({ draftId: "draft-1", generation: 0, nextSeq: 1 });
    await flushAsync(10);
    expect(fake.appended.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(fake.appended.map((entry) => entry.patches)).toEqual([
      [{ from: 1, to: 1, insert: "b" }],
      [{ from: 2, to: 2, insert: "c" }],
    ]);
    expect(fake.currentSnapshot()).toBe("abc");
    expect(changed).toEqual([["doc-1", "draft-1"]]);
    expect(journal.getDraftId("doc-1")).toBe("draft-1");
    await journal.dispose();
  });

  it("checkpoints after the idle timer and on explicit flush", async () => {
    vi.useFakeTimers();
    const fake = createFakeApi();
    const journal = new DraftJournal(fake.api, {}, { idleDelayMs: DRAFT_IDLE_CHECKPOINT_MS });
    journal.textChanged("doc-1", "x");
    await vi.advanceTimersByTimeAsync(0);
    journal.textChanged("doc-1", "xy");
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.appended).toHaveLength(1);
    expect(fake.checkpoints).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(DRAFT_IDLE_CHECKPOINT_MS);
    expect(fake.checkpoints).toEqual([{ generation: 0, text: "xy" }]);
    expect(fake.currentSnapshot()).toBe("xy");
    expect(journal.getDraftId("doc-1")).toBe("draft-1");

    journal.textChanged("doc-1", "xy!");
    await vi.advanceTimersByTimeAsync(0);
    await journal.checkpoint("doc-1");
    expect(fake.checkpoints[1]).toEqual({ generation: 1, text: "xy!" });
    expect(fake.currentSnapshot()).toBe("xy!");
    await journal.dispose();
  });

  it("checkpoints when the patch-count threshold is exceeded", async () => {
    const fake = createFakeApi();
    const journal = new DraftJournal(fake.api, {}, { idleDelayMs: 60_000 });
    journal.textChanged("doc-1", "0");
    await flushAsync();
    let text = "0";
    for (let index = 0; index < DRAFT_JOURNAL_MAX_PATCHES; index += 1) {
      text += "x";
      journal.textChanged("doc-1", text);
      if (index % 50 === 0) await flushAsync(12);
    }
    await journal.checkpoint("doc-1");
    expect(fake.appended.length).toBeGreaterThanOrEqual(DRAFT_JOURNAL_MAX_PATCHES);
    expect(fake.checkpoints.length).toBeGreaterThanOrEqual(1);
    expect(fake.currentSnapshot()).toBe(text);
    await journal.dispose();
  });

  it("restores a snapshot with invalid patch offsets and checkpoints before the next append", async () => {
    const fake = createFakeApi();
    fake.api.read = vi.fn(async (): Promise<DraftRecovery> => ({
      base: null,
      generation: 4,
      snapshot: "a😀b",
      patches: [
        { from: 1, to: 3, insert: "🚀" },
        { from: 999, to: 999, insert: "bad" },
      ],
      validThroughSeq: 2,
      truncated: false,
    }));
    const warnings: unknown[] = [];
    const journal = new DraftJournal(
      fake.api,
      { onWarning: (error) => warnings.push(error) },
      { idleDelayMs: 60_000 },
    );
    const restored = await journal.restore("doc-1", "draft-1");
    expect(restored.text).toBe("a🚀b");
    expect(restored.complete).toBe(false);
    expect(restored.truncated).toBe(true);
    expect(restored.appliedPatches).toBe(1);
    expect(restored.generation).toBe(4);
    expect(restored.validThroughSeq).toBe(2);
    expect(fake.api.append).not.toHaveBeenCalled();

    journal.textChanged("doc-1", "a🚀bc");
    await flushAsync(10);
    expect(fake.api.append).not.toHaveBeenCalled();
    expect(fake.checkpoints).toEqual([{ generation: 4, text: "a🚀bc" }]);
    expect(warnings).toEqual([]);
    await journal.dispose();
  });

  it("discards a pending draft, tolerates DRAFT_NOT_FOUND, and removes the runtime", async () => {
    const fake = createFakeApi();
    fake.api.remove = vi.fn(async () => {
      throw { code: "DRAFT_NOT_FOUND", kind: "user", params: {} };
    });
    const warnings: unknown[] = [];
    const changed: Array<[string, string | null]> = [];
    const journal = new DraftJournal(
      fake.api,
      {
        onWarning: (error) => warnings.push(error),
        onDraftChanged: (docId, draftId) => changed.push([docId, draftId]),
      },
      { idleDelayMs: 60_000 },
    );
    journal.textChanged("doc-1", "abc");
    await flushAsync();
    expect(journal.getDraftId("doc-1")).toBe("draft-1");
    await journal.discard("doc-1");
    expect(journal.getDraftId("doc-1")).toBeNull();
    expect(fake.api.remove).toHaveBeenCalledWith("draft-1");
    expect(warnings).toHaveLength(0);
    expect(changed.at(-1)).toEqual(["doc-1", null]);
    await journal.dispose();
  });

  it("protects dirty text on close even if begin previously failed", async () => {
    const fake = createFakeApi();
    const originalBegin = fake.api.begin;
    fake.api.begin = vi
      .fn()
      .mockRejectedValueOnce({ code: "DRAFT_IO", kind: "system", params: {} })
      .mockImplementation(originalBegin);
    const warnings: unknown[] = [];
    const journal = new DraftJournal(
      fake.api,
      { onWarning: (error) => warnings.push(error) },
      { idleDelayMs: 60_000 },
    );
    journal.textChanged("doc-1", "edit");
    await flushAsync(10);
    expect(warnings).toHaveLength(1);
    expect(fake.api.begin).toHaveBeenCalledTimes(1);

    // Close still starts a new draft snapshot with the full latest text.
    await journal.protect("doc-1", "edited later");
    expect(fake.api.begin).toHaveBeenCalledTimes(2);
    expect(fake.currentSnapshot()).toBe("edited later");
    expect(fake.checkpoints.at(-1)).toEqual({ generation: 0, text: "edited later" });
    await journal.dispose();
  });
});
