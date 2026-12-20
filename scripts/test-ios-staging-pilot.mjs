import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { assertPilotRevision, formatPilotSourceReceipt, pilotEnvironment, pilotLaunchOptions, pilotLaunchSourceMarker, readPilotSource, stagingUrl } from "./start-ios-staging-pilot.mjs";

const publicFixtureKey = "sb_publishable_fixture_only_not_a_real_key";

test("pilot uses staging and ignores dotenv and inherited feature toggles", () => {
  const env = pilotEnvironment({
    PATH: "/fixture",
    PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey,
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1",
    EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION: "1",
    EXPO_PUBLIC_PENCHANT_PILOT_LAUNCH_SOURCE: "clean:spoofed-source",
    EXPO_PUBLIC_SUPABASE_ANON_KEY: "wrong-key",
    EAS_BUILD_PROFILE: "ios-testflight",
    PENCHANT_IOS_BETA_MODE: "testflight",
  });
  assert.deepEqual(env, {
    PATH: "/fixture",
    EXPO_NO_DOTENV: "1",
    EXPO_PUBLIC_SUPABASE_URL: stagingUrl,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: publicFixtureKey,
    EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1",
  });
});

test("a browser-visible source marker is just a checked short digest and a launch state", () => {
  const revision = "0123456789abcdef0123456789abcdef01234567";
  assert.equal(pilotLaunchSourceMarker({ revision, state: "clean" }), "clean:0123456789ab");
  assert.equal(pilotLaunchSourceMarker({ revision, state: "local-changes" }), "edited:0123456789ab");
  assert.equal(pilotLaunchSourceMarker({ revision, state: "unverified" }), undefined);
  assert.equal(pilotLaunchSourceMarker({ revision: "file:///private-folder", state: "clean" }), undefined);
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

test("command-line check validates local setup without claiming a successful device connection", () => {
  const launcher = fileURLToPath(new URL("./start-ios-staging-pilot.mjs", import.meta.url));
  const run = (key) => spawnSync(process.execPath, [launcher, "--check"], {
    encoding: "utf8",
    env: { PENCHANT_STAGING_PUBLIC_KEY: key },
    timeout: 5_000,
  });
  const accepted = run(publicFixtureKey);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /No server started/);
  assert.match(accepted.stdout, /Expo sign-in, network reachability, and staging credentials were not verified/);
  assert.match(accepted.stdout, /PENCHANT pilot source: (?:[0-9a-f]{40}|unknown) \(.+\) \| Staging \| Expo Go LAN/);
  assert.ok(!accepted.stdout.includes(publicFixtureKey), "the key must not be printed");

  const rejected = run("not-a-publishable-key");
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /publishable key/);
  assert.equal(rejected.stdout, "");
});

test("source receipt identifies clean and locally changed checkouts without listing files or keys", () => {
  const revision = "1".repeat(40);
  const localPath = "fixture-phone-private-file.txt";
  const env = {
    PATH: "fixture-path",
    SystemRoot: "fixture-windows",
    GIT_DIR: "wrong-repo",
    PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey,
    SUPABASE_SERVICE_ROLE_KEY: "private-fixture",
  };
  for (const [statusText, state] of [["", "clean"], [`?? ${localPath}\n`, "local-changes"]]) {
    const outputs = ["\r\n" + revision + "\r\n", statusText];
    const commands = [];
    const source = readPilotSource("fixture-checkout", env, (command, args, options) => {
      commands.push(args);
      assert.equal(command, "git");
      assert.equal(options.cwd, "fixture-checkout");
      assert.equal(options.env.PATH, "fixture-path");
      assert.equal(options.env.SystemRoot, "fixture-windows");
      assert.equal(options.env.GIT_DIR, undefined);
      assert.equal(options.env.PENCHANT_STAGING_PUBLIC_KEY, undefined);
      assert.equal(options.env.SUPABASE_SERVICE_ROLE_KEY, undefined);
      return { status: 0, stdout: outputs.shift() };
    });
    assert.deepEqual(source, { revision, state });
    assert.match(formatPilotSourceReceipt(source), new RegExp(revision));
    assert.doesNotMatch(formatPilotSourceReceipt(source), /fixture-phone|fixture-checkout|private-fixture/);
    assert.deepEqual(commands.map((command) => command[3]), ["rev-parse", "status"]);
  }
});

test("missing Git evidence never looks like a clean or successful phone run", () => {
  const revision = "2".repeat(40);
  const fallback = readPilotSource("fixture", {}, () => ({ status: null, error: Error("fixture timeout") }));
  assert.deepEqual(fallback, { revision: null, state: "unavailable" });
  assert.match(formatPilotSourceReceipt(fallback), /unknown \(Git source unavailable\)/);
  let calls = 0;
  const partial = readPilotSource("fixture", {}, () => ++calls === 1
    ? { status: 0, stdout: "\n" + revision + "\n" }
    : { status: 1, stderr: "unshared path or diagnostic" });
  assert.deepEqual(partial, { revision, state: "unverified" });
  assert.match(formatPilotSourceReceipt(partial), /checkout state not verified/);
  assert.doesNotMatch(formatPilotSourceReceipt(partial), /unshared path/);
  const nested = readPilotSource("fixture", {}, () => ({
    status: 0, stdout: "folder-inside-unrelated-checkout/\n" + revision + "\n",
  }));
  assert.deepEqual(nested, { revision: null, state: "unavailable" });
});

test("photo-barcode pilot is explicit, local for this launch, and keeps hosted feature flags off", () => {
  const configured = {
    PENCHANT_STAGING_PUBLIC_KEY: "sb_publishable_synthetic12345678900000",
    EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE: "1",
    EXPO_PUBLIC_PENCHANT_RETAIL_BARCODE_FIXTURE: "1",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1",
    EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION: "1",
  };
  assert.deepEqual(pilotLaunchOptions([]), { check: false, tryPhotoBarcode: false });
  assert.equal(pilotEnvironment(configured).EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE, undefined);
  const requested = pilotLaunchOptions(["--check", "--try-photo-barcode"]);
  assert.deepEqual(requested, { check: true, tryPhotoBarcode: true });
  const env = pilotEnvironment(configured, requested);
  assert.equal(env.EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE, "1");
  assert.equal(env.EXPO_PUBLIC_PENCHANT_RETAIL_BARCODE_FIXTURE, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION, undefined);
  assert.throws(() => pilotLaunchOptions(["--try-photo-barcode", "--try-photo-barcode"]), /Usage/);
  assert.throws(() => pilotLaunchOptions(["--production"]), /Usage/);
  assert.throws(() => pilotEnvironment({ ...configured, EXPO_PUBLIC_SUPABASE_URL: "https://other.example.invalid" }, requested),
    /non-staging/);
});

test("expected iPhone source must be a full SHA and a verified clean checkout", () => {
  const revision = "a".repeat(40);
  assert.deepEqual(pilotLaunchOptions(["--expect-revision", revision, "--check"]), {
    check: true, tryPhotoBarcode: false, expectedRevision: revision,
  });
  for (const args of [
    ["--expect-revision"], ["--expect-revision", revision.slice(0, 12)],
    ["--expect-revision", "--check"], ["--expect-revision", revision, "--expect-revision", revision],
    ["--expect-revision", revision, "--check", "--check"], ["--expect-revision", "unshared file path"],
  ]) assert.throws(() => pilotLaunchOptions(args), (error) => /Usage/.test(error.message) && !error.message.includes("unshared file path"));
  for (const state of ["local-changes", "unavailable", "unverified"]) {
    assert.throws(() => assertPilotRevision({ revision, state }, revision), /verified clean checkout/);
  }
  assert.throws(() => assertPilotRevision({ revision: "b".repeat(40), state: "clean" }, revision), /not the selected/);
  assert.doesNotThrow(() => assertPilotRevision({ revision, state: "clean" }, revision));
});

test("an exact retest aborts before Expo or key checks on a wrong or dirty fixture checkout", () => {
  const root = mkdtempSync(join(tmpdir(), "penchant-device-guard-"));
  const systemEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(path|pathext|systemroot|systemdrive|windir|home|userprofile|tmp|temp|appdata|localappdata)$/i.test(name)));
  const git = (...argv) => {
    const result = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...argv], {
      cwd: root, env: { ...systemEnv, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "unused.gitconfig") },
      encoding: "utf8", timeout: 5000,
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    mkdirSync(join(root, "scripts"));
    const launch = join(root, "scripts", "start-ios-staging-pilot.mjs");
    copyFileSync(new URL("./start-ios-staging-pilot.mjs", import.meta.url), launch);
    mkdirSync(join(root, "node_modules", "expo"), { recursive: true });
    writeFileSync(join(root, "node_modules", "expo", "package.json"), '{"version":"58.0.0"}');
    writeFileSync(join(root, ".gitignore"), "node_modules/\n.env.local\n");
    git("init", "-q");
    git("add", ".gitignore", "scripts");
    git("commit", "-qm", "Synthetic source only");
    const actual = git("rev-parse", "HEAD");
    const invoke = (sha, ...flags) => spawnSync(process.execPath, [launch, "--expect-revision", sha, ...flags], {
      cwd: root, env: { ...systemEnv, PENCHANT_STAGING_PUBLIC_KEY: publicFixtureKey },
      encoding: "utf8", timeout: 10_000,
    });
    const wrong = invoke("b".repeat(40)); // deliberately not --check; it still must never launch Expo
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /not the selected iPhone retest revision. No server started/);
    assert.equal(wrong.stdout, "");
    writeFileSync(join(root, ".env.local"), "SYNTHETIC_DO_NOT_READ=fixture");
    const matched = invoke(actual, "--check");
    assert.equal(matched.status, 0, matched.stderr);
    assert.match(matched.stdout, /Local config checks passed.*No server started/);
    assert.doesNotMatch(matched.stdout, /SYNTHETIC_DO_NOT_READ|sb_publishable/);
    writeFileSync(join(root, "private-fixture-draft.txt"), "should not appear in a source error");
    const dirty = invoke(actual);
    assert.equal(dirty.status, 1);
    assert.match(dirty.stderr, /verified clean checkout. No server started/);
    assert.doesNotMatch(dirty.stderr, /private-fixture|publishable|node_modules/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
