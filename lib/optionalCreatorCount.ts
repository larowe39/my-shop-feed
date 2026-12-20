// Counts are decoration, not a prerequisite for showing a creator's posts.
export const CREATOR_COUNT_DEADLINE_MS = 4000;
type CountResponse = { count: number | null; error: unknown };

export function optionalCreatorCount(
  read: (signal: AbortSignal) => PromiseLike<CountResponse>,
  owner: AbortSignal,
  timeoutMs = CREATOR_COUNT_DEADLINE_MS,
): Promise<number | null> {
  if (owner.aborted) return Promise.resolve(null);

  return new Promise((resolve) => {
    const request = new AbortController();
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    function finish(count: number | null, abortRequest = false) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      owner.removeEventListener("abort", cancel);
      if (abortRequest) request.abort();
      resolve(count);
    }
    const cancel = () => finish(null, true);
    timer = setTimeout(cancel, timeoutMs);
    owner.addEventListener("abort", cancel, { once: true });
    void Promise.resolve().then(() => request.signal.aborted ? null : read(request.signal)).then(
      (result) => {
        const count = result?.count;
        finish(!result?.error && typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null);
      },
      () => finish(null),
    );
  });
}
