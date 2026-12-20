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


The private count-only brief distinguishes a report about finding a photo
by an approved caption in Saved from finding it in local Recently Viewed.
It can suggest separate checks when both surfaces have receipts. Turning
off viewing history should not affect intentional bookmarks. Labels and
suggestions are fixed work prompts: they contain no comment, search query,
image ID, account ID, or assertion of a confirmed defect.

## Use an operator CSV without converting it first

The same offline brief accepts an authorized CSV export via `--input-format csv`.
Export exactly `id,surface,kind,body,created_at` from the private operator table
(order does not matter), keep the file private, and confirm the matching receipt
count for the closed reporting window. For example, pass the export to the
verified counts command above with `--input-format csv --format markdown` and
redirect `< private-export.csv`. Quoted punctuation, line breaks and PostgreSQL
time-zone offsets are preserved, and malformed rows or extra columns stop the
whole report. CSV input never prints comments, even with an explicit text flag.
This writes no feedback, logs into nothing and changes no permissions.

A Creator receipt about finding a caption, identifying the poster, or
choosing to follow can suggest different checks. A mention of a creator
profile alone is not evidence of a Following problem. The default brief
returns fixed topic counts and a suggested check, not raw feedback or
evidence that a particular bug caused the complaint.

In the first-time app, a complaint about the number of selectable photos
is a separate fixed topic from sign-in. The private brief suggests checking
the same screen with a disposable account and counting distinct, approved
public photos. The count of feedback receipts is not proof of the number
of photos that were available at the time.

A verified two-window comparison also preserves earlier topic-matched
blockers or dislikes that did not recur in the same section and complaint
type. The markdown brief shows up to five of these and the counts-only
JSON keeps the complete group list. A suggestion about the same topic, a
report from a different section, and no submitted feedback are distinct
cases. Zero repeats means zero matching receipts, not that the issue was
resolved; a separate product check is still required before closing it.

The private, counts-only brief separates clearly identified optional
external-source issues from sharing a PENCHANT photo. If a comment just
says “the link,” the brief does not guess which feature failed. A comment
can mention both features and still counts as one submission. Recompute
both comparison periods with the same topic definitions; a change in
label is not proof of a product fix or an external visit.

A setup complaint about blank or unloaded thumbnails is not the same as
having too few approved photo choices. The counts-only brief can report
both if the entry mentions both. Its suggested checks keep approved
inventory separate from opening the actual photo and retrying media.
It reports mentions, not confirmed defects or the current catalog size.

Explicit unavailable-photo mentions in Saved or Recently Viewed can get
the matching private follow-up. Check whether an existing photo is
available instead of assuming that a bookmark was removed, or that
local viewing history was erased. Unclear reports still receive the
general Saved or history checks rather than an inferred cause.


In Search feedback, the private brief distinguishes an explicit stalled
read from an explicit no-match message. A failure to load does not prove
what is in the catalog; a no-match message does not prove an outage. For
the former, test a retry with the query and Photos filter retained. For
the latter, check a known eligible photo and the active filters. A
complaint about an isolated thumbnail is not treated as a failed results
read. These are fixed triage prompts, not automatic diagnoses.
