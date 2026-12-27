import { describe, expect, it, vi } from "vitest";

import { createCloseRequestHandler } from "./closeHandshake";

describe("close request handler", () => {
  it("runs pre-close work and then acknowledges close", async () => {
    const calls: string[] = [];
    const handler = createCloseRequestHandler({
      beforeClose: async () => {
        await Promise.resolve();
        calls.push("before");
      },
      acknowledgeClose: async () => {
        calls.push("ack");
      },
    });

    await handler();
    expect(calls).toEqual(["before", "ack"]);
  });

  it("still acknowledges when pre-close work throws and reports the error", async () => {
    const onError = vi.fn();
    const acknowledgeClose = vi.fn(async () => {});
    const boom = new Error("flush failed");
    const handler = createCloseRequestHandler({
      beforeClose: async () => {
        throw boom;
      },
      acknowledgeClose,
      onError,
    });

    await handler();
    expect(onError).toHaveBeenCalledWith(boom);
    expect(acknowledgeClose).toHaveBeenCalledTimes(1);
  });

  it("reports acknowledge errors without throwing unhandled", async () => {
    const onError = vi.fn();
    const ackError = new Error("ipc closed");
    const handler = createCloseRequestHandler({
      acknowledgeClose: async () => {
        throw ackError;
      },
      onError,
    });

    await expect(handler()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(ackError);
  });

  it("deduplicates overlapping close events into one acknowledgement", async () => {
    let releaseBefore!: () => void;
    const before = new Promise<void>((resolve) => {
      releaseBefore = resolve;
    });
    const acknowledgeClose = vi.fn(async () => {});
    const handler = createCloseRequestHandler({
      beforeClose: () => before,
      acknowledgeClose,
    });

    const first = handler();
    const second = handler();
    expect(second).toBe(first);
    releaseBefore();
    await Promise.all([first, second]);
    expect(acknowledgeClose).toHaveBeenCalledTimes(1);
  });

  it("can handle a later request after a previous one completed", async () => {
    const acknowledgeClose = vi.fn(async () => {});
    const handler = createCloseRequestHandler({ acknowledgeClose });
    await handler();
    await handler();
    expect(acknowledgeClose).toHaveBeenCalledTimes(2);
  });
});
