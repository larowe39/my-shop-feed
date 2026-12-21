import assert from "node:assert/strict";
import { test } from "node:test";
import { createSavedPhotoListStore } from "../lib/savedPhotoListStore.ts";

const fixture = () => {
  const data = new Map();
  let deny = false;
  const store = createSavedPhotoListStore({
    read: async (key) => data.get(key) ?? null,
    write: async (key, value) => { if (deny) throw Error("synthetic store problem"); data.set(key, value); },
    remove: async (key) => { data.delete(key); },
  });
  return { store, data, deny: (value) => { deny = value; } };
};

test("lists contain only user-chosen names and photo IDs; membership is independent of Saved", async () => {
  const { store, data } = fixture();
  const create = await store.change("owner-a", { kind: "create", name: "  Winter  ideas " });
  assert.equal(create.ok, true);
  const id = create.selected;
  await store.change("owner-a", { kind: "membership", listId: id, photoId: "photo-1", included: true });
  await store.change("owner-a", { kind: "membership", listId: id, photoId: "photo-1", included: true });
  assert.deepEqual(await store.load("owner-a"), [{ id, name: "Winter ideas", photoIds: ["photo-1"] }]);
  assert.deepEqual(await store.load("owner-b"), []);
  assert.deepEqual(JSON.parse(data.get("penchant.saved-photo-lists.v1.owner-a")), {
    nextId: id + 1, lists: [{ id, name: "Winter ideas", photoIds: ["photo-1"] }],
  });
  assert.deepEqual(await store.change("owner-a", { kind: "create", name: "winter ideas" }), { ok: false, reason: "duplicate" });
  assert.deepEqual(await store.change("owner-a", { kind: "create", name: "All saved photos" }), { ok: false, reason: "invalid" });
});

test("private lists serialize updates, recover from a failed device write, and clear only the named account", async () => {
  const { store, deny } = fixture();
  const a = await store.change("a", { kind: "create", name: "First" });
  const b = await store.change("b", { kind: "create", name: "Second" });
  deny(true);
  assert.deepEqual(await store.change("a", { kind: "membership", listId: a.selected, photoId: "failed", included: true }),
    { ok: false, reason: "unavailable" });
  deny(false);
  await Promise.all(["one", "two"].map((photoId) => store.change("a", { kind: "membership", listId: a.selected, photoId, included: true })));
  assert.deepEqual((await store.load("a"))[0].photoIds, ["one", "two"]);
  await store.change("a", { kind: "membership", listId: a.selected, photoId: "one", included: false });
  assert.deepEqual((await store.load("a"))[0].photoIds, ["two"]);
  await store.change("a", { kind: "delete", listId: a.selected });
  assert.deepEqual(await store.load("a"), []);
  await store.clear("a");
  assert.deepEqual(await store.load("b"), [{ id: b.selected, name: "Second", photoIds: [] }]);
});

test("bounded local lists do not clear or overwrite unreadable stored data", async () => {
  const { store, data } = fixture();
  for (const name of ["One", "Two", "Three", "Four", "Five", "Six"]) assert.equal((await store.change("a", { kind: "create", name })).ok, true);
  assert.deepEqual(await store.change("a", { kind: "create", name: "Seven" }), { ok: false, reason: "limit" });
  assert.deepEqual(await store.change("a", { kind: "membership", listId: 1, photoId: "https://example.invalid", included: true }),
    { ok: false, reason: "invalid" });
  const corrupt = "malformed local data";
  data.set("penchant.saved-photo-lists.v1.b", corrupt);
  await assert.rejects(store.load("b"), /Saved lists unavailable/);
  assert.deepEqual(await store.change("b", { kind: "create", name: "Do not overwrite" }), { ok: false, reason: "unavailable" });
  assert.equal(data.get("penchant.saved-photo-lists.v1.b"), corrupt);
});

test("renaming a private list leaves its membership and stable identity alone", async () => {
  const { store } = fixture();
  const first = await store.change("a", { kind: "create", name: "First" });
  const next = await store.change("a", { kind: "create", name: "Second" });
  await store.change("a", { kind: "membership", listId: first.selected, photoId: "retained", included: true });
  assert.deepEqual(await store.change("a", { kind: "rename", listId: first.selected, name: " second " }),
    { ok: false, reason: "duplicate" });
  assert.deepEqual(await store.change("a", { kind: "rename", listId: first.selected, name: "  WINTER gear " }), {
    ok: true, lists: [
      { id: first.selected, name: "WINTER gear", photoIds: ["retained"] },
      { id: next.selected, name: "Second", photoIds: [] },
    ],
  });
});

test("creating a private list with this photo commits both together, or neither", async () => {
  const { store, data, deny } = fixture();
  assert.deepEqual(await store.change("a", { kind: "create-and-add", name: "Projects", photoId: "https://example.invalid" }),
    { ok: false, reason: "invalid" });
  deny(true);
  assert.deepEqual(await store.change("a", { kind: "create-and-add", name: "Projects", photoId: "a-photo" }),
    { ok: false, reason: "unavailable" });
  assert.equal(data.size, 0);
  deny(false);
  const created = await store.change("a", { kind: "create-and-add", name: "  Projects  ", photoId: "a-photo" });
  assert.deepEqual(created, { ok: true, selected: 1, lists: [{ id: 1, name: "Projects", photoIds: ["a-photo"] }] });
  assert.deepEqual(await store.change("a", { kind: "create-and-add", name: "projects", photoId: "b-photo" }),
    { ok: false, reason: "duplicate" });
  assert.deepEqual(await store.load("a"), created.lists);
  assert.deepEqual(await store.load("b"), []);
});
