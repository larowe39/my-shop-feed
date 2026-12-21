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

test("Studio feedback distinguishes transfer, receipt, and product identification failures", () => {
  const cases = [
    ["post", "Some brand results couldn’t be checked. I kept the typed brand.", ["post-brand-results-partial"]],
    ["post", "Some product results couldn’t be checked. I still saw one match.", ["post-product-results-partial"]],
    ["post", "Barcode read. Some catalog matches couldn’t be checked. Review a match or retry.", ["post-product-results-partial"]],
    ["post", "The product check finished and I found no matching products.", []],
    ["search", "Some brand results couldn’t be checked.", []],
    ["post", "The brand was missing from catalog suggestions.", ["post-missing-brand-suggestion"]],
    ["post", "No matching products appeared when I typed the model.", ["post-missing-product-suggestion"]],
    ["post", "The brand and product search wouldn’t load.", []],
    ["search", "Missing brand suggestion in the studio.", []],
    ["post", "Photo storage rejected the upload (400). But the caption is still there.", ["post-photo-transfer-rejected"]],
    ["post", "I got stuck after the photo was rejected.", ["post-photo-transfer-rejected"]],
    ["post", "Couldn’t upload the photo. Separately, no readable product barcode found.", ["post-photo-transfer-rejected", "post-barcode-unreadable"]],
    ["post", "Couldn’t confirm whether your post was published. Check your profile first.", ["post-publish-unconfirmed"]],
    ["post", "Couldn’t check or save the publish reminder on this device. Check earlier posts.", ["post-publish-reminder-unavailable"]],
    ["post", "The publish reminder is unavailable; my photo still loaded.", ["post-publish-reminder-unavailable"]],
    ["post", "The selected product tag is no longer available. My caption is intact.", ["post-product-tag-unavailable"]],
    ["post", "This product tag is no longer available. Discarded only the proposed tag.", ["post-product-tag-unavailable"]],
    ["post", "The publish reminder loaded and I dismissed it.", []],
    ["post", "I did not get a reminder to post; the brand tag worked.", []],
    ["account", "Couldn’t check or save the publish reminder on this device.", []],
    ["search", "The selected product tag is no longer available.", []],
    ["post", "Barcode read, but no match came back for the selected brand.", ["post-barcode-no-match"]],
    ["post", "No exact product match came back.", ["post-barcode-no-match"]],
    ["post", "Barcode read, but the catalog couldn’t be checked.", ["post-barcode-catalog-unavailable"]],
    ["post", "More than one product barcode was found.", ["post-barcode-ambiguous"]],
    ["post", "The photo uploaded fine. I can't find my preferred color.", []],
    ["post", "I could scan the barcode. There were no search results for my caption.", []],
    ["post", "The publish receipt was confirmed; review hasn’t finished.", []],
    ["post", "Photo storage did not reject the upload.", []],
    ["post", "The post edit save never confirmed.", ["post-edit-save-unconfirmed"]],
    ["photo", "Photo storage rejected the upload.", []],
    ["search", "No exact product match came back.", []],
  ];
  for (const [surface, body, expected] of cases) {
    assert.deepEqual(ledgerTopicMentions(body, { surface }).filter((topic) => topic.startsWith("post-") && topic !== "post-and-edit"),
      expected, body);
  }
});

test("For You read failures do not include a confirmed empty feed or Following error", () => {
  const relevant = "The For You feed never loaded after I signed in.";
  assert.ok(ledgerTopicMentions(relevant, { surface: "feed" }).includes("for-you-feed-stalled"));
  assert.ok(!ledgerTopicMentions(relevant, { surface: "search" }).includes("for-you-feed-stalled"));
  for (const text of ["For You loaded but says no posts yet.", "The Following feed kept loading.", "For You did not time out."]) {
    assert.ok(!ledgerTopicMentions(text, { surface: "feed" }).includes("for-you-feed-stalled"));
  }
});
