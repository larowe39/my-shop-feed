import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { parseReportFlags, summarizeLedger } from "./summarize-feedback-ledger.mjs";

const entry = (n, kind, day, surface) => ({
  id: "f0f0f0f0-0000-4000-8000-" + String(n).padStart(12, "0"),
  surface, kind, body: "private fixture " + n, created_at: `2026-10-0${day}T00:00:00Z`,
});
const rows = [entry(1, "suggestion", 1, "post"), entry(2, "blocked", 2, "search"),
  entry(3, "disliked", 2, "photo"), entry(4, "disliked", 3, "photo")];
const window = { from: "2026-10-01T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 3 };

test("complete reports count all rows in a half-open window and prioritize blockers", () => {
  const result = summarizeLedger(rows, window);
  assert.equal(result.total, 3);
  assert.equal(result.rowsOutsideWindow, 1);
  assert.equal(result.exportCountVerified, true);
  assert.deepEqual(result.byKind, { blocked: 1, disliked: 1, suggestion: 1 });
  assert.deepEqual(result.groups.map(({ surface }) => surface), ["search", "photo", "post"]);
  assert.doesNotMatch(JSON.stringify(result), /private fixture|f0f0f0f0/);
});

test("only an explicit private review includes original text; exports cannot silently drop or duplicate rows", () => {
  const review = summarizeLedger(rows, { ...window, includeText: true });
  assert.equal(review.groups[0].entries[0].text, "private fixture 2");
  assert.doesNotMatch(JSON.stringify(review), /f0f0f0f0/);
  assert.throws(() => summarizeLedger(rows.slice(1), window), /count/);
  assert.throws(() => summarizeLedger([rows[0], ...rows], window), /Duplicate/);
  assert.throws(() => summarizeLedger([{ ...rows[0], id: undefined }, ...rows.slice(1)], window), /require an ID/);
  assert.throws(() => summarizeLedger(rows, { from: "yesterday" }), /ISO timestamp/);
  assert.deepEqual(parseReportFlags(["--expected", "0", "--include-text"]), { expected: 0, includeText: true });
  assert.throws(() => parseReportFlags(["--expected", ""]));
});

test("malformed export never echoes source text in CLI output or errors", () => {
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const result = spawnSync(process.execPath, [script.pathname], { input: "PRIVATE_SOURCE_TEXT not valid JSON", encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.doesNotMatch(result.stderr, /PRIVATE_SOURCE_TEXT/);
});
