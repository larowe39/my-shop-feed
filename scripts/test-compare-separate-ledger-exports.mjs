import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { compareLedgerWindows, compareSeparateLedgerExports, parseReportFlags } from "./summarize-feedback-ledger.mjs";

const fixture = (n, surface, body, when) => ({
  id: "feffe000-0000-4000-8000-" + String(n).padStart(12, "0"),
  surface, body, kind: "blocked", created_at: when,
});
const current = [fixture(21, "photo", "The photo page timed out. Current synthetic private marker.", "2026-10-02T00:00:00Z")];
const prior = [fixture(22, "feed", 'The For You feed never loaded.\r\nEarlier marker, "private".', "2026-10-01T23:59:59.999999Z")];
const options = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 1, expectedPrevious: 1 };
const cli = fileURLToPath(new URL("./summarize-feedback-ledger.mjs", import.meta.url));
const flags = ["--from", options.from, "--until", options.until, "--expected", "1", "--expected-previous", "1", "--format", "markdown"];
const csv = (rows) => ["id,surface,kind,body,created_at", ...rows.map(({id,surface,kind,body,created_at}) =>
  [id, surface, kind, '"' + body.replaceAll('"', '""') + '"', created_at].join(","))].join("\r\n") + "\r\n";
const run = (args, input) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input, timeout: 5000 });

test("separate exports and a combined fixture produce the same count-only comparison", () => {
  const result = compareSeparateLedgerExports(current, prior, options);
  assert.deepEqual(result, compareLedgerWindows([...current, ...prior], options));
  assert.deepEqual(result.receipts, { current: 1, previous: 1, change: 0 });
  assert.throws(() => compareSeparateLedgerExports(prior, current, options), /expected window/);
});

test("an extra prior-window receipt in the current file is rejected even if aggregate counts would work", () => {
  assert.throws(() => compareSeparateLedgerExports([...current, ...prior], [], options), /count|own verified window/);
  const earlierOutside = { ...prior[0], id: "feffe000-0000-4000-8000-000000000029",
    created_at: "2026-09-29T23:00:00Z" };
  assert.throws(() => compareSeparateLedgerExports(current, [earlierOutside, ...prior], options), /own verified window/);
});

test("network paths and URL-shaped input are rejected as non-local paths", () => {
  for (const value of ["//private-server/ledger", "\\\\private-server\\ledger", "https://example.invalid/prior.json", "file:///prior.json"]) {
    assert.throws(() => parseReportFlags(["--previous-export", value]), /local file/);
  }
  assert.equal(parseReportFlags(["--previous-export", "C:\\private\\prior.json"]).previousExport, "C:\\private\\prior.json");
});

test("CLI uses two verified local inputs and never prints a raw comment, ID, or path", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "viewer-ledger-synthetic-"));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  const previousJson = join(folder, "synthetic prior.json");
  const previousCsv = join(folder, "synthetic prior.csv");
  writeFileSync(previousJson, JSON.stringify(prior));
  writeFileSync(previousCsv, csv(prior));
  const combined = run(flags, JSON.stringify([...current, ...prior]));
  const separate = run([...flags, "--previous-export", previousJson], JSON.stringify(current));
  const separateCsv = run([...flags, "--previous-export", previousCsv, "--input-format", "csv"], csv(current));
  assert.equal(combined.status, 0, combined.stderr);
  assert.equal(separate.status, 0, separate.stderr);
  assert.equal(separateCsv.status, 0, separateCsv.stderr);
  assert.equal(separate.stdout, combined.stdout);
  assert.equal(separateCsv.stdout, combined.stdout);
  assert.doesNotMatch(separate.stdout + separate.stderr + separateCsv.stdout + separateCsv.stderr,
    /feffe000|synthetic private marker|Earlier marker|viewer-ledger-synthetic|synthetic prior/i);
  for (const args of [
    [...flags, "--previous-export", previousJson, "--include-text"],
    [...flags, "--previous-export", previousJson + ".missing"],
    [...flags.filter((_, i) => i !== 6 && i !== 7), "--previous-export", previousJson],
  ]) {
    const bad = run(args, JSON.stringify(current));
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, "");
    assert.doesNotMatch(bad.stderr, /feffe000|marker|viewer-ledger-synthetic|synthetic prior/i);
  }
});

test("the prior export must be a regular file and cannot be a directory or link", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "viewer-ledger-synthetic-kind-"));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  const ordinary = join(folder, "fixture.json");
  const link = join(folder, "fixture-link.json");
  writeFileSync(ordinary, JSON.stringify(prior));
  const rejectedDirectory = run([...flags, "--previous-export", folder], JSON.stringify(current));
  assert.equal(rejectedDirectory.status, 1);
  assert.equal(rejectedDirectory.stdout, "");
  assert.ok(!rejectedDirectory.stderr.includes(folder));
  if (process.platform !== "win32") {
    symlinkSync(ordinary, link);
    const rejectedLink = run([...flags, "--previous-export", link], JSON.stringify(current));
    assert.equal(rejectedLink.status, 1);
    assert.equal(rejectedLink.stdout, "");
    assert.ok(!rejectedLink.stderr.includes(link));
  }
  assert.equal(run([...flags, "--previous-export", ordinary], JSON.stringify(current)).status, 0);
});
