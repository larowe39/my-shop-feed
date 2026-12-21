import assert from "node:assert/strict";
import test from "node:test";
import { reviewStarterCatalogRows as review } from "../lib/starterCatalogReview.ts";

const seed = { id: null, key: "seed-air-max-1", name: "Air Max 1", model: null, category: "shoes" };
const row = (id, details = {}) => ({ id, key: id, name: seed.name, model: null, category: "shoes", ...details });

test("complete unique exact matches propose a canonical row while keeping a known category fallback", () => {
  const matched = row("verified-id", { name: "AIR-MAX 1", category: null });
  assert.deepEqual(review(seed, [matched, matched, row("different", { name: "Air Max 10" })], true),
    { state: "match", product: { ...matched, category: "shoes" } });
  assert.deepEqual(review(seed, [seed], true), { state: "missing" });
  assert.deepEqual(review(seed, [row("different", { name: "Air Max 100" })], true), { state: "missing" });
});

test("a partial read or two exact names cannot become a canonical tag", () => {
  assert.deepEqual(review(seed, [row("one")], false), { state: "incomplete" });
  assert.deepEqual(review(seed, [], false), { state: "incomplete" });
  assert.deepEqual(review(seed, [row("one"), row("two", { category: "electronics" })], true), { state: "multiple" });
});

test("a different department or a specific model mismatch does not get guessed", () => {
  assert.deepEqual(review(seed, [row("one", { category: "electronics" })], true), { state: "missing" });
  const specific = { ...seed, model: "AB-123" };
  assert.deepEqual(review(specific, [row("incorrect", { model: "AB-12" })], true), { state: "missing" });
  assert.deepEqual(review(specific, [row("unknown")], true), { state: "missing" });
  const exact = row("exact", { model: "AB 123" });
  assert.deepEqual(review(specific, [exact], true), { state: "match", product: exact });
});
