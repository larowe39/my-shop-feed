# Photo-led community trial

The habit we want: people post what they own, come back to see how others use
things, and save what inspires them. An off-site link answers “Where’d you get
that?” It is not a prerequisite for posting, finding or saving.

## What the local pilot proves

Run `node scripts/pilot-regressions.mjs --suite photoLedPilot` in an offline test
checkout. A creator publishes an unbranded workshop object and edits it. A second
fixture account finds it, reports a real save interruption to the private
Ledger, returns to the same post, retries and sees its Save after reload. It
opens the exact external destination only when explicitly asked. The Ledger
uses the actual SQL migration in a disposable database, simulates losing the
first receipt, and verifies one count-only operator report. It does not use
phones, real accounts, live stores, or hosted environments.

## Small device pilot after staging is explicitly approved

- Use a clean phone login and an independent viewer account. Start them in the app
  without explaining which buttons to tap. Let both decide when to use the
  optional link. Ask them to post something they actually use in their workshop
  or garage, without requiring its make, purchase price, or store link.
- Give only the outcome: “Post the object, find a different person’s object,
  and save it for later.” If they get stuck, see whether Ledger lets them explain
  without leaving the post. Wait for an actual submission receipt.
- Record completion, hesitation, wrong turns and blockers per attempt. Note any
  symptom of a store-like experience. Distinguish observed behavior from what
  people say they would do. Use only private test notes and existing Ledger;
  this trial does not add tracking, outreach, or purchases.
- Fix blocking discovery, publishing, or saving problems before expanding the
  cohort. Do not count a coach-assisted success as an unassisted one. When the
  core path works, invite a larger community only with owner authorization and
  see who posts or returns without individual reminders.
- Use the signed-in Ledger permission checklist before enabling the feedback
  button. A real-device pass verifies usability, not commercial demand or that
  a destination received qualified traffic.

## Combined candidate

Run `node scripts/pilot-regressions.mjs --group communityPilot` to exercise
the original full flow, an empty-catalog start, optional taste setup, private
Ledger, approved public-post sharing and an older database without captions.
The empty start publishes and edits the first captioned photo without needing a
brand, price, or store link. This package includes optional migrations and flags
for a later authorized Staging session. It does not change the pinned morning
preview, make a public share host live, or activate a production feature.
