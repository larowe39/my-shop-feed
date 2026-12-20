# First-view photo approval: disposable policy model

The newer candidate rechecks choices when setup is rejected. This separate
offline experiment asks a narrower question: could the server count five
distinct current, approved, visible, public photos before accepting a
first-time setup, without rewriting an earlier accepted receipt?

The model locks its synthetic choice rows during confirmation, refuses
missing, duplicate, withheld, and private choices, and scopes the receipt
to the signed-in fixture viewer. A retry can acknowledge that viewer's
identical earlier receipt, but cannot make a now-covered photo count for a
different first-time viewer. Default browsing is outside this model.

Run `node --test scripts/test-stage-setup-photo-approval-model.mjs`.
No app path uses these fixture tables. The test is not a hosted migration,
a substitute for the full existing onboarding policy, a device result, or
authorization to enable anything. A future implementation needs approval,
a verified public-media source, account eligibility, and tests against the
existing Staging permissions before it can be considered for any rollout.
