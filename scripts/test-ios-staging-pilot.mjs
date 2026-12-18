import assert from "node:assert/strict";
import { test } from "node:test";
import { pilotEnvironment, stagingUrl } from "./start-ios-staging-pilot.mjs";

const publicFixtureKey = "sb_publishable_fixture_only_not_a_real_key";

test("pilot uses staging and ignores dotenv and inherited feature toggles", () => {
  const env = pilotEnvironment({
    PATH: "/fixture",
    PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey,
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1",
    EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION: "1",
    EXPO_PUBLIC_SUPABASE_ANON_KEY: "wrong-key",
    EAS_BUILD_PROFILE: "ios-testflight",
    PENCHANT_IOS_BETA_MODE: "testflight",
  });
  assert.deepEqual(env, {
    PATH: "/fixture",
    EXPO_NO_DOTENV: "1",
    EXPO_PUBLIC_SUPABASE_URL: stagingUrl,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: publicFixtureKey,
  });
});

test("pilot rejects other projects and server-only keys", () => {
  assert.throws(() => pilotEnvironment({ EXPO_PUBLIC_SUPABASE_URL: "https://example.invalid", PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey }), /non-staging/);
  assert.throws(() => pilotEnvironment({ SUPABASE_SERVICE_ROLE_KEY: "server-key", PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey }), /server-only/);
  for (const key of [undefined, "", "sb_secret_fixture_not_a_real_key", "sb_publishable_*", "sb_publishable_short"]) {
    assert.throws(() => pilotEnvironment({ PENCHANT_STAGING_PUBLIC_KEY: key }), /publishable key/);
  }
  const make = (role, ref) => "e30." + Buffer.from(JSON.stringify({ role, ref })).toString("base64url") + ".fixture";
  assert.throws(() => pilotEnvironment({ PENCHANT_STAGING_PUBLIC_KEY: make("service_role", "vmyxehlsuxkgfebbbzmv") }), /publishable key/);
  assert.throws(() => pilotEnvironment({ PENCHANT_STAGING_PUBLIC_KEY: make("anon", "wrong-ref") }), /publishable key/);
});
