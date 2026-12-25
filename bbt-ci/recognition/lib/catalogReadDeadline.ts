// A held network request must recover like a catalog outage, never like
// an empty catalog or a verified result.
export class CatalogReadDeadlineError extends Error {
  readonly code = "CATALOG_READ_TIMEOUT";

  constructor() {
    super("Photo catalog did not respond in time.");
    this.name = "CatalogReadDeadlineError";
  }
}

export async function catalogReadWithDeadline<T>(
  run: (signal: AbortSignal) => PromiseLike<T>, timeoutMs: number, owner?: AbortSignal,
): Promise<T> {
  const canceled = () => new Error("Photo catalog read was canceled.");
  if (owner?.aborted) throw canceled();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    const stop = (reason: Error) => {
      // Settle the deadline before abort listeners can settle the query.
      reject(reason);
      controller.abort();
    };
    cancel = () => stop(canceled());
    owner?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => stop(new CatalogReadDeadlineError()), timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => {
      if (controller.signal.aborted) throw canceled();
      return run(controller.signal);
    }), deadline]);
  } finally {
    clearTimeout(timer);
    if (cancel) owner?.removeEventListener("abort", cancel);
  }
}
