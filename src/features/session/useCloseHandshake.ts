import { useEffect, useRef } from "react";

import { acknowledgeClose, onCloseRequested } from "../../services/window";
import { createCloseRequestHandler } from "./closeHandshake";

/**
 * Subscribes to `app:close-requested` and answers with `close_ready`.
 * If the backend does not receive the answer, its timeout still closes the app.
 */
export function useCloseHandshake(onBeforeClose?: () => Promise<void> | void): void {
  const beforeCloseRef = useRef(onBeforeClose);
  beforeCloseRef.current = onBeforeClose;

  useEffect(() => {
    const handler = createCloseRequestHandler({
      beforeClose: () => beforeCloseRef.current?.(),
      acknowledgeClose,
      onError: (error) => {
        console.error("cat# close handshake error", error);
      },
    });

    let disposed = false;
    let unlisten: (() => void) | undefined;

    void onCloseRequested(handler)
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error: unknown) => {
        console.error("cat# failed to subscribe to close requests", error);
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
