import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { ledgerTopicMentions } from "../lib/feedbackTopics.mjs";
import { summarizeLedger } from "./summarize-feedback-ledger.mjs";

test("topic matching remains one mention per entry and excludes no-match feedback from automation only", () => {
  assert.deepEqual(ledgerTopicMentions("Couldn’t save, tried saving twice, then the keyboard covered the input."),
    ["saved-posts", "accessibility-and-layout"]);
  assert.deepEqual(ledgerTopicMentions("This feels odd to me."), []);
  assert.deepEqual(ledgerTopicMentions("unfollowing is straightforward"), ["following"]);
  assert.deepEqual(ledgerTopicMentions("Toggling the recorder in my workshop."), []);
});

test("fixed aggregate topics never emit untrusted user text or equate overlapping mentions with total feedback", () => {
  const date = "2026-12-19T22:41:00Z";
  const entries = [
    { surface: "photo", kind: "blocked", created_at: date,
      body: "Save didn't work and the screen was blank. DO NOT ECHO my private contact." },
    { surface: "search", kind: "disliked", created_at: date, body: "The filters felt strange." },
    { surface: "other", kind: "suggestion", created_at: date, body: "A little more room here." },
  ];
  const result = summarizeLedger(entries);
  assert.equal(result.total, 3);
  assert.equal(result.unclassified, 1);
  assert.deepEqual(result.topicMentions, [
    { topic: "availability-and-speed", count: 1, blocked: 1, disliked: 0, suggestion: 0 },
    { topic: "saved-posts", count: 1, blocked: 1, disliked: 0, suggestion: 0 },
    { topic: "find-and-browse", count: 1, blocked: 0, disliked: 1, suggestion: 0 },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /DO NOT ECHO|private contact|filters felt strange/);
  assert.equal(summarizeLedger(entries, { from: "2026-12-20T00:00:00Z" }).topicMentions.length, 0);
});

test("optional source failures and PENCHANT photo sharing produce different private next checks", () => {
  assert.deepEqual(ledgerTopicMentions("Check link didn’t show the changed retailer page."), ["external-source"]);
  assert.deepEqual(ledgerTopicMentions("I cannot share this photo to my friend."), ["photo-sharing"]);
  assert.deepEqual(ledgerTopicMentions("The link is strange."), ["links-and-sharing"]);
  assert.deepEqual(ledgerTopicMentions("I shared feedback with the operator."), ["feedback-and-safety"]);
  assert.deepEqual(ledgerTopicMentions("I shared the photo, but its store link pointed to the wrong page."),
    ["external-source", "photo-sharing"]);
  const rows = [{
    surface: "photo", kind: "blocked", created_at: "2026-12-20T00:00:00Z",
    body: "The retailer page was wrong. PRIVATE-COMMENT-NOT-FOR-REPORT",
  }, {
    surface: "creator", kind: "disliked", created_at: "2026-12-20T00:00:00Z",
    body: "I could not share this photo. ANOTHER-PRIVATE-COMMENT",
  }];
  const report = summarizeLedger(rows);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const share = spawnSync(process.execPath, [script.pathname, "--format", "markdown", "--expected", "2",
    "--from", "2026-12-20T00:00:00Z", "--until", "2026-12-21T00:00:00Z"], {
    input: JSON.stringify(rows.map((entry, n) => ({ ...entry, id: `00000000-0000-4000-8000-00000000000${n + 1}` }))),
    encoding: "utf8",
  });
  assert.equal(share.status, 0, share.stderr);
  const markdown = share.stdout;
  assert.equal(report.total, 2);
  assert.match(markdown, /Optional external sources/);
  assert.match(markdown, /Sharing a PENCHANT photo/);
  assert.match(markdown, /Check the optional source without opening it/);
  assert.match(markdown, /Open the shared PENCHANT photo as a permitted viewer/);
  assert.doesNotMatch(markdown + JSON.stringify(report), /PRIVATE-COMMENT/);
});

test("a setup thumbnail failure is different from missing choices, without guessing from a general loading complaint", () => {
  assert.deepEqual(ledgerTopicMentions("The thumbnail wouldn’t load.", { surface: "account_setup" }), ["availability-and-speed", "setup-photo-load"]);
  assert.deepEqual(ledgerTopicMentions("Only four approved photos during onboarding"), ["setup-photos"]);
  assert.deepEqual(ledgerTopicMentions("During setup four photos loaded but another photo stayed blank"),
    ["availability-and-speed", "setup-photos", "setup-photo-load"]);
  assert.deepEqual(ledgerTopicMentions("The thumbnail wouldn’t load.", { surface: "creator" }), ["availability-and-speed"]);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const rows = [
    { id: "00000000-0000-4000-8000-000000000080", surface: "account_setup", kind: "blocked",
      created_at: "2026-12-20T00:01:00Z", body: "The fifth thumbnail failed to load. PRIVATE-THUMBNAIL-COMMENT" },
    { id: "00000000-0000-4000-8000-000000000081", surface: "account_setup", kind: "blocked",
      created_at: "2026-12-20T00:03:00Z", body: "There weren't enough photos. PRIVATE-SUPPLY-COMMENT" },
  ];
  const r = spawnSync(process.execPath, [script.pathname, "--format", "markdown", "--expected", "2",
    "--from", "2026-12-20T00:00:00Z", "--until", "2026-12-21T00:00:00Z"],
  { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Setup photos not loading/);
  assert.match(r.stdout, /Setup photo choices/);
  assert.match(r.stdout, /retry only the unavailable images/);
  assert.match(r.stdout, /Count distinct approved public photos/);
  assert.doesNotMatch(r.stdout, /PRIVATE-/);
});

test("a concrete unavailable photo is not automatically a lost bookmark or a cleared history", () => {
  assert.deepEqual(ledgerTopicMentions("My saved photos aren’t available"), ["saved-posts", "saved-availability"]);
  assert.deepEqual(ledgerTopicMentions("Save didn’t work"), ["saved-posts"]);
  assert.deepEqual(ledgerTopicMentions("A photo is unavailable.", { surface: "saved_history" }), ["history-availability"]);
  assert.deepEqual(ledgerTopicMentions("A photo is unavailable.", { surface: "search" }), []);
  const script = new URL("./summarize-feedback-ledger.mjs", import.meta.url);
  const rows = [
    { id: "00000000-0000-4000-8000-000000000090", surface: "profile", kind: "blocked",
      created_at: "2026-12-20T00:01:00Z", body: "My saved photos aren’t available. PRIVATE-SAVED-NOTE" },
    { id: "00000000-0000-4000-8000-000000000091", surface: "saved_history", kind: "disliked",
      created_at: "2026-12-20T00:03:00Z", body: "This photo is unavailable. PRIVATE-HISTORY-NOTE" },
  ];
  const r = spawnSync(process.execPath, [script.pathname, "--format", "markdown", "--expected", "2",
    "--from", "2026-12-20T00:00:00Z", "--until", "2026-12-21T00:00:00Z"],
  { input: JSON.stringify(rows), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Availability of saved photos/);
  assert.match(r.stdout, /Availability of recently viewed photos/);
  assert.match(r.stdout, /before asking the viewer to save again/);
  assert.match(r.stdout, /without clearing local history or modifying Saved/);
  assert.doesNotMatch(r.stdout, /PRIVATE-/);
});
