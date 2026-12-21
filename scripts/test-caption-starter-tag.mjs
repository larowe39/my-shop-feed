import assert from "node:assert/strict";
import test from "node:test";
import { findStarterCaptionTag, indexStarterCaptionTags } from "../lib/captionStarterTag.ts";

const a = { name: "Fixture Nike", slug: "fixture-nike" };
const b = { name: "Café Élan", slug: "cafe-elan" };
const shoe = { brand: a.slug, slug: "fixture-am-1", name: "Air Max 1", model: "AM-1", category: "shoes" };
const speaker = { brand: b.slug, slug: "elan-studio", name: "Studio Monitor", model: "SM-2", category: "electronics" };
const longName = { brand: b.slug, slug: "elan-premium", name: "Café Élan Premium Monitor", model: null, category: "electronics" };
const index = indexStarterCaptionTags([a, b], [shoe, speaker, longName]);

test("recognizes explicitly mentioned brand and full model with local normalization", () => {
  assert.deepEqual(findStarterCaptionTag("My fixture nike AIR-MAX-1 on the shelf.", index), { brand: a, product: shoe });
  assert.deepEqual(findStarterCaptionTag("Cafe Elan SM-2 today.", index), { brand: b, product: speaker });
  assert.deepEqual(findStarterCaptionTag("Café Élan Premium Monitor", index), { brand: b, product: longName });
});

test("does not guess from a partial token, unrelated brand, or unpaired match", () => {
  for (const caption of ["Air Max 1", "Fixture Nike Air Max 100", "Fixture Nike by the shelf; Air Max 1",
    "Another Brand Air Max 1", "Fixture Nike Air Max", "Coffee and a speaker"]) {
    assert.equal(findStarterCaptionTag(caption, index), null, caption);
  }
});

test("multiple recognizable products stay manual rather than suggesting the first", () => {
  assert.equal(findStarterCaptionTag("Fixture Nike Air Max 1 and Café Élan Studio Monitor", index), null);
  assert.deepEqual(findStarterCaptionTag("Fixture Nike Air Max 1 (Fixture Nike AM-1)", index), { brand: a, product: shoe });
  assert.equal(findStarterCaptionTag("Fixture Nike Air Max 1 " + "x".repeat(501), index), null);
});

test("does not mistake a URL or fractional model prefix for explicit caption text", () => {
  assert.equal(findStarterCaptionTag("See https://fixture.example/Fixture-Nike-Air-Max-1", index), null);
  assert.equal(findStarterCaptionTag("Fixture Nike Air Max 1.5", index), null);
  assert.deepEqual(findStarterCaptionTag("My Fixture Nike Air Max 1. https://example.invalid/item", index), { brand: a, product: shoe });
});

test("allows an exact joined maker only with its full recognizable product label", () => {
  const maker = { name: "Red Bull", slug: "red-bull" };
  const product = { brand: maker.slug, slug: "energy-drink", name: "Red Bull Energy Drink",
    model: null, category: "food-drink" };
  const joined = indexStarterCaptionTags([a, maker], [shoe, product]);
  assert.deepEqual(findStarterCaptionTag("My Redbull Energy Drink is on the bench.", joined), { brand: maker, product });
  assert.deepEqual(findStarterCaptionTag("Red Bull Energy Drink", joined), { brand: maker, product });
  for (const caption of ["Redbull", "Redbull Energy", "SuperRedbull Energy Drink", "Redbul Energy Drink",
    "Redbull on the bench; an energy drink", "www.example.invalid/Redbull-Energy-Drink",
    "Redbull Energy Drink and Fixture Nike Air Max 1"]) {
    assert.equal(findStarterCaptionTag(caption, joined), null, caption);
  }
});
