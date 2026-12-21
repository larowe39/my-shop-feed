import { verifyNativeExportSources } from "./verify-native-export-sources.mjs";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checkNativePilot, offlineNativeEnvironment, parseNativePilotArgs } from "./check-native-pilot.mjs";

const sourcePath = "src/listing.ts";
const source = "export const fixture = true;\n";
const fixtureRoot = async (context) => {
  const root = await mkdtemp(join(tmpdir(), "penchant-native-check-test-"));
  context.after(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "src"));
  await writeFile(join(root, sourcePath), source);
  return root;
};

const fixtureMaps = async (output, stalePlatform) => {
  for (const platform of ["ios", "android"]) {
    const dir = join(output, "_expo", "static", "js", platform);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "entry.hbc"), "synthetic");
    await writeFile(join(dir, "entry.hbc.map"), JSON.stringify({
      sources: [sourcePath], sourcesContent: [platform === stalePlatform ? "previous checkout" : source],
    }));
  }
};

test("native pilot exports both platforms using independent temporary caches and cleans up", async (context) => {
  const root = await fixtureRoot(context);
  const work = [];
  const options = { root, baseEnv: { PATH: "/fixture", EXPO_PUBLIC_SUPABASE_URL: "https://example.invalid" },
    run: async (node, args, opts) => {
      assert.equal(node, process.execPath);
      assert.equal(opts.cwd, root);
      assert.ok(args.includes("--clear"));
      assert.equal(args[args.indexOf("--max-workers") + 1], "2");
      assert.deepEqual(args.filter((_, i) => args[i - 1] === "--platform"), ["ios", "android"]);
      const output = args[args.indexOf("--output-dir") + 1];
      work.push(dirname(output));
      assert.equal(opts.env.TMPDIR, join(dirname(output), "temp"));
      assert.equal(opts.env.TMPDIR, opts.env.TMP);
      assert.equal(opts.env.TMPDIR, opts.env.TEMP);
      assert.equal(opts.env.EXPO_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
      await fixtureMaps(output);
      return { status: 0 };
    } };
  assert.deepEqual(await checkNativePilot([sourcePath], options), [sourcePath]);
  assert.deepEqual(await checkNativePilot([sourcePath], options), [sourcePath]);
  assert.notEqual(work[0], work[1]);
  for (const dir of work) await assert.rejects(stat(dir), { code: "ENOENT" });
});

test("native pilot refuses stale sources or an interrupted export and cleans up either way", async (context) => {
  const root = await fixtureRoot(context);
  let workspace;
  await assert.rejects(checkNativePilot([sourcePath], { root, run: async (_, args) => {
    const output = args[args.indexOf("--output-dir") + 1];
    workspace = dirname(output);
    await fixtureMaps(output, "android");
    return { status: 0 };
  } }), /android: stale or mismatched source/);
  await assert.rejects(stat(workspace), { code: "ENOENT" });

  await assert.rejects(checkNativePilot([sourcePath], { root, run: (_, args) => {
    workspace = dirname(args[args.indexOf("--output-dir") + 1]);
    return { status: null, signal: "SIGTERM" };
  } }), /interrupted: SIGTERM/);
  await assert.rejects(stat(workspace), { code: "ENOENT" });
});

test("native pilot stops before launching Expo when scratch capacity is insufficient", async (context) => {
  const root = await fixtureRoot(context);
  await assert.rejects(checkNativePilot([sourcePath], {
    root,
    scratch(kind) {
      assert.equal(kind, "native");
      throw new Error("Offline native check not started: not enough free file slots");
    },
    run: () => assert.fail("must not spawn Expo on a refused workspace"),
  }), /not started: not enough free file slots/);
});

test("invalid cross-directory paths and unwanted inherited environment do not reach Expo", async (context) => {
  const root = await fixtureRoot(context);
  await assert.rejects(checkNativePilot(["../outside"], { root, run: () => assert.fail("must not run") }), /repository-relative/);
  await assert.rejects(checkNativePilot(["src/missing.ts"], { root, run: () => assert.fail("must not run") }), /not found/);
  const env = offlineNativeEnvironment({
    Expo_Public_Example: "unsafe", SUPABASE_TOKEN: "unsafe", PENCHANT_SMOKE_HOSTED: "1",
    Tmp: "old", TAP: "keep",
  }, "/temp-new");
  assert.equal(env.Expo_Public_Example, undefined);
  assert.equal(env.SUPABASE_TOKEN, undefined);
  assert.equal(env.PENCHANT_SMOKE_HOSTED, undefined);
  assert.equal(env.Tmp, undefined);
  assert.equal(env.TAP, "keep");
  assert.equal(env.EXPO_NO_DOTENV, "1");
});


test("native pilot can lower worker memory without weakening exact source or offline checks", async (context) => {
  const root = await fixtureRoot(context);
  assert.deepEqual(await checkNativePilot([sourcePath], {
    root,
    baseEnv: { PENCHANT_METRO_WORKERS: "1", EXPO_PUBLIC_IGNORED: "demo" },
    run: async (_, args, context) => {
      assert.equal(args[args.indexOf("--max-workers") + 1], "1");
      assert.deepEqual(args.filter((_, i) => args[i - 1] === "--platform"), ["ios", "android"]);
      assert.equal(context.env.EXPO_OFFLINE, "1");
      assert.equal(context.env.EXPO_PUBLIC_IGNORED, undefined);
      await fixtureMaps(args[args.indexOf("--output-dir") + 1]);
      return { status: 0 };
    },
  }), [sourcePath]);
});

test("the explicit caption fixture only enables local caption compilation", async (context) => {
  const root = await fixtureRoot(context);
  const launch = parseNativePilotArgs(["--caption-fixture", sourcePath]);
  assert.deepEqual(launch, { paths: [sourcePath], captionFixture: true });
  assert.deepEqual(parseNativePilotArgs([sourcePath]), { paths: [sourcePath], captionFixture: false });
  assert.throws(() => parseNativePilotArgs(["--caption-fixture", "--caption-fixture"]), /repeated/);
  assert.throws(() => parseNativePilotArgs(["--staging", sourcePath]), /Unknown/);
  const inherited = {
    EXPO_PUBLIC_PHOTO_POST_CAPTIONS: "9", EXPO_PUBLIC_ENABLE_LEDGER: "1",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1", EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1",
    EXPO_PUBLIC_SUPABASE_URL: "https://never-contact.example.invalid", EXPO_TOKEN: "never-inherit",
  };
  assert.equal(offlineNativeEnvironment(inherited, "/var/test").EXPO_PUBLIC_PHOTO_POST_CAPTIONS, undefined);
  await checkNativePilot(launch.paths, {
    root, captionFixture: launch.captionFixture, baseEnv: inherited,
    run: async (_, args, { env }) => {
      assert.equal(env.EXPO_PUBLIC_PHOTO_POST_CAPTIONS, "1");
      assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
      assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
      assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT, undefined);
      assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
      assert.equal(env.EXPO_TOKEN, undefined);
      await fixtureMaps(args[args.indexOf("--output-dir") + 1]);
      return { status: 0 };
    },
  });
});

test("retail-barcode native fixture cannot inherit live data or other hosted switches", () => {
  const launch = parseNativePilotArgs(["--retail-barcode-fixture", sourcePath]);
  assert.equal(launch.retailBarcodeFixture, true);
  const inherited = { EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE: "1", EXPO_PUBLIC_SUPABASE_URL: "hosted",
    EXPO_PUBLIC_ENABLE_LEDGER: "1", EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1" };
  assert.equal(offlineNativeEnvironment(inherited, "/var/test").EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE, undefined);
  const env = offlineNativeEnvironment(inherited, "/var/test", launch);
  assert.equal(env.EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE, "1");
  assert.equal(env.EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER, "1");
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT, undefined);
  assert.throws(() => parseNativePilotArgs(["--retail-barcode-fixture", "--retail-barcode-fixture", sourcePath]), /repeated/);
});

test("native source proofs can require an iOS-only file and confirm its absence on Android", async (context) => {
  const root = await fixtureRoot(context);
  const output = join(root, "sample-export");
  await fixtureMaps(output);
  const privateSource = "src/reader.ios.ts";
  await writeFile(join(root, privateSource), "export const foo = 1;\n");
  for (const platform of ["ios", "android"]) {
    const mapPath = join(output, "_expo", "static", "js", platform, "entry.hbc.map");
    const map = JSON.parse(await readFile(mapPath, "utf8"));
    if (platform === "ios") {
      map.sources.push(privateSource);
      map.sourcesContent.push("export const foo = 1;\n");
    }
    await writeFile(mapPath, JSON.stringify(map));
  }
  await verifyNativeExportSources(output, [privateSource], root, { onlyPlatforms: ["ios"] });
  await verifyNativeExportSources(output, [sourcePath], root, { onlyPlatforms: ["android"], absent: [privateSource] });
  await assert.rejects(verifyNativeExportSources(output, [sourcePath], root,
    { onlyPlatforms: ["ios"], absent: [privateSource] }), /unexpected source/);
});
