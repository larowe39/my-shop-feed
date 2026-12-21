import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compareLedgerWindows } from "../summarize-feedback-ledger.mjs";

// The current rows came from a disposable browser ledger. Only the prior
// window below is invented. Never use this fixture on an operator export.
export function verifyDisposableViewerComparison(current) {
  assert.equal(current.length, 3);
  const timestamps = current.map(row => Date.parse(row.created_at));
  assert.ok(timestamps.every(Number.isFinite));
  const start = Math.min(...timestamps) - 1000;
  const from = new Date(start).toISOString();
  const until = new Date(Math.max(...timestamps) + 1000).toISOString();
  const feed = current.find(row => row.surface === "feed");
  assert.ok(feed);
  const prior = [
    { ...feed, id: "42820505-aaaa-4000-8000-000000000001", created_at: new Date(start - 2).toISOString() },
    { id: "42820505-aaaa-4000-8000-000000000002", surface: "photo", kind: "blocked",
      body: 'The photo image never loaded after retrying.\r\nPrivate comparison fixture, "prior only".',
      created_at: new Date(start - 1).toISOString() },
  ];
  const rows = [...prior, ...current];
  const proof = compareLedgerWindows(rows, { from, until, expected: 3, expectedPrevious: 2 });
  assert.equal(proof.exportCountsVerified, true);
  assert.deepEqual(proof.receipts, { current: 3, previous: 2, change: 1 });
  assert.deepEqual(proof.priorIssueTypesNotRepeated.filter(row => row.topic === "photo-image-load-failed"), [
    { surface: "photo", topic: "photo-image-load-failed", kind: "blocked", previous: 1, current: 0 },
  ]);

  const csvField = (value) => '"' + value.replaceAll('"', '""') + '"';
  const csvExport = (input) => ["id,surface,kind,body,created_at",
    ...input.map(({ id, surface, kind, body, created_at }) => [id, surface, kind, csvField(body), created_at].join(",")),
  ].join("\r\n") + "\r\n";
  const csv = csvExport(rows);
  const cli = fileURLToPath(new URL("../summarize-feedback-ledger.mjs", import.meta.url));
  const args = ["--from", from, "--until", until, "--expected", "3", "--format", "markdown"];
  const json = spawnSync(process.execPath, [cli, ...args, "--expected-previous", "2"],
    { input: JSON.stringify(rows), encoding: "utf8" });
  const text = spawnSync(process.execPath, [cli, ...args, "--expected-previous", "2", "--input-format", "csv"],
    { input: csv, encoding: "utf8" });
  assert.equal(json.status, 0, json.stderr);
  assert.equal(text.status, 0, text.stderr);
  assert.equal(json.stdout, text.stdout);
  assert.match(text.stdout, /Verified feedback receipts: 3 now, 2 prior/);
  const checks = text.stdout.split("## Suggested first checks")[1].split("\n## ")[0];
  assert.match(checks, /Photo \/ Photo page not loading:/);
  assert.doesNotMatch(checks, /Photo image not loading/);
  assert.match(text.stdout.split("## Earlier feedback not repeated in this window")[1],
    /Photo image not loading: 0 current receipts; 1 prior/);

  const mismatch = spawnSync(process.execPath, [cli, ...args, "--expected-previous", "1", "--input-format", "csv"],
    { input: csv, encoding: "utf8" });
  assert.equal(mismatch.status, 1);
  assert.equal(mismatch.stdout, "");
  for (const row of rows) {
    assert.ok(!text.stdout.includes(row.body) && !text.stdout.includes(row.id));
    assert.ok(!mismatch.stderr.includes(row.body) && !mismatch.stderr.includes(row.id));
  }
  assert.doesNotMatch(text.stdout + mismatch.stderr, /Private comparison fixture/);

  // A verified count is not enough if the source included a broader projection.
  // Even an extra field on a receipt outside the requested window is rejected.
  const wide = [{ ...prior[0], account_id: "out-of-scope synthetic column" }, ...prior.slice(1), ...current];
  const rejected = spawnSync(process.execPath, [cli, ...args, "--expected-previous", "2"], {
    input: JSON.stringify(wide), encoding: "utf8",
  });
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
  assert.doesNotMatch(rejected.stderr, /out-of-scope synthetic column|Private comparison fixture|account_id/);

  // Keep exactly two synthetic raw files' worth of data: the prior file and
  // the current stream. Compare to the in-memory combined brief, never write it.
  const dir = mkdtempSync(join(tmpdir(), "penchant-private-ledger-fixture-"));
  try {
    const priorJson = join(dir, "private prior.json");
    const priorCsv = join(dir, "private prior.csv");
    writeFileSync(priorJson, JSON.stringify(prior), { mode: 0o600 });
    writeFileSync(priorCsv, csvExport(prior), { mode: 0o600 });
    const bothCounts = [...args, "--expected-previous", "2"];
    for (const [extra, input] of [
      [["--previous-export", priorJson], JSON.stringify(current)],
      [["--previous-export", priorCsv, "--input-format", "csv"], csvExport(current)],
    ]) {
      const separate = spawnSync(process.execPath, [cli, ...bothCounts, ...extra], { input, encoding: "utf8" });
      assert.equal(separate.status, 0, separate.stderr);
      assert.equal(separate.stdout, json.stdout);
      assert.ok(!separate.stdout.includes(dir));
    }
    writeFileSync(priorJson, JSON.stringify(current), { mode: 0o600 });
    const swapped = spawnSync(process.execPath, [cli, ...bothCounts, "--previous-export", priorJson], {
      input: JSON.stringify(prior), encoding: "utf8",
    });
    assert.equal(swapped.status, 1);
    assert.equal(swapped.stdout, "");
    assert.ok(!swapped.stderr.includes(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
