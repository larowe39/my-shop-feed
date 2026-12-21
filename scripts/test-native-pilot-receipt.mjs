import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { offlineNativeEnvironment, parseNativePilotArgs } from "./check-native-pilot.mjs";
import { nativePilotReceipt, nativeReceiptDestination, readNativePilotIdentity, writeNativePilotReceipt } from "./native-pilot-receipt.mjs";

const clean = { sourceSha: "a".repeat(40), sourceTree: "b".repeat(40) };
const path = "app/example.tsx";

test("native receipt needs paired options and doesn't change previous parsing", () => {
  assert.deepEqual(parseNativePilotArgs([path]), { paths: [path], captionFixture: false });
  assert.throws(() => parseNativePilotArgs(["--receipt", "/tmp/proof.json", path]), /used together/);
  assert.throws(() => parseNativePilotArgs(["--evidence-for", clean.sourceSha, path]), /used together/);
  assert.throws(() => parseNativePilotArgs(["--receipt", "--caption-fixture", path]), /require a value/);
  assert.deepEqual(parseNativePilotArgs(["--retail-barcode-fixture", "--receipt", "/tmp/proof.json",
    "--evidence-for", clean.sourceSha, path]), {
    paths: [path], captionFixture: false, retailBarcodeFixture: true, receipt: "/tmp/proof.json", evidenceFor: clean.sourceSha,
  });
});

test("receipt is exact, scoped, and does not turn an offline export into a physical or hosted test", () => {
  const options = {
    before: clean, after: clean, paths: [path], verified: [path],
    fixtures: { retailBarcodeFixture: true, EXPO_TOKEN: "do-not-store" },
    completedAt: "2030-01-02T00:00:00Z",
  };
  const result = nativePilotReceipt(options);
  assert.deepEqual(result, {
    schema: "penchant-offline-native-receipt-v1",
    scope: "offline native source-map verification only",
    ...clean,
    completedAt: options.completedAt,
    platforms: ["ios", "android"],
    matchedSources: [path],
    fixtures: { caption: false, taggedComposer: true, retailBarcode: true },
    physicalDeviceTested: false,
    hostedServicesTested: false,
  });
  assert.throws(() => nativePilotReceipt({ ...options, verified: [] }), /same source identity/);
  assert.throws(() => nativePilotReceipt({ ...options, after: { ...clean, sourceTree: "c".repeat(40) } }), /same source identity/);
});

test("a native receipt requires a clean checkout and a new destination outside Git", async () => {
  const work = await mkdtemp(join(tmpdir(), "native-proof-test-"));
  try {
    const repo = join(work, "repo");
    await mkdir(join(repo, "app"), { recursive: true });
    await writeFile(join(repo, path), "const value = 1;\n");
    const git = (args) => execFileSync("git", args, { cwd: repo, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" }).trim();
    git(["init", "-q"]);
    git(["add", "--", path]);
    git(["-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "synthetic source"]);
    const revision = git(["rev-parse", "HEAD"]);
    const identity = readNativePilotIdentity(repo, revision, [path]);
    assert.equal(identity.sourceSha, revision);
    assert.equal(identity.sourceTree, git(["rev-parse", "HEAD^{tree}"]));
    assert.throws(() => readNativePilotIdentity(repo, revision, ["missing.ts"]), /tracked regular files/);
    assert.throws(() => readNativePilotIdentity(repo, revision, ["../outside.ts"]), /repository-relative/);
    await assert.rejects(nativeReceiptDestination(repo, join(repo, "inside.json")), /outside/);
    const target = await nativeReceiptDestination(repo, join(work, "first.json"));
    await writeNativePilotReceipt(target, identity);
    assert.deepEqual(JSON.parse(await readFile(target, "utf8")), identity);
    await assert.rejects(writeNativePilotReceipt(target, { bad: true }), /unused output/);
    assert.deepEqual(JSON.parse(await readFile(target, "utf8")), identity);
    await writeFile(join(repo, path), "const value = 2;\n");
    assert.throws(() => readNativePilotIdentity(repo, revision, [path]), /clean checkout/);
  } finally { await rm(work, { recursive: true, force: true }); }
});

test("the photo gesture fixture opts in only for an offline paired export", () => {
  const ordinary = offlineNativeEnvironment({ EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE: "1" }, "/tmp/pilot");
  const photo = offlineNativeEnvironment({}, "/tmp/pilot", { photoGesturesFixture: true });
  assert.equal(ordinary.EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE, undefined);
  assert.equal(photo.EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE, "1");
  assert.equal(photo.EXPO_PUBLIC_PENCHANT_FEED_DOUBLE_TAP_LIKE, "1");
  assert.equal(photo.EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER,"1");
  assert.equal(photo.EXPO_PUBLIC_SUPABASE_URL,"http://127.0.0.1:54321");
  assert.deepEqual(parseNativePilotArgs(["--photo-gestures-fixture", path]),
    { paths:[path], captionFixture:false, photoGesturesFixture:true });
  const n = nativePilotReceipt({before:clean,after:clean,paths:[path],verified:[path],fixtures:{photoGesturesFixture:true}});
  assert.equal(n.fixtures.photoGestures,true);
  assert.equal(n.fixtures.taggedComposer,true);
  assert.equal(n.physicalDeviceTested,false);
  assert.equal(n.hostedServicesTested,false);
});
