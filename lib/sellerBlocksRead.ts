export const SELLER_BLOCK_PAGE_SIZE = 200;
export const SELLER_BLOCK_DEADLINE_MS = 5_000;

type ReadPage = (after: string | undefined, signal: AbortSignal) => PromiseLike<readonly string[]>;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// One bounded snapshot. Never return a partial list: it would expose a
// blocked creator whose record was on a later, unread page.
export async function readSellerBlockSnapshot(read: ReadPage, owner: AbortSignal, deadlineMs = SELLER_BLOCK_DEADLINE_MS) {
  if (owner.aborted) return null;
  const request = new AbortController();
  let expire: () => void = () => {};
  const interruption = new Promise<null>((resolve) => {
    expire = () => {
      request.abort();
      resolve(null);
    };
  });
  owner.addEventListener("abort", expire, { once: true });
  const timer = setTimeout(expire, deadlineMs);
  try {
    return await Promise.race([interruption, (async () => {
      const ids = new Set<string>();
      let after: string | undefined;
      for (;;) {
        if (request.signal.aborted) return null;
        const page = await read(after, request.signal);
        if (request.signal.aborted || !Array.isArray(page) || page.length > SELLER_BLOCK_PAGE_SIZE) return null;
        for (const id of page) {
          if (typeof id !== "string" || !uuid.test(id) || (after && id <= after)) return null;
          ids.add(id);
          after = id;
        }
        if (page.length < SELLER_BLOCK_PAGE_SIZE) return ids;
      }
    })()]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    owner.removeEventListener("abort", expire);
  }
}
