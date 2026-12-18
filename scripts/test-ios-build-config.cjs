const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const configure = require("../app.config");
const base = require("../app.json").expo;
const eas = require("../eas.json");

const ref = "aaaaaaaaaaaaaaaaaaaa";
const placeholder = {
  PENCHANT_IOS_BETA_MODE: "testflight",
  PENCHANT_IOS_BETA_EAS_PROJECT_ID: "00000000-0000-4000-8000-000000000001",
  PENCHANT_IOS_BETA_BUNDLE_IDENTIFIER: "invalid.penchant.beta",
  PENCHANT_IOS_BETA_BUILD_NUMBER: "1",
  PENCHANT_IOS_BETA_STAGING_SUPABASE_REF: ref,
  EAS_BUILD_PLATFORM: "ios",
  EAS_BUILD_PROFILE: "ios-testflight",
  EXPO_NO_DOTENV: "1",
  EXPO_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_offline-placeholder-only",
};
const testedKeys = [
  ...Object.keys(placeholder),
  "SUPABASE_SERVICE_ROLE_KEY",
  "EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY",
];

function withEnv(overrides, config = base) {
  const original = new Map(testedKeys.map((key) => [key, process.env[key]]));
  const set = (key, value) => {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  };
  try {
    for (const key of testedKeys) set(key, overrides[key]);
    return configure({ config });
  } finally {
    for (const [key, value] of original) set(key, value);
  }
}

function exampleJwt(payload) {
  return "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".offline";
}

test("ordinary Expo commands do not acquire a release identity", () => {
  assert.equal(withEnv({}), base);
  assert.equal(base.ios.bundleIdentifier, undefined);
  assert.equal(base.extra?.eas?.projectId, undefined);
});

test("both profiles target preview; simulator needs no store submission profile", () => {
  for (const [name, simulator] of [["ios-simulator", true], ["ios-testflight", false]]) {
    const profile = eas.build[name];
    assert.equal(profile.environment, "preview");
    assert.equal(profile.ios.simulator, simulator);
    assert.equal(profile.distribution, simulator ? "internal" : "store");
    assert.equal(profile.env.EXPO_NO_DOTENV, "1");
    assert.equal(eas.submit, undefined);
    const config = withEnv({ ...placeholder, ...profile.env, EAS_BUILD_PROFILE: name });
    assert.deepEqual(config.ios, { supportsTablet: true, bundleIdentifier: "invalid.penchant.beta", buildNumber: "1" });
    assert.equal(config.extra.eas.projectId, placeholder.PENCHANT_IOS_BETA_EAS_PROJECT_ID);
    assert.doesNotMatch(JSON.stringify(config), /supabase\.co|sb_publishable_/);
  }
  const easIgnore = readFileSync(join(__dirname, "../.easignore"), "utf8").split(/\r?\n/);
  for (const rule of [".env", ".env.*", "credentials.json"]) assert.ok(easIgnore.includes(rule));
});

test("beta profiles reject missing identity, wrong platform or unsafe backend configuration", () => {
  for (const [overrides, expected] of [
    [{ PENCHANT_IOS_BETA_MODE: undefined }, /must agree/],
    [{ EAS_BUILD_PROFILE: "ios-simulator" }, /must agree/],
    [{ EAS_BUILD_PLATFORM: "android" }, /iOS only/],
    [{ EXPO_NO_DOTENV: undefined }, /EXPO_NO_DOTENV/],
    [{ PENCHANT_IOS_BETA_EAS_PROJECT_ID: "bad-id" }, /verified Expo project UUID/],
    [{ PENCHANT_IOS_BETA_BUNDLE_IDENTIFIER: "?" }, /owner-approved iOS bundle ID/],
    [{ PENCHANT_IOS_BETA_BUILD_NUMBER: "0" }, /1 to 9999/],
    [{ EXPO_PUBLIC_SUPABASE_URL: "https://different.example.invalid" }, /designated staging project/],
    [{ EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_offline-placeholder" }, /publishable key/],
    [{ SUPABASE_SERVICE_ROLE_KEY: "offline-placeholder" }, /server-only/],
    [{ EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "offline-placeholder" }, /server-only/],
  ]) {
    assert.throws(() => withEnv({ ...placeholder, ...overrides }), expected);
  }
  assert.throws(
    () => withEnv(placeholder, { ...base, ios: { ...base.ios, bundleIdentifier: "invalid.unrelated.app" } }),
    /existing iOS bundle identifier/,
  );
});

test("legacy auth keys must be anon and tied to the designated staging ref", () => {
  assert.doesNotThrow(() => withEnv({
    ...placeholder, EXPO_PUBLIC_SUPABASE_ANON_KEY: exampleJwt({ role: "anon", ref }),
  }));
  for (const payload of [{ role: "service_role", ref }, { role: "anon", ref: "another-project-ref" }]) {
    assert.throws(() => withEnv({
      ...placeholder, EXPO_PUBLIC_SUPABASE_ANON_KEY: exampleJwt(payload),
    }), /publishable key or matching legacy anon key/);
  }
});
