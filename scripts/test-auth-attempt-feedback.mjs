import assert from "node:assert/strict";
import { test } from "node:test";
import { authAttemptFeedback } from "../lib/authAttemptFeedback.ts";

test("disabled self-sign-up offers a valid alternative without exposing server text", () => {
  const feedback = authAttemptFeedback("signup", { code: "signup_disabled", message: "private-admin-data" });
  assert.match(feedback, /existing account/);
  assert.doesNotMatch(feedback, /private-admin-data/);
});
test("rate limits and retryable outages are not confused with invalid credentials", () => {
  assert.match(authAttemptFeedback("signin", {status: 429}), /Too many attempts/);
  for (const error of [{name: "AuthRetryableFetchError"}, {status: 503}]) {
    assert.match(authAttemptFeedback("signin", error), /couldn’t reach/);
  }
});
test("unknown accounts and incorrect passwords produce identical safe guidance", () => {
  const unknown = authAttemptFeedback("signin", {code:"user_not_found", message:"specific identity"});
  const incorrect = authAttemptFeedback("signin", {code:"invalid_credentials"});
  assert.equal(unknown, incorrect);
  assert.doesNotMatch(unknown, /specific identity/);
  assert.match(authAttemptFeedback("signup", "unexpected error"), /Couldn’t create/);
});
