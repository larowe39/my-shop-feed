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
  const pending = new Map<string, Promise<void>>();
  const key = (accountId: string) => "penchant.search-history.v2." + accountId;
  // Storage errors may contain implementation details. Surface only a
  // fixed local-state failure and leave other accounts' queues alone.
  const unavailable = () => new Error("Recent searches storage is unavailable.");

  async function read(keyName: string): Promise<string[]> {
    let stored: string | null;
    try {
      stored = await storage.getItem(keyName);
    } catch {
      throw unavailable();
    }
    try {
      const data = JSON.parse(stored ?? "[]");
      return Array.isArray(data)
        ? data.filter((value): value is string => typeof value === "string").map(tidy).filter(Boolean).slice(0, MAX)
        : [];
    } catch {
      // Malformed data differs from an unavailable read: the former
      // can be treated as empty without overwriting a healthy record.
      return [];
    }
  }

  function update(accountId: string | undefined, transform?: (current: string[]) => string[]) {
    if (!accountId || !ACCOUNT_ID.test(accountId)) return Promise.resolve([]);
    const keyName = key(accountId);
    const result = (pending.get(accountId) ?? Promise.resolve()).then(async () => {
      // A deliberate Clear All can remove the key even if it can't be
      // read. Per-item changes must not overwrite a failed read.
      const next = transform ? transform(await read(keyName)) : [];
      try {
        if (next.length) await storage.setItem(keyName, JSON.stringify(next));
        else await storage.removeItem(keyName);
      } catch {
        throw unavailable();
      }
      return next;
    });
    // A failed operation must never poison all subsequent changes.
    const settled = result.then(() => {}, () => {});
    pending.set(accountId, settled);
    void settled.then(() => {
      if (pending.get(accountId) === settled) pending.delete(accountId);
    });
    return result;
  }

  return {
    async load(accountId: string | undefined) {
      if (!accountId || !ACCOUNT_ID.test(accountId)) return [];
      await pending.get(accountId);
      return read(key(accountId)).catch(() => []);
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
      return update(accountId);
    },
  };
}
