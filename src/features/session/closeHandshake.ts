export type CloseRequestHandlerDeps = {
  /** Optional hook for stages that must flush drafts/session state first. */
  beforeClose?: () => Promise<void> | void;
  acknowledgeClose: () => Promise<void>;
  onError?: (error: unknown) => void;
};

/**
 * Builds the frontend close handler. The acknowledgement is always sent in
 * `finally` (even when pre-close work fails), and overlapping/duplicate events
 * share one in-flight run so `close_ready` is sent only once.
 */
export function createCloseRequestHandler(deps: CloseRequestHandlerDeps): () => Promise<void> {
  let inFlight: Promise<void> | null = null;

  return () => {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        await deps.beforeClose?.();
      } catch (error) {
        deps.onError?.(error);
      } finally {
        try {
          await deps.acknowledgeClose();
        } catch (error) {
          deps.onError?.(error);
        }
      }
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
