import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { auditObservations, auditPack, fixturePngIsReady, runCatalogAudit } from "./check-pilot-catalog.mjs";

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
  fixtureLabel, approvedSynthetic: true, moderation: { status: "approved" },
  visible: true, photoOpened: true, storeOpenedAsExpected: false, ...rest,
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

test("the same RGB pixels re-encoded with every row filter and different chunking do not fill the fifth photo slot", async t => {
  const { pack } = await lab(t);
  const { listings } = await readPack(pack);
  const original = await readFile(join(pack, listings[0].image));
  const dataParts = [];
  for (let offset = 8; offset + 12 <= original.length;) {
    const length = original.readUInt32BE(offset);
    if (original.toString("ascii", offset + 4, offset + 8) === "IDAT") {
      dataParts.push(original.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const bytes = inflateSync(Buffer.concat(dataParts));
  const rowBytes = 960, stride = rowBytes + 1;
  const refilter = (input) => {
    const output = Buffer.from(input);
    const channel = (y, x) => y >= 0 && x >= 0 ? input[y * stride + x + 1] : 0;
    for (let y = 0; y < 400; y++) {
      const row = y * stride;
      const filter = y % 5;
      assert.equal(input[row], 0);
      output[row] = filter;
      for (let x = 0; x < rowBytes; x++) {
        const a = channel(y, x - 3), b = channel(y - 1, x), c = channel(y - 1, x - 3);
        const estimate = a + b - c;
        const predictor = [0, a, b, Math.floor((a + b) / 2), [a, b, c].sort((u, v) =>
          Math.abs(u - estimate) - Math.abs(v - estimate))[0]][filter];
        output[row + x + 1] = (channel(y, x) - predictor) & 255;
      }
    }
    return output;
  };
  const encode = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const part = Buffer.alloc(data.length + 12);
    part.writeUInt32BE(data.length);
    body.copy(part, 4);
    part.writeUInt32BE(crc32(body), 8 + data.length);
    return part;
  };
  const makeImage = (input) => {
    const compressed = deflateSync(refilter(input), { level: 1 });
    const split = Math.floor(compressed.length / 2);
    return Buffer.concat([original.subarray(0, 33), encode("IDAT", compressed.subarray(0, split)),
      encode("IDAT", compressed.subarray(split)), encode("IEND", Buffer.alloc(0))]);
  };
  const clone = makeImage(bytes);
  assert.equal(fixturePngIsReady(clone), true);
  assert.equal(original.equals(clone), false);
  await writeFile(join(pack, listings[4].image), clone);
  const report = await auditPack(pack);
  assert.equal(report.ready.returning, true);
  assert.equal(report.ready.onboarding, false);
  assert.deepEqual(report.rows.map((it) => it.issues), [["duplicate-image"], [], [], [], ["duplicate-image"]]);
  const changed = Buffer.from(bytes);
  changed[changed.length - 1] ^= 1;
  await writeFile(join(pack, listings[4].image), makeImage(changed));
  assert.equal((await auditPack(pack)).ready.onboarding, true, "the check compares exact pixels, not a similarity guess");
});

test("opening a photo and approving its synthetic origin do not establish its moderation review", async t => {
  const { root } = await lab(t, false);
  const path = join(root, "observations.json");
  await writeRows(path, [
    record("unknown synthetic", { moderation: undefined }), record("pending synthetic", { moderation: { status: "pending" } }),
    record("observed"), record("concealed", { moderation: { status: "approved", is_hidden: true } }),
    record("covered", { moderation: { status: "approved", is_blurred: true } }),
  ]);
  const report = await auditObservations(path);
  assert.equal(report.counts.eligible, 1);
  assert.equal(report.ready.onboarding, false);
  assert.deepEqual(report.rows.map((it) => it.issues), [
    ["approval-not-confirmed"], ["approval-not-confirmed"], [],
    ["not-confirmed-fully-visible"], ["not-confirmed-fully-visible"],
  ]);
  assert.ok(!JSON.stringify(report).includes("pending synthetic"));
});

test("local photo grouping counts each identified photo once and keeps its observed optional link", async t => {
  const { root } = await lab(t, false);
  const path = join(root, "grouped.json");
  const row = (fixtureLabel, photoGroup, storeOpenedAsExpected = false) => ({ fixtureLabel, photoGroup,
    storeOpenedAsExpected, approvedSynthetic: true, visible: true, photoOpened: true,
    moderation: { status: "approved" } });
  await writeFile(path, JSON.stringify({ listings: [
    row("local A", "photo-1"), row("local B", "photo-1", true),
    row("local C", undefined), row("local D", "private-example/unsafe-value"),
    row("local E", "photo-2"),
  ] }));
  const report = await auditObservations(path);
  assert.equal(report.photoIdentity, "operator-grouped");
  assert.equal(report.counts.eligible, 2);
  assert.equal(report.counts.optionalExternal, 1);
  assert.deepEqual(report.rows.map((r) => r.issues), [
    ["repeated-photo-group"], [], ["photo-group-unverified"], ["photo-group-unverified"], [],
  ]);
  assert.doesNotMatch(JSON.stringify(report), /local A|unsafe-value|photo-1/);
});
