// Search enrichments may improve a real photo result, but they must not
// keep the photo catalog itself in a loading state.
export async function optionalCatalogRead<T>(
  run: (signal: AbortSignal) => PromiseLike<T>, timeoutMs = 1800,
): Promise<T | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => run(controller.signal)), deadline]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
