import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nextPublishReviewAnnouncement, RESTORED_PUBLISH_NOTICE, UNLOCK_PUBLISH_NOTICE,
} from "../lib/publishReviewAnnouncement.ts";

const hidden = { restored: false, retryPrompt: false };
const restored = { restored: true, retryPrompt: false };
const prompt = { restored: true, retryPrompt: true };

test("restored review speaks only when its visible warning first appears", () => {
  assert.equal(nextPublishReviewAnnouncement(hidden, restored, true), RESTORED_PUBLISH_NOTICE);
  assert.equal(nextPublishReviewAnnouncement(restored, restored, true), null);
  assert.equal(nextPublishReviewAnnouncement(restored, hidden, true), null);
  assert.equal(nextPublishReviewAnnouncement(hidden, restored, false), null);
});

test("each deliberate retry choice is announced without repeating the underlying warning on cancel", () => {
  const instruction = "Allow publishing again? " + UNLOCK_PUBLISH_NOTICE;
  assert.equal(nextPublishReviewAnnouncement(restored, prompt, true), instruction);
  assert.equal(nextPublishReviewAnnouncement(prompt, prompt, true), null);
  assert.equal(nextPublishReviewAnnouncement(prompt, restored, true), null);
  assert.equal(nextPublishReviewAnnouncement(restored, prompt, true), instruction);
  assert.equal(nextPublishReviewAnnouncement(hidden, prompt, true), instruction);
  assert.match(instruction, /only turns Publish back on/);
});

test("a late status does not announce after leaving Studio or backgrounding", () => {
  assert.equal(nextPublishReviewAnnouncement(hidden, prompt, false), null);
  assert.equal(nextPublishReviewAnnouncement(restored, prompt, false), null);
  assert.equal(nextPublishReviewAnnouncement(prompt, prompt, true), null);
});
