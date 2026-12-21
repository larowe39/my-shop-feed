export type SavedPhotoList = { id: number; name: string; photoIds: string[] };
type Document = { nextId: number; lists: SavedPhotoList[] };
type Storage = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};
type Change = { kind: "create"; name: string } | { kind: "create-and-add"; name: string; photoId: string } | { kind: "rename"; listId: number; name: string } | { kind: "delete"; listId: number } |
  { kind: "membership"; listId: number; photoId: string; included: boolean };
export type ListProblem = "invalid" | "duplicate" | "limit" | "unavailable";
export type ListUpdate = { ok: true; lists: SavedPhotoList[]; selected?: number } | { ok: false; reason: ListProblem };

const key = (account: string) => /^[a-z0-9_-]{1,100}$/i.test(account) ? "penchant.saved-photo-lists.v1." + account : null;
const photoKey = /^[a-z0-9-]{1,64}$/i;
const reserved = new Set(["all saved", "all saved photos"]);
const maxLists = 6;
const maxBytes = 1750;
const currentName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ");
const nameKey = (name: string) => name.toLowerCase();
const validName = (name: string) => !!name && Array.from(name).length <= 36 && !reserved.has(nameKey(name)) &&
  !/[\p{Cc}\p{Cf}]/u.test(name);
const bytes = (value: string) => Array.from(value).reduce((n, char) => {
  const code = char.codePointAt(0)!;
  return n + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4);
}, 0);
const empty = (): Document => ({ nextId: 1, lists: [] });

function decode(raw: string | null): Document {
  if (raw === null) return empty();
  if (bytes(raw) > maxBytes) throw Error("Saved lists unavailable");
  const value = JSON.parse(raw) as Document;
  if (!value || typeof value !== "object" || !Number.isSafeInteger(value.nextId) || value.nextId < 1 ||
      !Array.isArray(value.lists) || value.lists.length > maxLists) throw Error("Saved lists unavailable");
  const ids = new Set<number>();
  const names = new Set<string>();
  for (const list of value.lists) {
    if (!list || !Number.isSafeInteger(list.id) || list.id < 1 || list.id >= value.nextId || ids.has(list.id) ||
        typeof list.name !== "string" || list.name !== currentName(list.name) || !validName(list.name) ||
        names.has(nameKey(list.name)) || !Array.isArray(list.photoIds) ||
        list.photoIds.some((id) => typeof id !== "string" || !photoKey.test(id)) ||
        new Set(list.photoIds).size !== list.photoIds.length) throw Error("Saved lists unavailable");
    ids.add(list.id);
    names.add(nameKey(list.name));
  }
  // Only list titles and ids, never cached photos, captions, or URLs.
  return { nextId: value.nextId, lists: value.lists.map(({ id, name, photoIds }) => ({ id, name, photoIds })) };
}

export function createSavedPhotoListStore(storage: Storage) {
  const lanes = new Map<string, Promise<void>>();
  function enqueue<T>(k: string, run: () => Promise<T>) {
    const result = (lanes.get(k) ?? Promise.resolve()).then(run);
    const settled = result.then(() => {}, () => {});
    lanes.set(k, settled);
    void settled.then(() => { if (lanes.get(k) === settled) lanes.delete(k); });
    return result;
  }

  return {
    async load(account: string): Promise<SavedPhotoList[]> {
      const k = key(account);
      if (!k) return [];
      await lanes.get(k);
      try { return decode(await storage.read(k)).lists; }
      catch { throw Error("Saved lists unavailable"); }
    },
    change(account: string, action: Change): Promise<ListUpdate> {
      const k = key(account);
      if (!k) return Promise.resolve({ ok: false, reason: "unavailable" });
      return enqueue<ListUpdate>(k, async () => {
        try {
          const value = decode(await storage.read(k));
          let selected: number | undefined;
          if (action.kind === "create" || action.kind === "create-and-add") {
            if (action.kind === "create-and-add" && !photoKey.test(action.photoId)) return { ok: false, reason: "invalid" };
            const name = currentName(action.name);
            if (!validName(name)) return { ok: false, reason: "invalid" };
            if (value.lists.some((l) => nameKey(l.name) === nameKey(name))) return { ok: false, reason: "duplicate" };
            if (value.lists.length >= maxLists || value.nextId >= Number.MAX_SAFE_INTEGER) return { ok: false, reason: "limit" };
            selected = value.nextId++;
            value.lists.push({ id: selected, name, photoIds: action.kind === "create-and-add" ? [action.photoId] : [] });
          } else {
            const list = value.lists.find((l) => l.id === action.listId);
            if (!list) return { ok: false, reason: "invalid" };
            if (action.kind === "delete") value.lists = value.lists.filter((l) => l !== list);
            else if (action.kind === "rename") {
              const name = currentName(action.name);
              if (!validName(name)) return { ok: false, reason: "invalid" };
              if (value.lists.some((l) => l !== list && nameKey(l.name) === nameKey(name))) {
                return { ok: false, reason: "duplicate" };
              }
              list.name = name;
            } else {
              if (!photoKey.test(action.photoId)) return { ok: false, reason: "invalid" };
              if (action.included) {
                if (!list.photoIds.includes(action.photoId)) list.photoIds.push(action.photoId);
              } else list.photoIds = list.photoIds.filter((id) => id !== action.photoId);
            }
          }
          const serialized = JSON.stringify(value);
          if (bytes(serialized) > maxBytes) return { ok: false, reason: "limit" };
          await storage.write(k, serialized);
          return { ok: true, lists: value.lists, ...(selected === undefined ? {} : { selected }) };
        } catch {
          // No local messages include details from returned storage errors.
          return { ok: false, reason: "unavailable" };
        }
      });
    },
    async clear(account: string) {
      const k = key(account);
      if (!k) return;
      await enqueue(k, async () => {
        try { await storage.remove(k); } catch { throw Error("Saved lists unavailable"); }
      });
    },
  };
}
