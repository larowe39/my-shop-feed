# Private Ledger pilot

With `EXPO_PUBLIC_ENABLE_LEDGER=1` on the candidate, Ledger is a global button.
A visitor can read the explanation; only a signed-in user can send. Nothing is
posted publicly and no browse path exposes submissions. A single successful
send records the category, fixed originating section, message, and timestamp. The first attempt gets a database-generated request ID. Retrying the same draft while the form is open reuses the ID, so a lost reply does not create a duplicate. Closing the form clears the in-memory draft and request ID; they are not stored on the device.
Do not attach identity, listing IDs, raw URLs, search terms or analytics.
Creator follower lists use the creator section; redirected shoe browsing uses
the category section. Unrecognized screen names fall under Other, not Feed.


## Rollout gates

- Keep the app flag off until the dedicated staging database has been migrated
  and the permission checks have been repeated in a disposable test.
- Run `node --test scripts/test-feedback-ledger*.mjs` for both the form rules and disposable PostgreSQL role checks, then the isolated
  `feedbackLedger` browser suite. On an iPhone verify that Ledger, the keyboard,
  and Close work on Feed, Search and a photo detail without blocking navigation.
- Verify a guest cannot execute the RPC; as a disposable signed-in account,
  verify valid input writes and empty or oversized input does not. Verify both
  guest and signed-in accounts cannot select, insert directly into, update or
  delete from the table. Confirm the operator sees only the synthetic rows.
- The pilot has a single project-wide limit, not individual rate limiting.
  The local browser and database tests cover lost replies and retry at capacity. Decide on private retention and whether a per-account quota is needed before public launch.
- Export every page from one fixed reporting window, ordered by timestamp and ID,
  with only `id`, `surface`, `kind`, `body` and `created_at`. Obtain the matching
  eligible-row count using the same inclusive start and exclusive end. Keep the
  export private and do not send a report if the count disagrees or pages overlap.
  Example (replace the timestamps and count with the actual closed window):
  `node scripts/summarize-feedback-ledger.mjs --from 2026-10-01T00:00:00Z --until 2026-10-08T00:00:00Z --expected 12 < private-export.json`.
- The default output is counts only, with blockers first; it never prints IDs
  or comments. The report also counts mentions of fixed topics (e.g.
  saving, accessibility, sign-in) without repeating any message. A submission
  can mention several topics, so these counts overlap and do not prove several
  distinct defects. Entries matching no topic still count and need manual review. Add `--include-text` only in a private operator review to see the
  full set of comments. Treat comments as untrusted text, remove unnecessary
  personal details, group recurring problems, and report counts, where people
  got stuck, and the highest-impact suggested fixes. Do not paste unrestricted
  raw comments into a shared channel.

## Compare two pilot windows without showing comments

For an authorized local export containing both verified adjacent windows, add
`--expected-previous` to the count-only command above and set it to the
separately confirmed prior receipt count. For example, a one-week report
Oct 1–8 compares with Sep 24–Oct 1; the cutoff belongs only to the newer
window. Use both `--from` and `--until` at millisecond precision or coarser,
and require matching counts for both
windows. Comparison rejects `--include-text` and IDs never appear in output.
It ranks blockers first and reports movements and unclassified feedback as
receipt counts, not distinct people, demand, or proof an issue was fixed.
Keep the export private and do not enable collection based on this report.

## Offline Studio support rehearsal

From this exact checkout, run
`node scripts/pilot-regressions.mjs --group studioSupportBoundaryRehearsal`
to check the small touch layout, a device-reminder failure, and a retired
optional tag. Add `--plan` to list the cases without exporting. The two
feedback cases keep the saved caption and photo separate from the blank
private form. A deliberate retry after a late reply stores a single report
in a disposable local database; neither a signed-in viewer nor a guest can
read that report directly. The operator brief contains fixed investigation
prompts, not the typed message. These fixtures do not collect live feedback,
verify a physical iPhone, or authorize rollout.

## Owner-readable private brief

Add `--format markdown` to a verified counts command to produce a readable
operator brief rather than JSON. It requires the confirmed receipt count
and refuses `--include-text`; it contains fixed section and topic labels,
counts, and (when requested) the prior comparison only. A verified empty
window means no feedback receipts, not no problems. This prepares a local
artifact; it does not share feedback, send notifications, or enable collection.

The form shows its fixed section name, such as **Posting and editing** or
**Photo**. The same label appears in the owner-readable brief. Neither the
form's automatic context nor the summary includes an item ID, seller ID,
typed query or route. People should still avoid pasting private material.

If a send is unconfirmed or busy, **Retry sending privately** makes the
next action explicit. An unchanged draft retries the same request rather
than opening a new receipt; changing the message or kind returns to the
ordinary Send action. A Retry label does not imply delivery happened.

The isolated session test holds a reply while the visitor signs out in
another tab and signs in again. The old reply must not reopen Ledger, show
a new-session success message, or restore the prior draft. It is still
possible that the separately authorized old request reached the operator;
the new session must not replay it.

The browser suite also submits feedback through Search, Creator, Category
and Profile into one disposable Ledger using the actual migration. One lost
reply is deduplicated; a busy Profile draft can be edited and deliberately
sent as a new request. Read checks prove signed-in and guest visitors
cannot access those records. The count-only brief shows the section and
kind without including the verbatim feedback or receipt IDs. This does
not enable collection on a hosted project.

The verified count-only brief pairs fixed topics with the section where
someone opened Ledger. It lists up to five blocker/dislike matches to
investigate first, before the site-wide topic totals. In comparisons, a
topic that only appeared in the prior window is not presented as a current
priority. A mention is not proof of a defect, and two topics can be counted
for the same receipt. No raw comment or receipt ID is in this brief.

The brief includes a separate **Blockers and dislikes to read privately** list.
These are current receipts without a fixed-topic match, grouped by the section
where feedback was opened. This surfaces unusual complaints for operator review
instead of burying them in the unclassified total. Suggestions remain in the
overall counts, and prior-only complaints do not appear on this list. Open the
operator export privately if you need to read a comment; the brief never repeats it.

Single-window summaries preserve timestamp precision through six decimal places,
including time-zone offsets. A receipt exactly at the start is included; a
receipt exactly at the end belongs only to the next window. Equal-window
comparisons still require millisecond-aligned boundaries.

The count-only Markdown brief also includes up to three distinct **Suggested
first checks** based on current matched blockers and dislikes. They are
fixed investigation prompts, not automated diagnoses or claims about a
specific person. Prior-only issues, suggestions, and unmatched receipts do
not create a topic action. Keep using the private operator review to read a
specific unmatched complaint.

An unavailable local Publish reminder, an unavailable selected product tag,
and a publication without a confirmed receipt are separate Studio topics.
The brief suggests checking earlier posts before any retry and does not
infer whether a post saved from a device reminder or optional tag error.
The checks are fixed prompts; no message, link, or receipt ID is copied.

Closing a populated Ledger form asks whether to keep editing or discard
the local draft. Keeping it retains the feedback type, text, and any
pending receipt for a retry. Discarding clears the local text without
sending it, but does not withdraw an earlier request that was already
received. Switching accounts must still clear the whole form.

After a send with an unconfirmed receipt, editing the text, clearing it, or
changing the feedback category does not retract the earlier request. The
close prompt still explains that distinction. If the viewer restores the
exact original draft before another send, the same request identifier can
confirm the first stored report without a duplicate. No draft or previous
receipt is carried into a different sign-in session.


A feedback send that does not answer releases the form after eight
seconds. If the request never reached the send step, the draft remains
and Ledger says it could not start. If the write may have happened,
Ledger says it could not confirm and the same draft explicitly retries
the same identifier. A late acknowledgment cannot close or reopen a
later draft, and a late request-ID response cannot start a new write.


The isolated invite walkthrough also checks the actual operator brief
for the one verified Search blocker. It identifies a stalled read and
suggests checking Search retry without clearing the query or Photos
filter. It does not label that record as no matches, repeat the private
comment, or include the receipt identifier. No live feedback is
collected by this rehearsal.


A distinct Following rehearsal demonstrates that a stalled personalized
feed can be reported privately, retried without changing who the visitor
follows, and recovered without disturbing Saved. In the brief, an explicit
Following read failure suggests retrying that feed independently. A
complaint about a Follow button is not treated as a loading failure. The
operator sees counts and a fixed next check, not the original comment.


If a signed-out visitor opens Ledger from Search or Profile and chooses
to sign in, the app returns to that fixed section. It does not reopen
Ledger or send anything, and it does not keep guest search terms or a
draft. Other sections use the usual sign-in route rather than carrying
a listing ID or another private route detail.


The first-visit rehearsal uses the Ledger sign-in entry on Search with
photo-only setup required. At least five loaded approved fixture photos
and deliberate picks are needed; neither setup nor returning to Search
sends feedback. The previous guest query does not return. An explicit
new Ledger open shows a blank private form, and later Save still takes
a deliberate action. This is a disposable, loopback-only rehearsal.

The narrow touch rehearsal covers Search, sign-in, photo-only setup
and a new private Ledger form at 320 × 530 CSS pixels. At a reduced
320 × 310 viewport, a multiline unsent draft can still be kept or
discarded without a write, then the viewer deliberately saves a photo.
These are simulated browser viewport checks, not a physical iPhone
or native software keyboard verification.


A separate 320 × 480 touch-browser rehearsal reviews the Following
recovery flow with actual synthetic taps. The main private report
controls fit the viewport and a lost receipt still produces exactly
one private operator record after the viewer retries. Closing Ledger
does not change the selected feed. This is not an iPhone result.


A separate narrow touch test reports an unresponsive Edit Profile
read from the Account section. The viewer can retry the private receipt,
leave the editor or retry its read without creating a blank draft,
changing Saved, or uploading an avatar. The private operator brief
suggests checking the editor read first and does not treat a later
profile-save complaint as a read failure.

The Edit Profile rehearsal also checks an account change in the same
isolated browser while the previous profile read is still outstanding.
A late original response cannot become the next viewer's name or draft.
Neither account writes anything to the profile during this check.

A pending profile save is distinct from an unreadable editor. The
signed-in test viewer can privately report the delay without submitting
the profile twice. The operator brief suggests checking whether the
original profile write completed before recommending another submit.
It does not print draft text, feedback text, or receipt identifiers.

A post edit waiting for confirmation is separate from publishing a new
photo, waiting for its review, or saving an item to a viewer's library.
The signed-in creator can report an unconfirmed edit privately without
replaying the edit. The operator checks the original write and the latest
approved caption before suggesting action. The report never includes the
caption draft, the feedback text, or receipt IDs.

An uncertain bookmark result on a viewer’s photo, Feed or Profile is
different from an author’s post edit or an unavailable image. The private
operator brief suggests checking the confirmed Saved state first. A
signed-in viewer can report that delay and retry only the Saved read.
Feedback and its receipt do not replay the original bookmark write.

Studio reports now separate explicit photo-transfer problems, uncertain
publish receipts, unreadable or ambiguous barcodes, and unavailable or
empty catalog lookups. These are counts of what someone described, not a
diagnosis. The operator brief suggests a different first check in each
case. A missing confirmation should be checked before anyone tries to
publish again; a barcode no-match is not an upload failure. The private
upload-rejection rehearsal sends one synthetic entry and confirms it
reaches the right aggregate without including the entry text, URL or ID.
No hosted Ledger setting or export was accessed.

A signed-in viewer can open a blank private Ledger form from the Feed
load error when Ledger is enabled. The normal **Try again** remains the
primary way to recover. No feed results, query, error details, URLs, or
account information are attached by the shortcut. Guests and the
recovered Feed do not see this shortcut. A For You read problem is
reported separately from a Following problem or an empty community.

A signed-in viewer can open a blank private Ledger form from a **photo page
read failure** without leaving the page or losing **Retry listing**. The
shortcut does not appear on an unavailable photo, a healthy page, the guest
sign-in prompt, or when Ledger is off. No photo, creator, URL, or listing ID
is attached. Only a message specifically describing the stalled page gets
the count-only **Photo page not loading** topic; an unavailable image or a
Saved confirmation is a separate symptom.

The same shortcut applies when an older shared photo’s exact public read
fails. A feedback receipt does not retry that read, open the image, or
change its visibility. The viewer chooses whether to retry, then whether to
Save. The saved post remains available after reopening without replaying that
write.

When viewing history is explicitly enabled on the device, reporting a photo
page failure does not record a view. Only the current successfully loaded
image does. Recently Viewed stays separate from Saved: checking or clearing
local history does not look up older photo IDs or resend a bookmark.

If a public photo page opens but the image itself still fails after its two
retries, an eligible viewer may report the image separately. This does not
retry the image again or attach it to the report. Covered and private images
do not get this shortcut. The operator summary labels an explicitly
described image failure separately from a page-read outage.

### Rehearse the private viewer digest

Run `node scripts/pilot-regressions.mjs --suite privateViewerFeedbackDigest`
from the exact candidate checkout. A disposable viewer reports three separate
read failures from Feed, Creator, and Photo. Each form starts blank, each
simulated missing acknowledgement can retry without creating a second report,
and page recovery leaves Saved unchanged. The one disposable operator ledger
must contain exactly three receipts and recommend separate next checks, with
no comments, receipt IDs, paths, or other identifying details in the brief.
This uses the loopback fixture only and does not export or collect live reports.

The same disposable rehearsal can compare the three current browser receipts
with a wholly synthetic prior window. It checks that JSON and a quoted,
multiline CSV export result in the same counts-only brief, that a mismatched
prior count prints no brief, and that a prior-only image problem stays out
of current priorities. No earlier complaint is marked fixed just because it
wasn’t reported again.

The combined operator rehearsal also attempts a JSON export with a redundant
account field on the prior-window receipt. The count may still match, but
the brief must refuse the export without showing any content. Start over
with only the five allowed columns rather than editing individual complaints.

The separate-export operator rehearsal uses receipts from the three actual
loopback forms as the current input and a disposable prior file. It matches the
same count-only brief as the in-memory comparison for JSON and CSV, and
rejects swapping the two periods. It does not retain a merged raw export.

For a closed comparison with an independently verified count for each
period, pass the current export on standard input and add
`--previous-export private-prior.json` to the count-only command. Both
inputs must use the same selected format. Choose a regular prior-export
file, not a link or folder. There is no need to combine the raw files.

### Follow up after a photo has no visible barcode

The signed-in barcode feedback shortcut opens the existing blank private form
under **Posting and editing**. It does not include the photo, caption or detected
code. Only the creator’s explicit Send records their typed feedback.

An explicit report that the pictured side has no visible barcode is counted
separately from an unreadable barcode or unavailable catalog. The count-only
operator brief suggests explaining how to add a separate barcode reference or
continue without a product tag. It does not repeat the typed message or include
its receipt ID.

`node scripts/pilot-regressions.mjs --suite studioBarcodePrivateFeedbackOperatorBrief`
rehearses the form, actual migration in a disposable local database, and the
count-only report, using only synthetic feedback. It does not collect any
hosted feedback or verify reporting from a physical phone.
