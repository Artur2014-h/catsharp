import { describe, expect, it } from "vitest";

import { formatAppError, toAppError } from "./errors";

describe("error normalization", () => {
  it("keeps a valid typed AppError and its string params", () => {
    const error = toAppError({
      code: "INVALID_ARGUMENT",
      kind: "user",
      params: { runId: "bad", ignored: 42 },
    });

    expect(error).toEqual({
      code: "INVALID_ARGUMENT",
      kind: "user",
      params: { runId: "bad" },
    });
    expect(formatAppError(error)).toBe("INVALID_ARGUMENT (user)");
  });

  it.each([new Error("framework failure"), "denied", null, { code: "X", kind: "other" }])(
    "converts unknown rejection %# into INTERNAL/system without leaking details",
    (input) => {
      expect(toAppError(input)).toEqual({ code: "INTERNAL", kind: "system", params: {} });
    },
  );
});
