import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifyNativeExportSources } from "./verify-native-export-sources.mjs";

const source = "app/example.tsx";
const current = "export const example = 42;\n";
async function fixture(t, androidSource = current, { omitAndroidBundle = false, androidName = source } = {}) {
  const root = await mkdtemp(join(tmpdir(), "native-export-source-fixture-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "app"));
  await writeFile(join(root, source), current);
  const out = join(root, "export");
  for (const [platform, path, contents] of [["ios", source, current], ["android", androidName, androidSource]]) {
    const dir = join(out, "_expo", "static", "js", platform);
    await mkdir(dir, { recursive: true });
    if (platform !== "android" || !omitAndroidBundle) await writeFile(join(dir, "entry.hbc"), "synthetic");
    await writeFile(join(dir, "entry.hbc.map"), JSON.stringify({ sources: [`../workspace/${path}`], sourcesContent: [contents] }));
  }
  return { out, root };
}

test("verifies exact app source in both Hermes exports", async (t) => {
  const { out, root } = await fixture(t);
  assert.deepEqual(await verifyNativeExportSources(out, [source], root), [source]);
});

test("rejects a stale Android source even if iOS is current", async (t) => {
  const { out, root } = await fixture(t, "stale fixture");
  await assert.rejects(verifyNativeExportSources(out, [source], root), /android: stale or mismatched/);
});

test("rejects a source map without a corresponding bundle", async (t) => {
  const { out, root } = await fixture(t, current, { omitAndroidBundle: true });
  await assert.rejects(verifyNativeExportSources(out, [source], root), /android: source map has no matching bundle/);
});

test("rejects an absent source even when that export has other modules", async (t) => {
  const { out, root } = await fixture(t, current, { androidName: "app/another.tsx" });
  await assert.rejects(verifyNativeExportSources(out, [source], root), /android: source missing/);
});
