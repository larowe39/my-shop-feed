# iPhone photo publish: Stage-only triage

Keep the failed draft. First reproduce at most once with the exact current
candidate, a disposable sample photo and the intended Staging fixture account.
Record the HTTP status and roughly when it happened. Photo upload occurs
before the post row is inserted. A separate taste table warning does not
explain a Storage upload error.

If the photo is rejected again, an authorized operator can open the approved
Staging project's Storage logs for that time. Share only the short error
name and status, not the full request path, user ID, authorization header,
JWT, signed URL, key, raw event or image. Do not open bucket access to fix a
generic 400.

If logs indicate a missing bucket, rejected image type or permission issue,
run `scripts/staging-photo-upload-readiness.sql` in that project's SQL
Editor, not PowerShell. It returns one short metadata row, reads no accounts,
posts or image objects, and does not change a flag, policy or record. A
present policy is not proof the selected account passes it. Compare against
the approved synthetic publisher setup; do not enable production changes
or change the Stage account permissions from a guessed cause.

If you need a fixed summary, save only the metadata result to a local JSON
file. The interpreter reads no services, credentials, image files, or logs:

```powershell
Get-Content -Raw .\stage-photo-readiness.json | node .\scripts\interpret-staging-photo-readiness.mjs
```

If an exact prepared JPEG byte count is known separately, add
`--prepared-bytes COUNT`. An unknown bucket limit is not unlimited. A
configured result only describes metadata; it never confirms which account
can upload. For an unexpected public bucket, check that the project and
settings are the intended Staging configuration and stop before testing.
Don't infer a fix from a generic HTTP status or make storage public.

### Verify the selected checkout before retesting

On a candidate whose launcher supports the optional revision guard, use
the full verified commit given with the retest instructions in both commands:

```powershell
npm.cmd run pilot:iphone -- --check --expect-revision FULL_GIT_SHA
npm.cmd run pilot:iphone -- --expect-revision FULL_GIT_SHA
```

The launcher stops without starting Expo for a different commit or for a
checkout whose source is not verified clean. Older pinned launchers do not
have this option. For those, compare `git rev-parse HEAD` with the full
assigned SHA and check that `git status --porcelain` prints nothing before
starting the original command. Then match the first 12 characters on the
phone's Staging badge if present. This identifies the checkout; it does not
check credentials, upload a photo, or confirm the physical iPhone test.

On the candidate with the in-place recovery control, **Choose a different
photo** is available by the upload error. It keeps the caption; selecting
a new file only changes the draft. Verify the preview before deliberately
pressing **Publish to Feed** again. If the problem instead says the post
save is unconfirmed, check the existing post rather than replacing the
photo from that state. The local `studioRepickAfterFailure` rehearsal
uses a simulated 400 and a synthetic replacement, not a phone or Staging.

### Separate a local read, Storage response, and post write

Use the short fields from the sanitized publish diagnostic, not the
whole terminal log or a screenshot. For the generic Storage 400:

```powershell
node .\scripts\plan-iphone-publish-check.mjs --stage photo --phase storage --status 400
```

For a missing or gateway reply while saving the post itself, use
`--stage insert` (and the status if shown). Check for the existing post
before another submission. A failed review or refresh belongs to a
different step and is not a reason to upload again. The local planner
reads no files, credentials or services. It suggests what to inspect;
it never verifies an upload, a write, or the Stage account's permissions.

The combined `studioUploadHandoffGate` covers keeping the existing draft
while a chooser is open, choosing a different photo after a simulated 400,
and verifying that a late Storage acknowledgement does not publish it.
On the local web rehearsal, a successful replacement moves keyboard focus
to the photo preview's **Change photo** control, not to Publish. The user
still chooses when to send the replacement.

The isolated `recoveredPostPhotoSizeViewerLoop` covers an explicit
Storage size rejection (413), separate from a barcode reference size
limit and a generic 400. It keeps the caption and accepted product tag
in the draft, asks for a smaller copy of the post photo, and only
uploads after another deliberate Publish. A second fixture viewer
then reads the replacement and can save it. This doesn't measure a
live bucket's limit or show that the iPhone error was a size problem.

The narrow `touchPostPhotoSizeRecoveryLoop` uses synthetic touch inputs
at 320 CSS pixels wide and a reduced viewport during replacement. The
creator taps the recovery control, sees the selected replacement, and
taps Publish again without relying on a keyboard focus jump. It does
not verify an iPhone, VoiceOver, or the native software keyboard.

The isolated `touchStudioPublishReceiptDeadline` path uses synthetic
touches in a narrow viewport during an unconfirmed **post write**.
Publish remains disabled until the receipt is reviewed. The creator
can use **Find this post** to confirm the existing write without sending
a second upload or post. This is separate from upload-error recovery
and is not a physical-phone or native keyboard test.

In the isolated touch receipt check, an unavailable lookup says that
the post couldn't be checked, and a successful search with no result
still says the post is unconfirmed. Neither state triggers another
upload or publish. **Find this post** can retry the lookup when its
current request finishes, and only a verified match opens the earlier
post. These responses are synthetic, not current Staging results.

After a verified match, **Start another post** lets the creator confirm
clearing only the local draft. **Keep this draft** still cancels that
action. The isolated touch check confirms this does not publish again,
re-review, or remove the earlier post: it remains available to open,
edit and view with its original photo. This is not delete functionality.

The isolated keyboard recovery journey checks unavailable and empty lookups,
restored focus, a fresh local draft, and rediscovery of the earlier post from
the creator’s profile before a caption edit becomes visible to a guest.

After the creator confirms a fresh local draft, Studio refreshes the catalog
in the background. The existing post can then reopen for editing from the
creator’s profile even when public share links are not configured.

### Rehearse resized photos and private receipts offline

In a clean checkout of this candidate, run the isolated browser group with a
new evidence filename outside the repository:

```powershell
$revision = git rev-parse HEAD
$evidence = Join-Path $env:TEMP ("penchant-resized-privacy-" + [guid]::NewGuid() + ".ndjson")
node .\scripts\pilot-regressions.mjs --group stagingResizedPhotoPrivacyReceipts --evidence $evidence --evidence-for $revision
```

The four synthetic checks cover:

- A Storage refusal leaves the caption and thumbnail in the draft. An explicit
  retry sends the same bounded JPEG and creates only one post.
- Simulated approval does not make a private Staging photo public. Another account
  cannot find its picture in the photo wall or fetch it through its direct post URL;
  the private caption is not shown.
- A confirmed save tells the author that the Staging photo remains private, even
  if a separate moderation request isn’t confirmed.
- If the insert reply is lost, **Find this post** checks the exact earlier save
  before offering the same privacy notice. It neither uploads again nor creates
  another post.

The group uses synthetic data and intercepts the Staging requests in an isolated
browser. It doesn’t read live Storage, turn on private photo preview, or verify
a real iPhone. A passing run does not establish the cause of a real 400, and neither
a saved post nor a moderation approval means another account can view its image.

### Keep the physical retest and newer recovery rehearsal separate

The original phone retest is still pinned to
`6f206b48b2309bef522efab4751a15305b0e4aa2` (photo transport).
That checkout predates the launcher’s `--expect-revision` option. For that
retest, stop the prior Expo server, compare the full clean Git checkout
first, run the original `--check`, and then match the phone’s Staging badge
to `6f206b48b230` if it is displayed. A local check or QR alone is not a
phone pass. If the project, revision or disposable test account differs,
stop; do not try to diagnose the wrong build.

The later receipt-recovery work is available for an **offline rehearsal**.
From a clean checkout of this newer candidate, use the full assigned SHA:

```powershell
node .\scripts\verify-iphone-photo-recovery-candidate.mjs --expect-revision FULL_GIT_SHA --plan
node .\scripts\verify-iphone-photo-recovery-candidate.mjs --expect-revision FULL_GIT_SHA --evidence "$env:TEMP\penchant-photo-recovery.ndjson"
```

Choose a new evidence filename for every run and keep it outside the
checkout. This covers replacement, leaving the picker, a lost Storage reply,
keyboard and touch receipt recovery, device caption backup, and a guest
seeing the edited caption.
It does not launch Expo or check actual Staging access. If the phone reports
an unconfirmed **post** rather than a rejected **upload**, check the existing
post before any retry. Leave moderation, private preview and production
settings alone.

When an earlier post is confirmed and you choose **Start new draft**, Studio
clears the device caption backup only if it matches that post. Keeping the
draft does not clear its backup, and a different saved caption stays
restorable without restoring a photo or changing either post. The offline
fixture uses disposable browser storage instead of an actual device backup.

## Optional browser JPEG preparation

`EXPO_PUBLIC_PENCHANT_STAGING_WEB_JPEG_DERIVATIVE=1` is an opt-in test
candidate, off by default. On the exact Staging project, a browser that can
decode the selected oversized JPEG can prepare a bounded copy locally when
Publish is tapped. Only that derivative can be sent to Storage. Selecting
a photo alone still makes no upload, and errors leave the draft intact.
Other encodings, including browser HEIC, keep their previous behavior.

The browser fixture uses an artificially enlarged local JPEG and observes a
single resized upload and a single listing confirmation. It does not verify
Safari on a physical iPhone or authorize enabling the flag on a hosted host.

### Publish resilience on the shared photo-first candidate

The isolated `creatorPhotoPublishResilience` group checks the opt-in local
JPEG derivative, the original manual recovery route, a Storage timeout, and
separate receipt verification for publish and edit. No real iPhone, account,
Storage bucket or environment flag is changed. A successful fixture does not
diagnose the live HTTP 400 or authorize a Staging deployment.

```sh
node --test scripts/test-staging-heic-upload.mjs scripts/test-pilot-regressions.mjs
node scripts/pilot-regressions.mjs --group creatorPhotoPublishResilience \
  --evidence /tmp/penchant-publish-proof.ndjson --evidence-for "$(git rev-parse HEAD)"
```

After a confirmed HTTP rejection from Staging Storage, creators can expand
**Show upload details**. It shows only the stage, status, approximate UTC
minute, and whether this attempt reached post creation. It never includes
the image, caption, object key, raw error message, account or any credential.
Local preparation errors and uncertain receipts do not use this disclosure.
The details are initially collapsed and are reset on a new attempt.


On the Staging web candidate, **Show upload details → Copy upload details**
copies only the status and UTC minute shown on the screen. Nothing is sent
when the button is pressed. If clipboard access is denied, select the same
line manually; the draft remains unchanged, and the private Ledger still
opens as a blank form. This is not an instruction to share a terminal log.

### Interpret just the copied line

Use only the line produced by **Copy upload details**. On Windows PowerShell
with UTF-8 native input, pass the clipboard line directly to the local planner:

```powershell
$prevEncoding = $OutputEncoding
try {
  $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
  Get-Clipboard -Raw | node .\scripts\plan-iphone-publish-check.mjs --copied-staging-details
} finally {
  $OutputEncoding = $prevEncoding
}
```

It reads one bounded line, rejects extra text without echoing it, and reports
the stated HTTP status, UTC minute, and the next safe diagnostic step. It
does not check or send anything, prove a save, or identify why Storage
returned a generic 400. Do not send terminal logs, links, or credentials.

### Compare the copied receipt with a separate read-only metadata export

An authorized operator can prepare JSON on stdin for
`node scripts/crosscheck-staging-photo-receipt.mjs` with only these fields:
`receipt` (the copied line), `readiness` (the single metadata row or one-row
array), and optionally `preparedJpegBytes` (a separately known byte count for
the actual prepared JPEG). The script opens no files and calls no services.
If the bucket is missing, public, or its privacy is unknown, the result
stops at verifying the intended private environment. A configured result
still does not diagnose a 400, confirm an account's write access, or authorize
a retry. An offline SQL fixture deliberately demonstrates configured-looking
policy metadata with an INSERT that remains denied by row security.
