import { normalizeSearchQuery } from "./searchRanking.ts";

type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const MAX = 8;
const ACCOUNT_ID = /^[a-z0-9_-]{1,100}$/i;
const tidy = (query: string) => query.trim().replace(/\s+/g, " ").slice(0, 120);

export function createRecentSearchStore(storage: Storage) {
  const pending = new Map<string, Promise<string[]>>();
  const key = (accountId: string) => "penchant.search-history.v2." + accountId;

  async function read(keyName: string): Promise<string[]> {
    try {
      const data = JSON.parse(await storage.getItem(keyName) ?? "[]");
      return Array.isArray(data)
        ? data.filter((value): value is string => typeof value === "string").map(tidy).filter(Boolean).slice(0, MAX)
        : [];
    } catch {
      return [];
    }
  }

  function update(accountId: string | undefined, transform: (current: string[]) => string[]) {
    if (!accountId || !ACCOUNT_ID.test(accountId)) return Promise.resolve([]);
    const keyName = key(accountId);
    const result = (pending.get(accountId) ?? Promise.resolve([])).then(async () => {
      const next = transform(await read(keyName));
      try {
        if (next.length) await storage.setItem(keyName, JSON.stringify(next));
        else await storage.removeItem(keyName);
      } catch {
        // Losing local storage cannot break the search UI.
      }
      return next;
    });
    pending.set(accountId, result);
    void result.then(() => {
      if (pending.get(accountId) === result) pending.delete(accountId);
    });
    return result;
  }

  return {
    async load(accountId: string | undefined) {
      if (!accountId || !ACCOUNT_ID.test(accountId)) return [];
      await pending.get(accountId);
      return read(key(accountId));
    },
    save(accountId: string | undefined, query: string) {
      const term = tidy(query);
      const identity = normalizeSearchQuery(term);
      return update(accountId, (current) => identity
        ? [term, ...current.filter((item) => normalizeSearchQuery(item) !== identity)].slice(0, MAX)
        : current);
    },
    remove(accountId: string | undefined, query: string) {
      return update(accountId, (current) => current.filter((item) => item !== query));
    },
    clear(accountId: string | undefined) {
      return update(accountId, () => []);
    },
  };
}
