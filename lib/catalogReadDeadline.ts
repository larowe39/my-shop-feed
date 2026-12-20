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
  run: (signal: AbortSignal) => PromiseLike<T>, timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      // Settle the deadline before abort listeners can settle the query.
      reject(new CatalogReadDeadlineError());
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => run(controller.signal)), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
