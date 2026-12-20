import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { parseLedgerCsv } from "../lib/feedbackLedgerCsv.mjs";

const id = (n) => "f0f0f0f0-0000-4000-8000-" + String(n).padStart(12, "0");
const csvField = (s) => '"' + s.replaceAll('"', '""') + '"';
const header = "id,surface,kind,body,created_at";
const oldComment = 'Private-old-marker: picture, "caption".\r\nThe first line wrapped.';
const currentComment = "Private-current-marker: cannot find Saved by caption.";
const first = [id(1), "saved_history", "disliked", csvField(oldComment), "2026-10-01 12:34:56.123456+00"].join(",");
const second = [id(2), "profile", "blocked", csvField(currentComment), "2026-10-02 04:45:00-04"].join(",");
const exportText = "\uFEFF" + [header, first, second].join("\r\n") + "\r\n";
const report = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
const run = (args, input = exportText) => spawnSync(process.execPath, [report.pathname, ...args],
  { input, encoding: "utf8" });

test("strict CSV accepts quoted lines and punctuation, and preserves timestamp precision", () => {
  const [old, current] = parseLedgerCsv(exportText);
  assert.deepEqual(old, { id: id(1), surface: "saved_history", kind: "disliked", body: oldComment,
    created_at: "2026-10-01T12:34:56.123456+00:00" });
  assert.equal(current.created_at, "2026-10-02T04:45:00-04:00");
  assert.deepEqual(parseLedgerCsv("body,kind,created_at,surface,id\n" +
      [csvField(oldComment), "disliked", "2026-10-01T12:34:56.123456Z", "saved_history", id(1)].join(",")),
    [{ ...old, created_at: "2026-10-01T12:34:56.123456Z" }]);
});

test("the operator CSV comparison is count-only and aligns the same prior window as JSON", () => {
  const args = ["--format", "markdown", "--from", "2026-10-02T00:00:00Z", "--until", "2026-10-03T00:00:00Z",
    "--expected", "1", "--expected-previous", "1"];
  const csv = run(["--input-format", "csv", ...args]);
  const json = run(args, JSON.stringify(parseLedgerCsv(exportText)));
  assert.equal(csv.status, 0, csv.stderr);
  assert.equal(json.status, 0, json.stderr);
  assert.equal(csv.stdout, json.stdout);
  assert.match(csv.stdout, /Verified feedback receipts: 1 now, 1 prior/);
  assert.doesNotMatch(csv.stdout, /Private-(old|current)-marker|f0f0f0f0/);
});

test("malformed or unverified CSV never produces partial output or raw comments", () => {
  for (const [args, input] of [
    [["--input-format", "csv", "--expected", "2"], header + ",account_id\n" + first + ",private-identifier"],
    [["--input-format", "csv", "--expected", "2"], header + "\n" + first + "\n" + first],
    [["--input-format", "csv", "--expected", "1"], header + '\n' + id(4) + ',post,blocked,"secret and unfinished'],
    [["--input-format", "csv", "--expected", "3"], exportText],
    [["--input-format", "csv"], exportText],
    [["--input-format", "csv", "--expected", "2", "--include-text"], exportText],
  ]) {
    const result = run(args, input);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /Private-|secret|private-identifier|f0f0/);
  }
});
