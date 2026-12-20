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


## Community return path

Run `node scripts/pilot-regressions.mjs --suite socialCommunityPilot` to test a
continuation with no retailer visit. From an empty community, a creator posts
the first object. A second account follows that creator after an interrupted
first attempt, sees their photo in Following after a reload, and can unfollow
without losing the separately saved photo. Open Link is never activated. This
proves app behavior for deliberately fabricated test accounts; it does not
claim that real people have returned.

For a real workshop pilot, give people a reason to return involving another
person's photos, not a shopping prompt. For example, follow a creator after
saving a post, then look for their next photo on another day. Record actual
week-to-week behavior privately using the existing pilot and Ledger consent.
Do not report how enthusiastic someone sounded as a repeat visit.


In the full first-community group (`--group firstCommunityPilot`), the new
workshop post has no automatic category. The author deliberately chooses Home,
the post appears in that department as well as Search, and the separate viewer
can follow, reload and unfollow while retaining a saved copy. This exercise does
not assign fake intent or require price, brand or a retailer destination to
publish. No production configuration or the pinned morning preview changes.

## Moderation stays separate from product feedback

The optional `communitySafetyPilot` offline suite makes the second account
report the new post, recover a report failure, and block its creator. The
post stops appearing in Following and on direct detail access; Profile hides
the saved row until the viewer unblocks, without deleting it. The count of private Ledger
entries stays unchanged by the moderation report. This is fixture evidence of
the viewer controls, not proof that a moderator has reviewed a real post.


## No-retailer community proof

The `shopFreeCommunityPilot` group starts at the real empty Feed, follows the
personal-photo call to action, lets a signed-in creator complete setup without
inventory, and deliberately files a captioned photo under Home. Neither the
creator draft nor its later edit needs a price, brand or product URL. Another
account finds the photo through Home or Search, saves and follows it, can
leave private feedback, and verifies report/block protections. Normal
retailer-link behavior remains checked separately under `coldStartPilot`; its
success does not imply a sale or any confirmed referral traffic.

## Find creators, then leave private feedback

Run `node scripts/pilot-regressions.mjs --suite creatorSearchCommunityPilot`
with synthetic data. From Following, Find creators puts actual profiles before
the object grid. The viewer opens a creator, leaves private feedback, returns
to the same suggested creator with keyboard focus restored, and then follows.
The operator report counts creator and photo feedback separately without
including the creator link, raw route, search terms or comment text. Only the
synthetic test activates feedback; this does not enable it on hosted Staging
or change the morning preview.

### Isolation on machines already signed into Expo or Staging

Offline browser and native exports drop inherited Expo public configuration,
Supabase and PENCHANT Staging variables, Expo/EAS tokens, and inherited
fixture flags before selecting the exact loopback fixture. Variable name
matching is case-insensitive so this also holds on Windows. Continue to keep
phone/Staging sessions separate; an offline success is not a device result.

### One-command candidate review

On the joined candidate, use
`node scripts/pilot-regressions.mjs --group communityReview --plan`
to see the sequence without running it. Remove `--plan` to run local fixtures
for the first post, a following viewer's later visit, sharing the actual new
photo with a guest, recovery to another photo, keyboard return through Search,
and private feedback. No live data or device is used. Then separately run the
authorized phone observation card against the designated Staging revision;
the offline group does not launch Expo Go or create a QR.

The later Feed candidate puts **Where to find it** under a card's More
options. A person can still open the exact optional external link directly
or from the photo detail, but no retailer action sits on the default photo
card. Opening the menu is not a referral event. Only deliberate link attempts
use the existing local event path; that does not prove a retailer visit.

### Local verification evidence

Add `--evidence pilot-run.ndjson` to write an explicitly requested new file
with actual start/end timestamps and outcomes for the local browser checks.
The file never includes fixture records, browser output, credentials, or
checks that did not run. It will not overwrite an existing file. A start
without a finish is not a pass, and a dry plan creates no evidence file.
This records browser checks only, not total build time, a real device test,
or whether a merchant saw a visit.

To combine local receipts without double-counting simultaneous browser checks,
run `node scripts/summarize-pilot-evidence.mjs first.ndjson second.ndjson`.
It deduplicates identical completed receipts, merges their wall-clock intervals,
and reports unfinished starts separately rather than counting them as passes.
These totals cover finished browser checks only, not build, prep, or downtime.
