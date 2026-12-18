import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAccountDeletionConfirmed,
  isAccountDeletionEnabled,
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
