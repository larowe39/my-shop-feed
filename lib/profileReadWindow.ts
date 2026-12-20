// A one-shot bound for a personal profile read, never for a write.
// Cancelling a finished or departed screen is not a visible failure.
export function startProfileReadWindow(controller: AbortController, onTimeout: () => void, ms = 8_000) {
  let ended = false;
  const handle = setTimeout(() => {
    if (ended || controller.signal.aborted) return;
    ended = true;
    try { onTimeout(); }
    finally { controller.abort(); }
  }, ms);
  return () => {
    ended = true;
    clearTimeout(handle);
  };
}
