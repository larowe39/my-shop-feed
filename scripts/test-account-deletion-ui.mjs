import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAccountDeletionConfirmed,
  isAccountDeletionEnabled,
  isAccountDeletionSuccess,
} from "../lib/accountDeletion.ts";

test("account deletion UI is disabled unless the build selects the exact opt-in", () => {
  for (const value of [undefined, "", "0", "true", " 1"]) {
    assert.equal(isAccountDeletionEnabled(value), false);
  }
  assert.equal(isAccountDeletionEnabled("1"), true);
});

test("permanent deletion requires the exact explicit confirmation", () => {
  for (const value of ["", "delete", "Delete", "DELETE ", " DELETE"]) {
    assert.equal(isAccountDeletionConfirmed(value), false);
  }
  assert.equal(isAccountDeletionConfirmed("DELETE"), true);
});


test("only a 200 response with an explicit deletion result confirms completion", () => {
  assert.equal(isAccountDeletionSuccess(200, { deleted: true }), true);
  for (const status of [undefined, 202, 204, 400, 503]) {
    assert.equal(isAccountDeletionSuccess(status, { deleted: true }), false);
  }
  for (const body of [null, {}, { deleted: false }, { deleted: "true" }]) {
    assert.equal(isAccountDeletionSuccess(200, body), false);
  }
});
