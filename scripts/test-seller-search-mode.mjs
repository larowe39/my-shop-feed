import assert from "node:assert/strict";
import { test } from "node:test";
import { sellerSearchRpc } from "../lib/sellerSearchMode.ts";

const id = "00000000-0000-4000-8000-000000000001";
const env = {
  projectUrl: "https://vmyxehlsuxkgfebbbzmv.supabase.co",
  accentEnabled: "1",
  trialEnabled: "1",
  viewerId: id,
  viewerEmail: "penchant-staging-search-viewer@example.com",
  trialViewerId: id,
};

test("only the explicitly pinned staging fixture opts into the index RPC", () => {
  assert.equal(sellerSearchRpc(env), "search_sellers_by_name_index_trial");
  for (const point of [
    { trialEnabled: "0" }, { viewerEmail: "someone@example.invalid" },
    { trialViewerId: "00000000-0000-4000-8000-000000000002" },
    { trialViewerId: undefined }, { viewerId: "invalid", trialViewerId: "invalid" },
  ]) {
    assert.equal(sellerSearchRpc({ ...env, ...point }), "search_sellers_by_name");
  }
});

test("a guest or a non-staging app never calls an accent lookup", () => {
  for (const point of [
    { viewerId: undefined }, { accentEnabled: undefined }, { projectUrl: "https://example.invalid" },
    { projectUrl: "https://vmyxehlsuxkgfebbbzmv.supabase.co.example.invalid" },
  ]) {
    assert.equal(sellerSearchRpc({ ...env, ...point }), null);
  }
});
