# Integrated photo-pilot rehearsal

This candidate combines share links in an account-required app, recovery when
a shared photo was removed, Discover next-page behavior, and private
collection gestures. A local close-up review contract is independently
tested. It does not include a scanner.

Run these synthetic checks from a clean candidate revision:

```sh
node --test scripts/test-pilot-regressions.mjs scripts/test-share-public-post.mjs \
  scripts/test-local-photo-recognition.mjs scripts/test-local-photo-review-evidence.mjs
node scripts/pilot-regressions.mjs --group integratedPhotoPilotReleaseRehearsal \
  --evidence /tmp/penchant-integrated-photo-pilot.ndjson --evidence-for "$(git rev-parse HEAD)"
```

This is separate from the pinned buyer build. These tests do not deploy or
enable a preview. An iPhone must still verify vertical swipes, native
gestures and setup. Synthetic account, catalog and storage fixtures are not
evidence of hosted availability.

## Private feedback in the same candidate

`photoPilotPrivateFeedbackRehearsal` checks a signed-out return link, current
and unavailable shared photos, deliberate feedback in two separate sections,
account-switch dismissal, and keyboard and drag continuity. The offline
operator receipt counts Photo and Search separately without including
messages, IDs, search queries or page paths. Nothing is collected until a
signed-in person explicitly submits feedback.

## Feed and the rest of the photo pilot

The `photoFirstPilotCombinedRehearsal` gate adds the opt-in pinned Feed
wordmark with the account gate on, then checks the old Feed controls with the
flag off. It also covers the paged wall, a withdrawn link with private
feedback, device-local collections without Save, and touch Like. Verify the
exact receipt before attributing results to a release candidate. None of
these test flags turns a feature on in a hosted app.
