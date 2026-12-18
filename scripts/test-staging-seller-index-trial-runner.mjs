import assert from "node:assert/strict";
import { test } from "node:test";
import { indexTrialInputs, main, requestDecision, stagingInputs } from "./staging/seller-search-app-acceptance.mjs";

const stage = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const local = "http://127.0.0.1:12345";
const viewerId = "00000000-0000-4000-8000-000000000001";
const fixture = stagingInputs({
  PENCHANT_STAGING_URL: stage,
  PENCHANT_STAGING_PUBLIC_KEY: "sb_publishable_fixture_not_a_secret",
  PENCHANT_SEARCH_FIXTURE_EMAIL: "penchant-staging-search-viewer@example.com",
  PENCHANT_SEARCH_FIXTURE_PASSWORD: "fixture-not-a-password",
  PENCHANT_SEARCH_SELLER_ID: "00000000-0000-4000-8000-000000000002",
  PENCHANT_SEARCH_SELLER_NAME: "Café Noël",
  PENCHANT_SEARCH_PLAIN_QUERY: "cafe noel",
});
const trial = indexTrialInputs({
  PENCHANT_SELLER_INDEX_TRIAL_ACK: "COMPARE-APP-INDEX-STAGING",
  PENCHANT_SELLER_INDEX_TRIAL_VIEWER_ID: viewerId,
}, fixture);

test("dry run works without credentials; live trial needs separate acknowledgement and account pin", async () => {
  const reports = [];
  assert.equal(await main([], {}, (v) => reports.push(v)), 0);
  assert.match(reports[0], /no network started/);
  assert.equal(await main(["--index-trial"], {}, () => {}), 1);
  assert.throws(() => indexTrialInputs({ PENCHANT_SELLER_INDEX_TRIAL_VIEWER_ID: viewerId }, fixture));
  assert.throws(() => indexTrialInputs({ PENCHANT_SELLER_INDEX_TRIAL_ACK: "COMPARE-APP-INDEX-STAGING",
    PENCHANT_SELLER_INDEX_TRIAL_VIEWER_ID: fixture.sellerId }, fixture));
});

test("each isolated app variant can only issue its assigned lookup for the prepared term", () => {
  const read = (url, inputs, method = "GET") => requestDecision({ url: new URL(url), method }, local, inputs);
  const baseline = stage + "/rest/v1/rpc/search_sellers_by_name?search_query=cafe%20noel";
  const indexed = stage + "/rest/v1/rpc/search_sellers_by_name_index_trial?search_query=cafe%20noel";
  assert.equal(read(baseline, trial), "allow");
  assert.equal(read(indexed, { ...trial, indexed: true }), "allow");
  assert.equal(read(indexed, trial), "deny");
  assert.equal(read(baseline, { ...trial, indexed: true }), "deny");
  assert.equal(read(indexed.replace("cafe%20noel", "other"), { ...trial, indexed: true }), "deny");
  assert.equal(read(indexed.replace(stage, "https://example.invalid"), { ...trial, indexed: true }), "deny");
  assert.equal(read(indexed, { ...trial, indexed: true }, "POST"), "deny");
});
