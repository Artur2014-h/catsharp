/** Tool Views identity shared by the rail, session snapshot and menu. */
export type ToolId =
  | "explorer"
  | "search"
  | "terminal"
  | "git"
  | "diff"
  | "markdown"
  | "outline";

export const TOOL_IDS: readonly ToolId[] = [
  "explorer",
  "search",
  "terminal",
  "git",
  "diff",
  "markdown",
  "outline",
];

export const DEFAULT_TOOL_ID: ToolId = "explorer";

export function isToolId(value: unknown): value is ToolId {
  return typeof value === "string" && (TOOL_IDS as readonly string[]).includes(value);
}

/** Parses persisted opaque tool view state, ignoring malformed values. */
export function parseToolStatesJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Corrupt or truncated state falls back to defaults without failing boot.
  }
  return {};
}

export function serializeToolStates(states: Record<string, unknown>): string {
  try {
    return JSON.stringify(states ?? {});
  } catch {
    return "{}";
  }
}
