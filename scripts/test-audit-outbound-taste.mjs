import assert from "node:assert/strict";
import { test } from "node:test";
import { runOutboundTasteAudit } from "./audit-outbound-taste.mjs";

const audit = runOutboundTasteAudit();
const [control, retries, organic, reversed, followed] = audit.policyStress;

test("photo-first comparison only removes the contribution of off-site attempts", () => {
  assert.deepEqual(control.current, control.firstAttemptPerPhoto);
  assert.deepEqual(control.current, control.noAttemptTaste);
  assert.deepEqual(retries.noAttemptTaste, control.current);
  assert.equal(retries.inputOutboundAttempts, 5);
  assert.equal(retries.current.order[0], "Linked showroom stool");
  assert.equal(retries.noAttemptTaste.order[0], "Built workbench");
  assert.ok(retries.current.linkedPostTaste > retries.firstAttemptPerPhoto.linkedPostTaste);
  assert.ok(retries.firstAttemptPerPhoto.linkedPostTaste > retries.firstAttemptPerPhoto.savedPostTaste);
});

test("in-app discovery, unsaving, and following still affect the comparison", () => {
  assert.ok(organic.noAttemptTaste.linkedPostTaste > 0, "an in-app open is distinct from a store attempt");
  assert.deepEqual(reversed.noAttemptTaste.order.slice().sort(), control.current.order.slice().sort());
  assert.equal(reversed.noAttemptTaste.savedPostTaste, 0);
  assert.ok(followed.noAttemptTaste.followedCreatorTaste > 0);
  assert.ok(followed.noAttemptTaste.order.indexOf("Cabinet from a followed creator") <
    followed.noAttemptTaste.order.indexOf("Linked showroom stool"), "keeping a follow does not force it above a Save");
  assert.deepEqual(runOutboundTasteAudit(), audit, "same fixture and reference clock give identical results");
});
