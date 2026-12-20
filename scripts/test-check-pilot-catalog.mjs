import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { auditObservations, auditPack, decodeFixturePixels, fixturePngIsReady, runCatalogAudit } from "./check-pilot-catalog.mjs";

const generator = fileURLToPath(new URL("./generate-pilot-fixtures.mjs", import.meta.url));
async function lab(t, createPack = true) {
  const root = await mkdtemp(join(tmpdir(), "pilot-audit-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pack = join(root, "pack");
  if (createPack) {
    const made = spawnSync(process.execPath, [generator, "--out", pack], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stderr);
  }
  return { root, pack };
}
const readPack = async (pack) => JSON.parse(await readFile(join(pack, "listings.json"), "utf8"));
const writeRows = (p, rows) => writeFile(p, JSON.stringify({ listings: rows }));
const record = (fixtureLabel, rest = {}) => ({
  fixtureLabel, approvedSynthetic: true, visible: true, photoOpened: true, storeOpenedAsExpected: false, ...rest,
});

test("the exact generator pack clears both local fixture counts without changing it", async t => {
  const { pack } = await lab(t);
  const before = await readPack(pack);
  const report = await auditPack(pack);
  assert.deepEqual(report.counts, { provided: 5, eligible: 5, returningBuyer: 5, returningViewer: 5, optionalExternal: 5 });
  assert.deepEqual(report.ready, { returning: true, onboarding: true, external: true });
  assert.match(report.scope, /not Staging/);
  assert.ok(report.rows.every((r) => !r.issues.length));
  assert.deepEqual(await readPack(pack), before);
});

test("one ready fixture can support returning viewer while four are still needed for onboarding", async t => {
  const { pack } = await lab(t);
  const { listings } = await readPack(pack);
  await writeRows(join(pack, "listings.json"), listings.slice(0, 1));
  const lines = [];
  const print = (line) => lines.push(line);
  assert.equal(await runCatalogAudit(["--pack", pack, "--require", "returning"], print, print), 0);
  assert.match(lines.join("\n"), /First-account onboarding: 1\/5 eligible, needs 4 more/);
  assert.equal(await runCatalogAudit(["--pack", pack, "--require", "onboarding"], print, print), 1);
});

test("missing image, corrupted image, duplicate photos and unsafe store link are diagnosed separately", async t => {
  const { pack } = await lab(t);
  const { listings } = await readPack(pack);
  await copyFile(join(pack, listings[0].image), join(pack, listings[1].image));
  await rm(join(pack, listings[2].image));
  const corrupted = await readFile(join(pack, listings[3].image));
  corrupted[corrupted.length - 1] ^= 1;
  assert.equal(fixturePngIsReady(corrupted), false);
  await writeFile(join(pack, listings[3].image), corrupted);
  listings[4].storeUrl = "mailto:fixture@example.invalid";
  await writeRows(join(pack, "listings.json"), listings);
  const report = await auditPack(pack);
  assert.deepEqual(report.counts, { provided: 5, eligible: 1, returningBuyer: 0, returningViewer: 1, optionalExternal: 0 });
  assert.deepEqual(report.rows.map((x) => x.issues), [
    ["duplicate-image"], ["duplicate-image"], ["missing-or-unreadable-image"],
    ["wrong-or-unreadable-fixture-image"], [],
  ]);
  assert.equal(report.rows[4].externalIssue, "invalid-optional-example-target");
  assert.equal(report.rows[4].eligible, true);
  assert.equal(report.ready.returning, true);
  assert.equal(report.ready.external, false);
});

test("duplicate labels, covered photos, and unverified observations do not count", async t => {
  const { root } = await lab(t, false);
  const path = join(root, "observations.json");
  await writeRows(path, [
    record("fixture-one", { storeOpenedAsExpected: true }),
    record("fixture-two", { storeUrl: "https://example.invalid", photoOpened: false }),
    record("fixture-three", { moderation: { status: "blurred" }, storeOpenedAsExpected: true }),
    record("fixture-four"), record("FIXTURE-Four"),
    record("fixture-five", { approvedSynthetic: false }),
  ]);
  const partial = await auditObservations(path);
  assert.deepEqual(partial.counts, { provided: 6, eligible: 1, returningBuyer: 1, returningViewer: 1, optionalExternal: 1 });
  assert.ok(partial.rows[1].issues.includes("photo-not-confirmed"));
  assert.ok(partial.rows[2].issues.includes("not-confirmed-fully-visible"));
  assert.ok(partial.rows[3].issues.includes("duplicate-fixture-label"));
  assert.ok(partial.rows[5].issues.includes("approval-not-confirmed"));
  assert.ok(!JSON.stringify(partial).includes("fixture-one"));
  await writeRows(path, [1, 2, 3, 4, 5].map(n => record(`synthetic-${n}`, { storeOpenedAsExpected: n === 1 })));
  const complete = await auditObservations(path);
  assert.deepEqual(complete.ready, { returning: true, onboarding: true, external: true });
  assert.match(complete.scope, /no live checks/);
});

test("malformed input and symlinked photos are not treated as evidence", async t => {
  const { root, pack } = await lab(t);
  const { listings } = await readPack(pack);
  const correct = join(pack, listings[0].image);
  const outside = join(root, "outside.png");
  await copyFile(correct, outside);
  await rm(correct);
  await symlink(outside, correct);
  assert.deepEqual((await auditPack(pack)).rows[0].issues, ["missing-or-unreadable-image"]);
  const lines = [];
  const print = (line) => lines.push(line);
  const bad = join(root, "bad.json");
  await writeFile(bad, "not JSON");
  assert.equal(await runCatalogAudit(["--observations", bad, "--json"], print, print), 2);
  assert.match(lines[0], /Nothing was uploaded or changed/);
});

test("unbranded photos with no product links still satisfy both photo-first catalog gates", async (t) => {
  const { root, pack } = await lab(t);
  const { listings } = await readPack(pack);
  await writeRows(join(pack, "listings.json"), listings.map(({ brand, storeUrl, ...photo }) => photo));
  const lines = [];
  const print = (line) => lines.push(line);
  const report = await auditPack(pack);
  assert.deepEqual(report.ready, { returning: true, onboarding: true, external: false });
  assert.ok(report.rows.every((row) => row.eligible && !row.issues.length && row.externalIssue === null));
  assert.equal(await runCatalogAudit(["--pack", pack], print, print), 0);
  assert.equal(await runCatalogAudit(["--pack", pack, "--require", "external"], print, print), 1);
  assert.match(lines.join("\n"), /Optional external-link check: 0 usable/);
  const observed = join(root, "operator.json");
  await writeRows(observed, [record("local placeholder", { storeOpenedAsExpected: undefined })]);
  const observation = await auditObservations(observed);
  assert.deepEqual(observation.ready, { returning: true, onboarding: false, external: false });
  assert.ok(!JSON.stringify(observation).includes("local placeholder"));
  assert.equal(observation.rows[0].externalIssue, null);
});

function encodeEquivalentFixture(rgb, filters = [0, 1, 2, 3, 4]) {
  const rows = 400, rowBytes = 320 * 3;
  const scan = Buffer.alloc(rows * (rowBytes + 1));
  const get = (y, x) => y >= 0 && x >= 0 ? rgb[y * rowBytes + x] : 0;
  for (let y = 0; y < rows; y++) {
    const filter = filters[y % filters.length];
    scan[y * (rowBytes + 1)] = filter;
    for (let x = 0; x < rowBytes; x++) {
      const a = get(y, x - 3), b = get(y - 1, x), c = get(y - 1, x - 3);
      const guess = a + b - c;
      const nearest = [a, b, c].sort((u, v) => Math.abs(u - guess) - Math.abs(v - guess))[0];
      const predict = [0, a, b, Math.trunc((a + b) / 2), nearest][filter] ?? 0;
      scan[y * (rowBytes + 1) + 1 + x] = (get(y, x) - predict) & 255;
    }
  }
  const chunk = (name, body) => {
    const type = Buffer.from(name);
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length);
    type.copy(out, 4);
    body.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([type, body])), body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(320);
  header.writeUInt32BE(rows, 4);
  header[8] = 8;
  header[9] = 2;
  const data = deflateSync(scan, { level: 1 });
  const split = Math.floor(data.length / 2);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
    chunk("IDAT", data.subarray(0, split)), chunk("IDAT", data.subarray(split)), chunk("IEND", Buffer.alloc(0))]);
}

test("identical rendered fixture pixels cannot fill two setup slots under different encodings", async (t) => {
  const { pack } = await lab(t);
  const { listings } = await readPack(pack);
  const original = await readFile(join(pack, listings[0].image));
  const pixels = decodeFixturePixels(original);
  assert.ok(pixels);
  const alternate = encodeEquivalentFixture(pixels);
  assert.notDeepEqual(alternate, original, "different chunking and filters produce different bytes");
  assert.deepEqual(decodeFixturePixels(alternate), pixels);
  await writeFile(join(pack, listings[1].image), alternate);
  const report = await auditPack(pack);
  assert.deepEqual(report.rows[0].issues, ["duplicate-image"]);
  assert.deepEqual(report.rows[1].issues, ["duplicate-image"]);
  assert.equal(report.counts.eligible, 3);
  assert.equal(report.ready.onboarding, false);
  assert.equal(report.needs.onboarding, 2);

  const changed = Buffer.from(pixels);
  changed[changed.length - 1] ^= 1;
  await writeFile(join(pack, listings[1].image), encodeEquivalentFixture(changed));
  assert.equal((await auditPack(pack)).ready.onboarding, true, "exact pixel difference is not a duplicate");
  assert.equal(fixturePngIsReady(encodeEquivalentFixture(pixels, [5])), false);
});
