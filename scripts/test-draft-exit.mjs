import assert from "node:assert/strict";
import { test } from "node:test";
import { draftExitDecision } from "../lib/draftExit.ts";

test("clean editors leave, unsaved drafts prompt, and active writes wait", () => {
  assert.equal(draftExitDecision(false, false), "leave");
  assert.equal(draftExitDecision(true, false), "confirm");
  assert.equal(draftExitDecision(false, true), "wait");
  assert.equal(draftExitDecision(true, true), "wait");
});
