import assert from "node:assert/strict";
import { test } from "node:test";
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
