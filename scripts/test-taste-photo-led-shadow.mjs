import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProductContextMap, buildTasteSnapshot, PHOTO_LED_SHADOW_SIGNAL_VERSION } from "../lib/tasteGraph.ts";
import { persistTasteSnapshotEntities } from "../lib/tasteGraphRebuild.ts";
import { TASTE_SIGNAL_VERSION } from "../lib/tasteSignals.ts";

const asOf = "2026-10-01T00:00:00.000Z";
const id = (n) => "0000aaaa-0000-4000-8000-" + String(n).padStart(12, "0");
const saved = id(1);
const linked = id(2);
const user = id(9);
const products = [
  { id: saved, brand: "", category: "home", user_id: user },
  { id: linked, brand: "Fixture Partner", category: "automotive", user_id: user },
];
const context = { asOf, productContext: buildProductContextMap(products) };
const event = (n, type, post) => ({ id: id(n), event_type: type, product_id: post, created_at: asOf });

test("the shadow uses the same raw inputs but does not reward attempted click-outs", () => {
  const organic = [event(10, "product_save", saved), event(11, "product_like", saved)];
  const attempts = [event(20, "shop_click", linked), event(21, "shop_click", linked)];
  const previous = buildTasteSnapshot([...organic, ...attempts], context);
  const shadow = buildTasteSnapshot([...organic, ...attempts], { ...context, policy: "photo-led-shadow" });
  assert.equal(previous.version, TASTE_SIGNAL_VERSION);
  assert.equal(shadow.version, PHOTO_LED_SHADOW_SIGNAL_VERSION);
  assert.equal(previous.stats.eventsProcessed, shadow.stats.eventsProcessed);
  assert.equal(shadow.stats.skippedNonTasteEvents, 2);
  assert.deepEqual(shadow.affinities, buildTasteSnapshot(organic, context).affinities);
  assert.equal(previous.affinities.find((row) => row.entity_key === linked)?.recent_score, 12);
  assert.equal(shadow.affinities.some((row) => row.entity_key === linked || row.entity_key === "fixture partner"), false);
});

test("the shadow is incapable of writing even entity metadata through the production persistence path", async () => {
  const shadow = buildTasteSnapshot([event(10, "product_save", saved)], { ...context, policy: "photo-led-shadow" });
  let writes = 0;
  const store = { upsertTasteEntities: async () => { writes++; return []; } };
  await assert.rejects(persistTasteSnapshotEntities(store, shadow), /Experimental taste snapshots cannot be persisted/);
  assert.equal(writes, 0);
});
