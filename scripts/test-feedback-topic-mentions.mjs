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

test("distinguishes explicit purchase pressure from ordinary optional retailer links", () => {
  assert.deepEqual(ledgerTopicMentions("It felt like a shopping app.", { surface: "feed" }), ["purchase-pressure"]);
  const pressure = ledgerTopicMentions("There were too many checkout buttons.", { surface: "photo" });
  assert.ok(pressure.includes("purchase-pressure"));
  assert.ok(!pressure.includes("external-source"));
  const link = ledgerTopicMentions("The retailer link worked. I saved the photo to look later.", { surface: "photo" });
  assert.ok(link.includes("external-source"));
  assert.ok(!link.includes("purchase-pressure"));
  const both = ledgerTopicMentions("The retailer link worked, but it felt like a shopping app.", { surface: "photo" });
  assert.ok(both.includes("external-source"));
  assert.ok(both.includes("purchase-pressure"));
  assert.ok(!ledgerTopicMentions("I bought a lamp and posted a photo.").includes("purchase-pressure"));
});

test("only an explicit missing replacement confirmation gets the readback topic", () => {
  assert.ok(ledgerTopicMentions("I couldn't confirm the replacement photo.", { surface: "post" })
    .includes("replacement-confirmation-unavailable"));
  assert.ok(ledgerTopicMentions("Not sure whether my photo replacement saved.", { surface: "photo" })
    .includes("replacement-confirmation-unavailable"));
  for (const [text, surface] of [["Replacement photo saved.", "post"], ["Replacement photo looks wrong.", "photo"],
    ["Couldn't confirm the replacement photo.", "account"], ["Photo is blurry. It never showed.", "post"]]) {
    assert.ok(!ledgerTopicMentions(text, { surface }).includes("replacement-confirmation-unavailable"));
  }
});
