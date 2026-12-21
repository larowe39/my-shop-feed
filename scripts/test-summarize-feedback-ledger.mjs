import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { ledgerTopicMentions } from "../lib/feedbackTopics.mjs";
import { compareLedgerWindows, parseReportFlags, summarizeLedger } from "./summarize-feedback-ledger.mjs";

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

test("compares a preceding equal window without double-counting the boundary or exposing messages", () => {
  const current = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 2, expectedPrevious: 1 };
  const result = compareLedgerWindows(rows, current);
  assert.deepEqual(result.previousWindow, { from: "2026-10-01T00:00:00.000Z", until: current.from });
  assert.deepEqual(result.receipts, { current: 2, previous: 1, change: 1 });
  assert.deepEqual(result.byKind.blocked, { current: 1, previous: 0, change: 1 });
  assert.deepEqual(result.bySection, [
    { surface: "search", kind: "blocked", current: 1, previous: 0, change: 1 },
    { surface: "photo", kind: "disliked", current: 1, previous: 0, change: 1 },
    { surface: "post", kind: "suggestion", current: 0, previous: 1, change: -1 },
  ]);
  assert.equal(result.exportCountsVerified, true);
  assert.doesNotMatch(JSON.stringify(result), /private fixture|f0f0f0f0/);
  assert.throws(() => compareLedgerWindows(rows, { ...current, expectedPrevious: 2 }), /count/);
  assert.throws(() => compareLedgerWindows(rows, { ...current, includeText: true }), /cannot include/);
  assert.throws(() => compareLedgerWindows(rows, { ...current, from: undefined }), /both window boundaries/);
  assert.throws(() => compareLedgerWindows(rows, { ...current, expected: undefined }), /verified counts/);
  assert.throws(() => compareLedgerWindows(rows, { ...current, from: "2026-10-02T00:00:00.000001Z" }), /align/);
});

test("CLI comparison accepts a confirmed empty prior window and never returns a partial report", () => {
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const args = ["--from", "2026-10-01T00:00:00Z", "--until", "2026-10-02T00:00:00Z",
    "--expected", "1", "--expected-previous", "0"];
  const run = (...more) => spawnSync(process.execPath, [script.pathname, ...args, ...more],
    { input: JSON.stringify(rows), encoding: "utf8" });
  const ok = run();
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout).receipts, { current: 1, previous: 0, change: 1 });
  assert.doesNotMatch(ok.stdout, /private fixture|f0f0f0f0/);
  const denied = run("--include-text");
  assert.equal(denied.status, 1);
  assert.equal(denied.stdout, "");
  assert.doesNotMatch(denied.stderr, /private fixture|f0f0f0f0/);
  assert.throws(() => parseReportFlags(["--expected-previous", "-1"]));
});

test("the readable brief has verified receipt counts, blocker-first groups and no raw wording", () => {
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const args = ["--from", "2026-10-02T00:00:00Z", "--until", "2026-10-03T00:00:00Z", "--format", "markdown"];
  const exportRows = rows.map((row) => ({ ...row, body: "private customer name and route: searching before saving" }));
  const run = (...options) => spawnSync(process.execPath, [script.pathname, ...args, ...options],
    { input: JSON.stringify(exportRows), encoding: "utf8" });
  const single = run("--expected", "2");
  assert.equal(single.status, 0);
  assert.match(single.stdout, /Verified feedback receipts: 2\./);
  assert.ok(single.stdout.indexOf("Blocker · Search: 1") < single.stdout.indexOf("Dislike · Photo: 1"));
  assert.match(single.stdout, /Saved photos: 2 mentions/);
  assert.doesNotMatch(single.stdout, /private customer name|f0f0f0f0|searching before saving/i);
  const comparison = run("--expected", "2", "--expected-previous", "1");
  assert.equal(comparison.status, 0);
  assert.match(comparison.stdout, /Verified feedback receipts: 2 now, 1 prior \(\+1\)/);
  assert.match(comparison.stdout, /not distinct people/);
  assert.doesNotMatch(comparison.stdout, /private customer name|f0f0f0f0/i);
  for (const result of [run(), run("--expected", "1"), run("--expected", "2", "--include-text")]) {
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private customer name|f0f0f0f0/i);
  }
});

test("ties recurring blockers and dislikes to sections without exposing raw feedback", () => {
  const fixtures = [
    { ...entry(11, "blocked", 1, "search"), body: "private bakery: saving and saving after I search" },
    { ...entry(12, "blocked", 2, "search"), body: "the camera and saving: private bakery" },
    { ...entry(13, "disliked", 2, "photo"), body: "layout on the photo: private bakery" },
    { ...entry(14, "suggestion", 2, "photo"), body: "beside the camera: private bakery" },
  ];
  const options = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 3, expectedPrevious: 1 };
  const compare = compareLedgerWindows(fixtures, options);
  assert.deepEqual(compare.currentSectionTopics.map((row) => [row.surface, row.topic, row.mentions.current]), [
    ["search", "post-and-edit", 1], ["search", "saved-posts", 1],
    ["photo", "accessibility-and-layout", 1], ["photo", "post-and-edit", 1],
  ]);
  const saved = compare.currentSectionTopics[1];
  assert.deepEqual(saved.blockers, { current: 1, previous: 1, change: 0 });
  assert.equal(compare.currentSectionTopics.find((row) => row.topic === "find-and-browse"), undefined);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const result = spawnSync(process.execPath, [script.pathname, "--format", "markdown",
    "--from", options.from, "--until", options.until, "--expected", "3", "--expected-previous", "1"],
    { input: JSON.stringify(fixtures), encoding: "utf8" });
  assert.equal(result.status, 0);
  const triage = result.stdout.split("## Where to investigate first")[1].split("## Blockers and dislikes to read privately")[0];
  assert.match(triage, /Search \/ Saved photos: blockers 1 now, 1 prior \(0\)/);
  assert.match(triage, /Photo \/ Accessibility and layout: blockers 0 now.*; dislikes 1 now/);
  assert.doesNotMatch(triage, /Photo \/ Posting and editing|Find and browse/);
  assert.doesNotMatch(result.stdout, /private bakery|f0f0f0f0/);
});

test("flags unmatched current blockers and dislikes for private review even when fixed topics get no hits", () => {
  const fixtures = [
    { ...entry(31, "blocked", 1, "feed"), body: "redacted prior note" },
    { ...entry(32, "blocked", 2, "photo"), body: "unique phrase xyz" },
    { ...entry(33, "disliked", 2, "search"), body: "unique phrase qrs" },
    { ...entry(34, "suggestion", 2, "post"), body: "unique phrase mno" },
    { ...entry(35, "blocked", 2, "photo"), body: "sign in and save" },
  ];
  const options = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 4 };
  const report = summarizeLedger(fixtures, options);
  assert.equal(report.unclassified, 3);
  assert.deepEqual(report.unclassifiedBySection, [
    { surface: "photo", kind: "blocked", count: 1 },
    { surface: "search", kind: "disliked", count: 1 },
    { surface: "post", kind: "suggestion", count: 1 },
  ]);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const cli = (...extra) => spawnSync(process.execPath, [script.pathname, "--format", "markdown",
    "--from", options.from, "--until", options.until, "--expected", "4", ...extra],
    { input: JSON.stringify(fixtures), encoding: "utf8" });
  for (const [result, formattedCount] of [[cli(), "1."], [cli("--expected-previous", "1"), "1 now, 0 prior (+1)."]]) {
    assert.equal(result.status, 0);
    const manual = result.stdout.split("## Blockers and dislikes to read privately")[1].split("## Topics to review")[0];
    assert.ok(manual.includes("Blocker · Photo: " + formattedCount));
    assert.ok(manual.includes("Dislike · Search: " + formattedCount));
    assert.doesNotMatch(manual, /Suggestion|Feed/);
    assert.doesNotMatch(result.stdout, /unique phrase|redacted prior note|f0f0f0f0/);
  }
});

test("single-window reports preserve timestamp precision at both cutoffs and in private review order", () => {
  const at = (n, when) => ({ ...entry(n, "blocked", 2, "photo"), created_at: when });
  const samples = [
    at(42, "2026-10-02T00:00:00.000002Z"),
    at(43, "2026-10-01T19:00:00.000003-05:00"),
    at(41, "2026-10-02T00:00:00.000001Z"),
    at(44, "2026-10-02T00:00:00.000004Z"),
  ];
  const options = { from: "2026-10-02T00:00:00.000002Z", until: "2026-10-02T00:00:00.000004Z", expected: 2 };
  const checked = summarizeLedger(samples, options);
  assert.equal(checked.total, 2);
  const review = summarizeLedger(samples, { ...options, includeText: true });
  assert.deepEqual(review.groups[0].entries.map((row) => row.text), ["private fixture 43", "private fixture 42"]);
  assert.throws(() => summarizeLedger(samples, { ...options, from: "2026-02-29T00:00:00Z" }), /real calendar date/);
  assert.throws(() => summarizeLedger(samples, { ...options, from: "2026-10-02T24:00:00Z" }), /ISO timestamp/);
  assert.throws(() => summarizeLedger(samples, { ...options, until: options.from }), /end must be after/);
});

test("equal-window comparison accepts padded exact milliseconds and rejects sub-millisecond boundaries", () => {
  const options = { from: "2026-10-02T00:00:00.000000Z", until: "2026-10-03T00:00:00.0000Z",
    expected: 2, expectedPrevious: 1 };
  assert.deepEqual(compareLedgerWindows(rows, options).receipts, { current: 2, previous: 1, change: 1 });
  for (const field of ["from", "until"]) {
    assert.throws(() => compareLedgerWindows(rows, { ...options, [field]: options[field].replace(/0Z$/, "1Z") }), /align/);
  }
});

test("the private brief suggests at most three distinct checks from current blockers and dislikes", () => {
  const fixtures = [
    { ...entry(51, "blocked", 1, "photo"), body: "the camera prior only qxy" },
    { ...entry(52, "blocked", 2, "search"), body: "saving is broken current qxy" },
    { ...entry(53, "blocked", 2, "photo"), body: "I cannot save current qxy" },
    { ...entry(54, "blocked", 2, "profile"), body: "sign in current qxy" },
    { ...entry(55, "disliked", 2, "search"), body: "layout with keyboard current qxy" },
    { ...entry(56, "suggestion", 2, "photo"), body: "following idea qxy" },
  ];
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const args = [script.pathname, "--format", "markdown", "--from", "2026-10-02T00:00:00Z",
    "--until", "2026-10-03T00:00:00Z", "--expected", "5"];
  for (const extra of [[], ["--expected-previous", "1"]]) {
    const result = spawnSync(process.execPath, [...args, ...extra],
      { input: JSON.stringify(fixtures), encoding: "utf8" });
    assert.equal(result.status, 0);
    const checks = result.stdout.split("## Suggested first checks")[1].split("Counts are feedback receipts")[0];
    assert.equal(checks.match(/^-/gm)?.length, 3);
    assert.equal(checks.match(/Save one photo/g)?.length, 1);
    assert.match(checks, /disposable account/);
    assert.match(checks, /keyboard and screen-reader navigation/);
    assert.doesNotMatch(checks, /Posting and editing|Following/);
    assert.doesNotMatch(result.stdout, /qxy|f0f0f0f0/);
  }
});

test("private brief distinguishes locating the same caption in Saved versus device history", () => {
  const fixtures = [
    { ...entry(71, "blocked", 2, "profile"), body: "I can't search for a caption in Saved, marker xyzprivate" },
    { ...entry(72, "blocked", 2, "saved_history"), body: "Recently viewed search by caption stopped working, marker xyzprivate" },
    { ...entry(73, "disliked", 2, "saved_history"), body: "Clear history confused me, marker xyzprivate" },
    { ...entry(74, "suggestion", 2, "post"), body: "I want to edit a caption, marker xyzprivate" },
  ];
  assert.ok(ledgerTopicMentions("I can't find a photo story").includes("caption-find"));
  assert.ok(!ledgerTopicMentions("I edit the title and caption").includes("caption-find"));
  assert.ok(!ledgerTopicMentions("Review my purchase history on the retailer site").includes("device-history"));
  const report = summarizeLedger(fixtures, { expected: 4 });
  assert.equal(report.topicMentions.find(({ topic }) => topic === "caption-find")?.count, 2);
  assert.equal(report.topicMentions.find(({ topic }) => topic === "device-history")?.count, 2);
  const result = spawnSync(process.execPath, [new URL("./summarize-feedback-ledger.mjs", import.meta.url).pathname,
    "--format", "markdown", "--expected", "4"], { input: JSON.stringify(fixtures), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const checks = result.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Profile \/ Finding photos by caption: In Profile → Saved/);
  assert.match(checks, /Recently viewed \/ Finding photos by caption: In Recently Viewed on the same device/);
  assert.doesNotMatch(checks, /\/ Find and browse|\/ Posting and editing/);
  assert.doesNotMatch(result.stdout, /xyzprivate|f0f0f0f0/);
});

test("a private Creator brief separates caption, poster identity, and deliberate follows", () => {
  const rows = [
    { ...entry(95, "blocked", 2, "creator"), body: "I can't search a caption on the creator profile REDACTED-FIXTURE" },
    { ...entry(96, "disliked", 2, "creator"), body: "The brand shown as creator hid who posted REDACTED-FIXTURE" },
    { ...entry(97, "suggestion", 2, "creator"), body: "I want to follow the same creator REDACTED-FIXTURE" },
  ];
  assert.ok(!ledgerTopicMentions(rows[0].body).includes("following"));
  const report = summarizeLedger(rows, { expected: 3 });
  assert.equal(report.topicMentions.find(({ topic }) => topic === "following")?.count, 1);
  assert.equal(report.topicMentions.find(({ topic }) => topic === "creator-credit")?.count, 1);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url).pathname;
  const run = spawnSync(process.execPath, [script, "--format", "markdown", "--expected", "3"],
    { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const checks = run.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Creator \/ Finding photos by caption: In the same creator profile/);
  assert.match(checks, /Creator \/ Identifying the poster: Compare the creator profile name/);
  assert.doesNotMatch(checks, /\/ Following:|\/ Find and browse:|\/ Finding a creator:/);
  assert.doesNotMatch(run.stdout, /REDACTED-FIXTURE|f0f0f0f0/);
});

test("account setup photo shortages and sign-in friction lead to different private checks", () => {
  const rows = [
    { ...entry(131, "blocked", 2, "account_setup"), body: "Setup had only four selectable photos TRIAGE-FIXTURE" },
    { ...entry(132, "blocked", 2, "account_setup"), body: "Could not sign in when trying account setup TRIAGE-FIXTURE" },
    { ...entry(133, "disliked", 2, "category"), body: "Only four selectable photos on this category TRIAGE-FIXTURE" },
    { ...entry(134, "suggestion", 2, "account_setup"), body: "Show photo picks before setup TRIAGE-FIXTURE" },
  ];
  assert.ok(ledgerTopicMentions(rows[0].body).includes("setup-photos"));
  assert.ok(!ledgerTopicMentions(rows[1].body).includes("setup-photos"));
  assert.ok(!ledgerTopicMentions(rows[2].body).includes("setup-photos"));
  const data = summarizeLedger(rows, { expected: 4 });
  const setup = data.sectionTopicMentions.find(row => row.surface === "account_setup" && row.topic === "setup-photos");
  assert.deepEqual(setup, { surface: "account_setup", topic: "setup-photos", count: 2, blocked: 1, disliked: 0, suggestion: 1 });
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url).pathname;
  const run = spawnSync(process.execPath, [script, "--format", "markdown", "--expected", "4"],
    { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const checks = run.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Account setup \/ Setup photo choices: Count distinct approved public photos/);
  assert.match(checks, /Account setup \/ Sign-in: Try signing in with a disposable account/);
  assert.doesNotMatch(run.stdout, /TRIAGE-FIXTURE|131|four selectable/);
});

test("earlier blocker and dislike types remain visible without claiming that the underlying problems are fixed", () => {
  const fixture = (id, day, surface, kind, body) => ({ ...entry(id, kind, day, surface), body: body + " private example name" });
  const rows = [
    fixture(40, 1, "search", "blocked", "can’t sign in"),
    fixture(41, 1, "post", "disliked", "layout"),
    fixture(42, 1, "photo", "blocked", "saving"),
    fixture(43, 1, "post", "suggestion", "camera"),
    fixture(44, 2, "search", "suggestion", "sign in"),
    fixture(45, 2, "post", "blocked", "layout"),
    fixture(46, 2, "photo", "blocked", "saving"),
    fixture(47, 2, "photo", "blocked", "sign in"),
  ];
  const options = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 4, expectedPrevious: 4 };
  const report = compareLedgerWindows(rows, options);
  assert.deepEqual(report.priorIssueTypesNotRepeated, [
    { surface: "search", topic: "sign-in", kind: "blocked", previous: 1, current: 0 },
    { surface: "post", topic: "accessibility-and-layout", kind: "disliked", previous: 1, current: 0 },
  ]);
  assert.doesNotMatch(JSON.stringify(report), /private example name|f0f0f0f0/);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const output = (n, values) => spawnSync(process.execPath,
    [cli.pathname, "--format", "markdown", "--from", options.from, "--until", options.until,
      "--expected", String(n), "--expected-previous", "4"], { input: JSON.stringify(values), encoding: "utf8" });
  const regular = output(4, rows);
  assert.equal(regular.status, 0);
  assert.match(regular.stdout, /Earlier feedback not repeated in this window/);
  assert.match(regular.stdout, /Search \/ Sign-in: 0 current receipts; 1 prior/);
  assert.match(regular.stdout, /Other feedback about the same screen can still be present/);
  assert.match(regular.stdout, /changes do not establish that a problem was fixed/);
  assert.doesNotMatch(regular.stdout, /private example name|f0f0f0f0/);
  const empty = output(0, rows.slice(0, 4));
  assert.equal(empty.status, 0);
  assert.match(empty.stdout, /No feedback was submitted in the current window. Check the earlier items/);
  const mismatch = output(3, rows);
  assert.equal(mismatch.status, 1);
  assert.equal(mismatch.stdout, "");
  assert.doesNotMatch(mismatch.stderr, /private example name|f0f0f0f0/);
});

test("Search stalled reads and explicit no-match feedback have different private next checks", () => {
  const bodies = [
    "The Search screen stopped loading photos after I signed in.",
    "Search said no results for my synthetic workbench term.",
    "Search results loaded but the image thumbnail was blank.",
    "The setup page stopped loading photos.",
    "No results loaded yet; the Search spinner kept spinning.",
  ];
  const rows = bodies.map((body, index) => ({
    id: "73737373-0000-4000-8000-" + String(index + 1).padStart(12, "0"),
    surface: index === 3 ? "account_setup" : "search",
    kind: index < 2 ? "blocked" : "disliked", body, created_at: "2026-10-02T12:00:00Z",
  }));
  const report = summarizeLedger(rows, { expected: 5 });
  assert.deepEqual(report.sectionTopicMentions.filter((row) => row.topic.startsWith("search-")).map(
    ({ surface, topic, blocked, disliked }) => [surface, topic, blocked, disliked]), [
    ["search", "search-read-stalled", 1, 1],
    ["search", "search-no-matches", 1, 0],
  ]);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const brief = spawnSync(process.execPath, [cli.pathname, "--expected", "5", "--format", "markdown"],
    { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(brief.status, 0, brief.stderr);
  const checks = brief.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Search \/ Search reports no matches: Try the query against a known eligible photo/);
  assert.match(checks, /Search \/ Search results not loading: With a disposable viewer, retry the Search read/);
  assert.doesNotMatch(checks, /Search \/ (?:Availability and speed|Find and browse):/);
  for (const body of bodies) assert.ok(!brief.stdout.includes(body));
  assert.ok(!brief.stdout.includes(rows[0].id));
});

test("private Feed triage distinguishes a stalled Following read from a Follow button issue", () => {
  const messages = ["The Following feed kept loading after I opened it.", "The Follow button did not work for this creator."];
  const receipts = messages.map((body, n) => ({
    id: "74747474-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
    surface: "feed", kind: n ? "disliked" : "blocked", body,
    created_at: "2026-10-02T12:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: 2 });
  const readIssue = report.sectionTopicMentions.filter((entry) => entry.topic === "following-feed-stalled");
  assert.deepEqual(readIssue, [{ surface: "feed", topic: "following-feed-stalled", count: 1, blocked: 1, disliked: 0, suggestion: 0 }]);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const brief = spawnSync(process.execPath, [cli.pathname, "--expected", "2", "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout.split("## Suggested first checks")[1],
    /Feed \/ Following feed not loading: With a disposable viewer, retry Following only/);
  for (const row of receipts) {
    assert.ok(!brief.stdout.includes(row.body));
    assert.ok(!brief.stdout.includes(row.id));
  }
});

test("private Account triage distinguishes an unresponsive editor read from a later save concern", () => {
  const messages = ["Edit Profile kept loading before I could change anything.", "My edit profile changes were not saved."];
  const receipts = messages.map((body, n) => ({
    id: "75757575-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
    surface: "account", kind: n ? "disliked" : "blocked", body,
    created_at: "2026-10-02T12:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: 2 });
  const editor = report.sectionTopicMentions.filter((entry) => entry.topic === "account-profile-editor-stalled");
  assert.deepEqual(editor, [{ surface: "account", topic: "account-profile-editor-stalled", count: 1, blocked: 1, disliked: 0, suggestion: 0 }]);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const brief = spawnSync(process.execPath, [cli.pathname, "--expected", "2", "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout.split("## Suggested first checks")[1],
    /Account \/ Edit Profile not loading: With a disposable viewer, use Back or retry the profile read/);
  for (const row of receipts) {
    assert.ok(!brief.stdout.includes(row.body));
    assert.ok(!brief.stdout.includes(row.id));
  }
});

test("private Account triage separates an unconfirmed write from an unreadable editor", () => {
  const samples = [
    ["account", "Saving my profile is still waiting for confirmation."],
    ["account", "Edit Profile kept loading before I could change anything."],
    ["account", "I wish the profile editor had better colors."],
    ["profile", "The profile save never confirmed."],
    ["account", "The profile save did not get stuck; the feed never confirmed."],
  ];
  const receipts = samples.map(([surface, body], n) => ({
    id: "76767676-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
    surface, kind: n === 2 ? "suggestion" : "blocked", body,
    created_at: "2026-10-02T12:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: receipts.length });
  assert.deepEqual(report.sectionTopicMentions.filter(({ topic }) => topic.startsWith("account-profile-"))
    .map(({ surface, topic, count }) => ({ surface, topic, count })).sort((a, b) => a.topic.localeCompare(b.topic)),
  [
    { surface: "account", topic: "account-profile-editor-stalled", count: 1 },
    { surface: "account", topic: "account-profile-save-unconfirmed", count: 1 },
  ]);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const brief = spawnSync(process.execPath, [cli.pathname, "--expected", String(receipts.length), "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(brief.status, 0, brief.stderr);
  const checks = brief.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Profile save awaiting confirmation: With a disposable viewer, check whether the original profile save completed/);
  assert.match(checks, /Edit Profile not loading: With a disposable viewer, use Back or retry the profile read/);
  for (const row of receipts) {
    assert.ok(!brief.stdout.includes(row.body));
    assert.ok(!brief.stdout.includes(row.id));
  }
});

test("operator triage distinguishes confirmation of a post edit from publishing, profile or an unrelated read", () => {
  const receipts = [
    ["post", "Saving my post changes is still waiting for confirmation."],
    ["post", "The posting screen shows my image is pending review."],
    ["post", "My post edit save did not get stuck; the feed did."],
    ["account", "The post edit save never confirmed."],
  ].map(([surface, body], i) => ({
    id: "77777777-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
    surface, body, kind: "blocked", created_at: "2026-10-04T12:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: receipts.length });
  assert.deepEqual(report.sectionTopicMentions.filter(({ topic }) => topic === "post-edit-save-unconfirmed"),
    [{ topic: "post-edit-save-unconfirmed", surface: "post", count: 1, blocked: 1, disliked: 0, suggestion: 0 }]);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const out = spawnSync(process.execPath, [cli.pathname, "--expected", String(receipts.length), "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Posting and editing \/ Post edit awaiting confirmation: With a disposable creator, check whether the original post edit completed/);
  for (const row of receipts) {
    assert.ok(!out.stdout.includes(row.body));
    assert.ok(!out.stdout.includes(row.id));
  }
});

test("operator triage distinguishes an uncertain viewer bookmark from a post edit or a missing photo", () => {
  const samples = [
    ["photo", "My bookmark change is still waiting for confirmation."],
    ["photo", "I can’t see that original photo any more."],
    ["post", "My bookmark change is waiting for confirmation."],
    ["post", "Saving my post changes is still waiting for confirmation."],
    ["feed", "My bookmark change is not confirmed."],
  ];
  const receipts = samples.map(([surface, body], n) => ({
    id: "78787878-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
    surface, kind: "blocked", body, created_at: "2026-10-02T12:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: receipts.length });
  const uncertain = report.sectionTopicMentions.filter(({ topic }) => topic === "bookmark-confirmation-unavailable");
  assert.deepEqual(uncertain.map(({ surface, count }) => [surface, count]).sort(), [["feed", 1], ["photo", 1]]);
  assert.equal(report.sectionTopicMentions.some(({ topic, surface }) => topic === "post-edit-save-unconfirmed" && surface === "post"), true);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const brief = spawnSync(process.execPath, [cli.pathname, "--expected", String(receipts.length), "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout, /Saved change awaiting confirmation: With a disposable viewer, recheck the confirmed Saved state/);
  for (const row of receipts) {
    assert.ok(!brief.stdout.includes(row.body));
    assert.ok(!brief.stdout.includes(row.id));
  }
});

test("Studio brief prioritizes the relevant investigation without showing raw receipts", () => {
  const receipts = [
    ["blocked", "Photo storage rejected the upload: https://private.example.invalid/example."],
    ["blocked", "Couldn’t confirm whether your post was published. Only I should see this."],
    ["disliked", "Barcode read, but no match came back for my bike."],
    ["suggestion", "No readable product barcode found. Improve lighting."],
  ].map(([kind, body], n) => ({
    id: "79797979-0000-4000-8000-" + String(n + 1).padStart(12, "0"),
    surface: "post", kind, body, created_at: "2026-12-20T20:00:00Z",
  }));
  const report = summarizeLedger(receipts, { expected: receipts.length });
  for (const topic of ["post-photo-transfer-rejected", "post-publish-unconfirmed", "post-barcode-no-match", "post-barcode-unreadable"]) {
    assert.equal(report.sectionTopicMentions.find((row) => row.topic === topic)?.count, 1);
  }
  assert.ok(report.topicMentions.some((row) => row.topic === "post-and-edit"), "broad totals are still reported");
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const out = spawnSync(process.execPath, [cli.pathname, "--expected", String(receipts.length), "--format", "markdown"],
    { input: JSON.stringify(receipts), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const checks = out.stdout.split("## Suggested first checks")[1].split("\n## ")[0];
  assert.match(checks, /Photo upload rejected: .*no post was saved/i);
  assert.match(checks, /Publication awaiting confirmation: .*before retrying/i);
  assert.match(checks, /Barcode read but no catalog match:/i);
  assert.doesNotMatch(checks, /No readable barcode|Posting and editing: Post a photo/);
  assert.doesNotMatch(out.stdout, /private\.example|Only I should see|my bike|Improve lighting|79797979/);
});

test("the private brief separates a local reminder fault from a refused product tag or an unclear publication", () => {
  const rows = [
    { ...entry(51, "blocked", 2, "post"), body: "Couldn’t check or save the publish reminder. synthetic-reminder-contact@example.invalid" },
    { ...entry(52, "blocked", 2, "post"), body: "The selected product tag is no longer available. synthetic-tag-contact@example.invalid" },
    { ...entry(53, "blocked", 2, "post"), body: "Couldn’t confirm whether my post was published. synthetic-receipt-contact@example.invalid" },
    { ...entry(54, "suggestion", 2, "post"), body: "The publish reminder loaded and I dismissed it." },
    { ...entry(55, "disliked", 2, "photo"), body: "The selected product tag is no longer available. synthetic-other-surface@example.invalid" },
  ];
  const report = summarizeLedger(rows, { expected: rows.length });
  const symptoms = report.sectionTopicMentions.filter(({ topic }) =>
    ["post-publish-reminder-unavailable", "post-product-tag-unavailable", "post-publish-unconfirmed"].includes(topic));
  assert.equal(symptoms.length, 3);
  assert.ok(symptoms.every(({ count, blocked, surface }) => count === 1 && blocked === 1 && surface === "post"));
  assert.equal(report.total, rows.length);
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const result = spawnSync(process.execPath, [cli.pathname, "--expected", String(rows.length), "--format", "markdown"], {
    input: JSON.stringify(rows), encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const actions = result.stdout.split("## Suggested first checks")[1].split("\n## ")[0];
  assert.match(actions, /Publish reminder unavailable: .*does not say what the server saved/);
  assert.match(actions, /Selected product tag unavailable: .*photo, caption, and source link stay/);
  assert.match(actions, /Publication awaiting confirmation: .*before retrying/);
  assert.doesNotMatch(result.stdout, /example\.invalid|synthetic-[a-z]+-contact|f0f0f0f0/);
});

test("creator stalls are counted without excluding real empty profiles or leaking private detail", () => {
  const held = { ...entry(17, "blocked", 2, "creator"), body: "The creator profile timed out when I opened it. Private fixture." };
  const empty = { ...entry(18, "disliked", 2, "creator"), body: "The creator page loaded and said no posts yet." };
  const differentSection = { ...entry(19, "blocked", 2, "account"), body: "The creator profile timed out, but I can edit my profile." };
  const counts = { from: "2026-10-02T00:00:00Z", until: "2026-10-03T00:00:00Z", expected: 3 };
  const report = summarizeLedger([held, empty, differentSection], counts);
  assert.deepEqual(report.sectionTopicMentions.filter(({ topic }) => topic === "creator-page-stalled"),
    [{ surface: "creator", topic: "creator-page-stalled", count: 1, blocked: 1, disliked: 0, suggestion: 0 }]);
  assert.equal(report.total, 3);
  assert.doesNotMatch(JSON.stringify(report), /Private fixture|f0f0f0f0/);
  assert.ok(!ledgerTopicMentions("I couldn’t load this creator’s follower count.", { surface: "creator" }).includes("creator-page-stalled"));
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const result = spawnSync(process.execPath, [cli.pathname, "--expected", "3", "--format", "markdown"], {
    input: JSON.stringify([held, empty, differentSection]), encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const checks = result.stdout.split("## Suggested first checks")[1];
  assert.match(checks, /Creator \/ Creator page not loading: With a disposable viewer, retry the creator profile/);
  assert.doesNotMatch(checks, /Creator \/ Finding a creator/);
  assert.doesNotMatch(result.stdout, /Private fixture|f0f0f0f0/);
});

test("a Photo page read is a distinct symptom, not a missing photo or a Saved change", () => {
  const held = { ...entry(41, "blocked", 2, "photo"), body: "The photo page timed out when I opened it. Private test words." };
  const missing = { ...entry(42, "disliked", 2, "photo"), body: "This photo was unavailable; I found another." };
  const other = { ...entry(43, "blocked", 2, "creator"), body: "The photo page timed out." };
  const rows = [held, missing, other];
  const report = summarizeLedger(rows, { expected: rows.length });
  assert.deepEqual(report.sectionTopicMentions.filter(({ topic }) => topic === "photo-page-read-stalled"),
    [{ surface: "photo", topic: "photo-page-read-stalled", count: 1, blocked: 1, disliked: 0, suggestion: 0 }]);
  assert.equal(report.total, rows.length);
  assert.doesNotMatch(JSON.stringify(report), /Private test words/);
  assert.ok(!ledgerTopicMentions("The thumbnail never loaded.", { surface: "photo" }).includes("photo-page-read-stalled"));
  assert.ok(ledgerTopicMentions("The thumbnail never loaded.", { surface: "photo" }).includes("photo-image-load-failed"));
  assert.ok(!ledgerTopicMentions("The photo page never loaded.", { surface: "photo" }).includes("photo-image-load-failed"));
  assert.ok(ledgerTopicMentions("The bookmark change is still waiting for confirmation.", { surface: "photo" })
    .includes("bookmark-confirmation-unavailable"));
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const out = spawnSync(process.execPath, [cli.pathname, "--expected", "3", "--format", "markdown"],
    { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Photo page not loading: .*retry the photo page before treating it as unavailable/);
  assert.doesNotMatch(out.stdout, /Private test words/);
});

test("a wider JSON projection fails before printing even an otherwise valid count", () => {
  const start = "2026-10-02T00:00:00Z";
  const until = "2026-10-03T00:00:00Z";
  const current = { ...entry(81, "blocked", 2, "photo"), body: "Synthetic protected body marker." };
  const earlier = { ...entry(82, "blocked", 1, "feed"), body: "Another protected body marker." };
  const wrong = [
    [current, { ...earlier, account_id: "Protected extra account marker" }],
    [{ ...current, raw_url: "Protected extra URL marker" }],
    [{ ...current, creator_id: null }],
  ];
  const cli = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  for (const rows of wrong) {
    const opts = ["--from", start, "--until", until, "--expected", "1"];
    for (const mode of [["--format", "markdown"], ["--include-text"], ["--expected-previous", "1"]]) {
      const result = spawnSync(process.execPath, [cli.pathname, ...opts, ...mode], {
        input: JSON.stringify(rows), encoding: "utf8",
      });
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /No entries were printed/);
      assert.doesNotMatch(result.stderr, /protected|raw_url|account_id|creator_id/i);
    }
  }
  assert.equal(summarizeLedger([current, earlier], { from: start, until, expected: 1 }).total, 1);
});

test("operator brief reports a missing photographed barcode without copying the message", () => {
  const note = "The front label did not have a barcode. synthetic-contact@example.invalid";
  const data = [{ ...entry(971, "blocked", 2, "post"), body: note }];
  const report = summarizeLedger(data, {expected:1});
  assert.deepEqual(report.sectionTopicMentions.map(({surface,topic,count}) => [surface,topic,count]),
    [["post","post-barcode-not-visible",1]]);
  const cli = new URL("./summarize-feedback-ledger.mjs",import.meta.url);
  const out = spawnSync(process.execPath,[cli.pathname,"--expected","1","--format","markdown"],
    {input:JSON.stringify(data),encoding:"utf8"});
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/No visible barcode in the photo: .*optional product details/i);
  assert.ok(!out.stdout.includes(note));
  assert.ok(!out.stdout.includes(data[0].id));
  assert.doesNotMatch(out.stdout,/synthetic-contact|Barcode catalog check unavailable|No readable barcode/);
});

test("operator brief distinguishes a photo label miss from a rejected upload without quoting either note", () => {
  const data = [
    { ...entry(972,"blocked",2,"post"),body:"No supported brand label was recognized. fixture-tag-contact@example.invalid" },
    { ...entry(973,"blocked",2,"post"),body:"Photo storage rejected my upload. fixture-transfer-contact@example.invalid" },
  ];
  const report = summarizeLedger(data,{expected:2});
  assert.deepEqual(report.sectionTopicMentions.filter(({topic}) => [
    "post-photo-label-unrecognized","post-photo-transfer-rejected",
  ].includes(topic)).map(({topic,count}) => [topic,count]).sort(),
  [["post-photo-label-unrecognized",1],["post-photo-transfer-rejected",1]]);
  const cli = new URL("./summarize-feedback-ledger.mjs",import.meta.url);
  const out = spawnSync(process.execPath,[cli.pathname,"--expected","2","--format","markdown"],
    {input:JSON.stringify(data),encoding:"utf8"});
  assert.equal(out.status,0,out.stderr);
  assert.match(out.stdout,/Brand label not recognized in the photo: .*Manual brand entry/i);
  assert.match(out.stdout,/Photo upload rejected:/i);
  assert.doesNotMatch(out.stdout,/fixture-tag-contact|fixture-transfer-contact|f0f0f0f0/);
});
