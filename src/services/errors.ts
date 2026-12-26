import type { AppError } from "../bindings";

const INTERNAL_ERROR: AppError = { code: "INTERNAL", kind: "system", params: {} };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Normalizes any rejection (typed backend error, Tauri framework error, JS Error)
 * into the shared AppError envelope. Unknown failures become INTERNAL/system.
 */
export function toAppError(value: unknown): AppError {
  if (isRecord(value) && typeof value.code === "string" && (value.kind === "user" || value.kind === "system")) {
    const params: Record<string, string> = {};
    if (isRecord(value.params)) {
      for (const [key, raw] of Object.entries(value.params)) {
        if (typeof raw === "string") params[key] = raw;
      }
    }
    return {
      code: value.code as AppError["code"],
      kind: value.kind,
      params,
    };
  }

  return { ...INTERNAL_ERROR };
}

/** Human-readable technical summary for Stage 1 probe output only. */
export function formatAppError(error: AppError): string {
  return `${error.code} (${error.kind})`;
}
