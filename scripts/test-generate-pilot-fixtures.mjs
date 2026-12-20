import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { auditPack } from "./check-pilot-catalog.mjs";

const root = await mkdtemp(join(tmpdir(), "penchant-pilot-fixtures-"));
try {
  const target = join(root, "five-products");
  const script = fileURLToPath(new URL("./generate-pilot-fixtures.mjs", import.meta.url));
  const run = (out, ...args) => spawnSync(process.execPath, [script, "--out", out, ...args], { encoding: "utf8" });
  const result = run(target);
  assert.equal(result.status, 0, result.stderr);
  const { listings, purpose } = JSON.parse(await readFile(join(target, "listings.json"), "utf8"));
  assert.match(purpose, /separate approval/);
  assert.equal(listings.length, 5);
  assert.equal(new Set(listings.map(({ category }) => category)).size, 5);
  assert.equal(new Set(listings.map(({ image }) => image)).size, 5);
  assert.equal((await readdir(target)).length, 6);
  const images = [];
  for (const listing of listings) {
    assert.match(listing.title, /^PENCHANT Pilot/);
    assert.equal(new URL(listing.storeUrl).hostname, "example.com");
    const png = await readFile(join(target, listing.image));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), 320);
    assert.equal(png.readUInt32BE(20), 400);
    assert.equal(png.toString("ascii", 37, 41), "IDAT");
    const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    assert.equal(pixels.length, (320 * 3 + 1) * 400);
    assert.ok(!images.some((image) => image.equals(pixels)), "fixture illustrations must be distinct");
    images.push(pixels);
  }
  assert.notEqual(run(target).status, 0, "rerunning must not overwrite existing images or listing data");
  assert.match(await readFile(join(target, "listings.json"), "utf8"), /Teal Table Lamp/);
  const photos = join(root, "photo-only");
  const photoResult = run(photos, "--photo-only");
  assert.equal(photoResult.status, 0, photoResult.stderr);
  const photoManifest = JSON.parse(await readFile(join(photos, "listings.json"), "utf8"));
  assert.match(photoManifest.purpose, /synthetic image-only.*separate approval/);
  assert.equal(photoManifest.listings.length, 5);
  for (const listing of photoManifest.listings) {
    assert.deepEqual(Object.keys(listing).sort(), ["category", "image", "title"]);
    assert.deepEqual(await readFile(join(photos, listing.image)), await readFile(join(target, listing.image)));
  }
  const audit = await auditPack(photos);
  assert.deepEqual(audit.ready, { returning: true, onboarding: true, external: false });
  assert.notEqual(run(photos, "--photo-only").status, 0);
  assert.notEqual(run(join(root, "unknown"), "--some-other-option").status, 0);
  console.log("Five distinct 4:5 PNGs, compatible defaults, lean photo-only metadata and no-overwrite behavior verified.");
} finally {
  await rm(root, { recursive: true, force: true });
}
