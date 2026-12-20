type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type RecentlyViewed = { enabled: boolean; ids: string[] };

const MAX_IDS = 12;
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const key = (userId: string) => "penchant.recently-viewed.v1." + userId;
const prefsKey = (userId: string) => key(userId) + ".permission";
const resetKey = (userId: string) => key(userId) + ".reset";

export function recentlyViewedStorageChange(userId: string, changedKey: string | null) {
  if (!ID.test(userId)) return null;
  if (changedKey === null || changedKey === prefsKey(userId) || changedKey === resetKey(userId)) return "reset";
  return changedKey === key(userId) ? "entries" : null;
}

const blank = (): RecentlyViewed => ({ enabled: false, ids: [] });
const empty = (): RecentlyViewed => ({ enabled: true, ids: [] });

function parse(raw: string | null, revision: string): string[] {
  try {
    const data = raw ? JSON.parse(raw) : null;
    if (data?.revision !== revision || !Array.isArray(data.ids)) return [];
    const ids = data.ids.filter((id: unknown): id is string => typeof id === "string" && ID.test(id));
    return [...new Set<string>(ids)].slice(0, MAX_IDS);
  } catch {
    return [];
  }
}

export function createRecentlyViewedStore(storage: Storage) {
  const pending = new Map<string, Promise<void>>();
  const revision = () => Date.now().toString(36) + "_" + Math.random().toString(36).slice(2);

  async function version(userId: string) {
    const permission = await storage.getItem(prefsKey(userId));
    if (!permission) return null;
    return permission + ":" + (await storage.getItem(resetKey(userId)) ?? "");
  }

  async function read(userId: string): Promise<RecentlyViewed> {
    if (!ID.test(userId)) return blank();
    await pending.get(userId);
    const current = await version(userId);
    if (!current) return blank();
    const ids = parse(await storage.getItem(key(userId)), current);
    return (await version(userId)) === current ? { enabled: true, ids } : blank();
  }

  function enqueue(userId: string, run: () => Promise<RecentlyViewed>) {
    if (!ID.test(userId)) return Promise.resolve(blank());
    // Serialize changes from this app across screens. Separate consent from
    // the list, so another tab with a stale view cannot turn tracking back on.
    const operation = (pending.get(userId) ?? Promise.resolve()).then(run);
    const barrier = operation.then(() => {}, () => {});
    pending.set(userId, barrier);
    void barrier.then(() => {
      if (pending.get(userId) === barrier) pending.delete(userId);
    });
    return operation;
  }

  const disable = (userId: string) => enqueue(userId, async () => {
    await storage.removeItem(prefsKey(userId));
    await storage.removeItem(key(userId));
    await storage.removeItem(resetKey(userId));
    return blank();
  });

  return {
    read,
    removeForDeletedAccount: disable,
    setEnabled: (userId: string, enabled: boolean) => !enabled ? disable(userId) : enqueue(userId, async () => {
      const current = await version(userId);
      if (current) return { enabled: true, ids: parse(await storage.getItem(key(userId)), current) };
      // Publish new consent only after clearing data left from another revision.
      await storage.removeItem(key(userId));
      await storage.setItem(prefsKey(userId), revision());
      return empty();
    }),
    clear: (userId: string) => enqueue(userId, async () => {
      const current = await storage.getItem(prefsKey(userId));
      if (!current) return blank();
      // Rotate the revision: a late write from another tab is no longer valid.
      await storage.setItem(resetKey(userId), revision());
      await storage.removeItem(key(userId));
      return empty();
    }),
    record: (userId: string, productId: string) => enqueue(userId, async () => {
      const current = await version(userId);
      if (!current) return blank();
      const ids = parse(await storage.getItem(key(userId)), current);
      if (!ID.test(productId) || ids[0] === productId) return { enabled: true, ids };
      const next = [productId, ...ids.filter((id) => id !== productId)].slice(0, MAX_IDS);
      if ((await version(userId)) !== current) return blank();
      await storage.setItem(key(userId), JSON.stringify({ revision: current, ids: next }));
      return { enabled: true, ids: next };
    }),
  };
}
