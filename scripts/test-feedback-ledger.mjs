import assert from "node:assert/strict";
import { test } from "node:test";
import { LEDGER_MAX_LENGTH, ledgerDraft, ledgerSurface } from "../lib/feedbackLedger.ts";

test("feedback records a fixed section, never route IDs or typed queries", () => {
  assert.equal(ledgerSurface(["(tabs)", "search"]), "search");
  assert.equal(ledgerSurface(["(tabs)", "upload"]), "post");
  assert.equal(ledgerSurface(["[id]", "private-record-id"]), "photo");
  assert.equal(ledgerSurface(["seller", "[userId]"]), "creator");
  assert.equal(ledgerSurface(["onboarding"]), "account_setup");
  assert.equal(ledgerSurface(["unexpected", "query=private"]), "other");
});

test("invalid input is refused and text is kept in the visitor's own words", () => {
  assert.match(ledgerDraft("post", null, "test").error, /kind/);
  assert.match(ledgerDraft("post", "blocked", " \t").error, /what happened/);
  assert.match(ledgerDraft("post", "blocked", "x".repeat(LEDGER_MAX_LENGTH + 1)).error, /1000/);
  assert.deepEqual(ledgerDraft("search", "disliked", "  I couldn’t find my saved photos.  "), {
    entry: { surface: "search", kind: "disliked", body: "I couldn’t find my saved photos." },
  });
});

test("known routes keep their feedback bucket and unknown routes never look like Feed", () => {
  const routes = [
    [[], "feed"], [["index"], "feed"], [["(tabs)"], "feed"],
    [["(tabs)", "index"], "feed"], [["(tabs)", "categories"], "categories"],
    [["(tabs)", "profile"], "profile"], [["(tabs)", "search"], "search"],
    [["(tabs)", "upload"], "post"], [["(tabs)", "unknown", "needle-private"], "other"],
    [["[id]", "needle-private"], "photo"], [["edit", "[id]"], "post"],
    [["seller", "[sellerId]"], "creator"], [["seller-followers"], "creator"],
    [["seller-following"], "creator"], [["seller-follows"], "creator"],
    [["brand", "[brand]"], "brand"], [["shoe-brands"], "category"],
    [["shoe-products"], "category"], [["category", "[slug]"], "category"],
    [["recently-viewed"], "saved_history"], [["onboarding"], "account_setup"],
    [["sign-in"], "account_setup"], [["edit-profile"], "account"],
    [["delete-account"], "account"], [["needle-private"], "other"],
  ];
  for (const [segments, bucket] of routes) assert.equal(ledgerSurface(segments), bucket);
});
