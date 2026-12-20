# PENCHANT iPhone seller pilot

This is a device handoff, not a device pass. Use the [staging-only Expo Go
setup](iphone-expo-go-pilot.md) and record the candidate SHA, iOS and Expo Go
versions. Use only an approved disposable Staging seller and a synthetic
photo. Do not deploy, loosen permissions, enable private-photo preview, or
change production settings as part of this test.

## Choose the seller

- **Returning seller:** Start with an approved account that can reach
  Upload. This verifies publishing and editing, not new-account setup.
- **First-time seller:** Confirm the approved Staging catalog has at least
  five distinct visible synthetic listings with usable photos. If that
  prerequisite isn't met, test the returning-seller path instead. Do not
  bypass onboarding or assume a permissive offline fixture represents the
  hosted completion service.

## Publish once, then open exactly that listing

1. If starting signed out, go to Upload and choose Sign In. A newly enrolled
   seller may need to confirm their email and finish taste setup. Verify
   that they return to a blank Upload form. No listing should be written
   as part of authentication or onboarding.
2. Choose the synthetic JPEG and verify the preview in the draft before
   publishing. Give the listing a distinctive synthetic title and price.
   Submit once. Continue only when the app explicitly confirms the save.
3. On a candidate with **View published listing**, open it and verify the
   title and price are for the listing just submitted. The button should
   not be shown after an unconfirmed response. If opening the listing has
   a read error, use Retry listing rather than publishing again. Do not
   intentionally interrupt a hosted write.
   If the synthetic draft intentionally omitted a store link, the follow-up
   receipt reminds the seller that they can add it from Edit Product.
   After saving the link on the same item, the reminder clears; verify
   the expected destination without making a purchase.
4. Go back, open My Listings, and confirm the same listing appears once.
   In a candidate with the price-formatting fix, first try formatting an
   existing amount differently without changing the price; it should not
   prompt to discard or send an update. Then edit the title and actual
   price. Reopen after a fresh launch and confirm the edit persisted
   without replacing the original photo.
5. If remote private photo preview is disabled or unavailable, a missing
   image on the listing is not evidence that publish failed. Record that
   display check as not run. Keep HEIC and private replacement checks
   separate from this ordinary JPEG workflow.

Mark each check **Pass**, **Fail**, or **Not run**. Record only synthetic
fixture labels and the first unexpected result, not credentials, signed
links, or real user records.

The offline `sellerFirstListing` suite joins the synthetic registration,
five-pick onboarding, and first-listing flow, including an isolated read
outage after confirmation. A guest then finds the edited listing and opens
its exact synthetic store destination. The `sellerStudio` group also covers validation,
publish recovery, editing, and sign-out. These tests do not contact Staging,
send verification mail, or establish a physical iPhone pass.

A photo upload and a confirmed post are separate steps. If the insert
reply is held, the publisher stops waiting and keeps the local draft.
**Find this post** checks for an exact owner and photo match. Until the
creator reviews that result, the old Publish action stays unavailable.
Confirming an earlier post does not upload the photo or write the post
again. This check is separate from the photo-transfer error and the
physical iPhone retest.

The New Post screen also stops waiting for an unconfirmed Storage reply.
It does not attempt the post insert or automatically resend the photo.
Keep the draft and retry deliberately if needed. This Storage client
cannot cancel the original upload, so a late upload may still leave an
unused object; it cannot create a post from the expired attempt. A retry
uses a new object key with overwrite disabled. The existing replacement
workflow is unchanged. This is separate from the posted receipt timeout
and does not certify the original iPhone Storage error is fixed.

A picked photo read has a separate wait limit before Storage starts.
On a local-file failure, Studio keeps the caption and the current
picture selection. The creator can try the same locally available copy
again or pick a JPEG. Bytes that arrive after the old read expired
cannot start an upload or create a post. Native file reads may not
stop immediately, so a timeout is not proof the underlying file was
missing. This does not enable any hosted feature or change replacement.

### Offline Studio publish-recovery evidence

Use an unused local receipt path outside a clean checkout. Take the full
40-character SHA from that checkout. Run the five isolated Studio cases:

```text
node scripts/pilot-regressions.mjs --group studioPublishRecoveryGate --keep-going --evidence /tmp/studio-recovery.ndjson --evidence-for <commit>
node scripts/summarize-pilot-evidence.mjs --require-revision <commit> --require-group studioPublishRecoveryGate /tmp/studio-recovery.ndjson
```

The group covers a local photo-read deadline, a missing Storage reply, a
missing publish reply, and edit recovery with and without an observed write.
The report exits **0** when every required case passed, **2** if any case is
missing, unfinished, interrupted or failed, and **1** for invalid evidence.
If a case needs a retest, run only that case with `--suite`, the same
`--evidence-for` SHA, and a new evidence file. Pass both files to the
summary. The newest start per required case controls the outcome; an older
pass won't hide a newer failure. Parallel or duplicate receipts cannot
make up for a case that never ran.

This is offline browser evidence only. The separate physical iPhone
upload retest and hosted Staging readiness checks do not pass by proxy.

When an edit write is held or a gateway reply fails, do not tell the
creator to submit it again before checking the latest saved version.
After the deadline the editor verifies the existing post and keeps
all edits in the local draft. If the server already saved the changes,
the creator can finish reviewing without another write. If not, they
can review and explicitly choose to save again. The browser cases use
synthetic lost replies and do not contact Staging.

The combined local rehearsal keeps one synthetic photo and post ID
through a stalled publish confirmation and a lost edit confirmation.
After synthetic moderation approval, a signed-out viewer finds that
same photo by its updated caption. The viewer does not see a store
link or owner controls, and the author does not upload the photo or
repeat either write. This does not simulate or certify live moderation.

On the combined candidate, use `studioEndToEndRecoveryGate` in both
commands above. This additionally makes the author-to-guest journey and
the held and failed edit receipts required. A prior simpler gate result
does not satisfy the combined candidate gate.
