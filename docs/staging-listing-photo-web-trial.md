# PENCHANT staging web photo trial

Use this to verify **saving a replacement** and **displaying the saved photo**
separately. The database rollback trial and dashboard upload are useful
checks, but neither runs the seller's Edit screen. This rehearsal drives
the real Expo web app with disposable browser sessions and a generated
JPEG. All requests are intercepted locally. It does not enable any hosted
feature, upload to Supabase, or contact production.

## Run the browser rehearsal

From the beta checkout, with dependencies and Chromium installed:

```sh
PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT=1 \
PENCHANT_SMOKE_STAGING_LISTING_PHOTOS=1 \
npm run beta:smoke:web
```

Set `PENCHANT_CHROMIUM_PATH` only if Chromium isn't in Playwright's default
location. The combined check expects one successful save after an upload
failure, no wrong-owner edit, a stale-edit rejection, an unchanged title,
and a private preview whose decoded JPEG is the one just uploaded. It
simulates a preview outage after save, then asserts that retry and reload
both show the replacement without another save. Direct Storage reads and
unexpected browser origins fail the test.

## Hosted run, only after separately authorized

1. Verify the Supabase dashboard project is **PENCHANT Staging**
   (`vmyxehlsuxkgfebbbzmv`), not the production project. Check that the
   photo bucket is still private and the approved synthetic seller can sign
   in normally. Use an isolated browser profile. Do not reuse a real user's
   password, change fixture passwords, or send credentials in chat.
2. Pick an explicitly disposable older listing owned by that test seller.
   Verify no report or moderation row exists and no moderation worker is
   queued for the fixture. Capture its exact listing ID, old image locator,
   title, and price. For full privacy and stale-edit coverage use the
   approved second fixture and a second owner session. Never use a real
   listing.
3. Install the [fixture-only save RPC](staging-listing-photo-replacement.md)
   only if approved for the hosted trial. Use only the staging origin and
   the staging **publishable** key in a private local Expo web build; don't
   inherit production dotenv values. Set
   `EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT=1`.
   Enable `EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS=1` only after verifying the
   [private preview function](staging-private-listing-photos.md) is deployed
   and configured for the test. Don't publish the test build.
4. In the Edit screen choose one small metadata-free JPEG and save. Record
   **upload** (private JPEG received) and **save** (success message plus
   the expected locator and unchanged title/price after reload). Record
   **preview** separately: check it renders after reopen, or mark it
   *blocked* if the private function is not deployed. Never use direct
   public/signed links to make a preview pass.
5. In the second test session, try a stale save after the first session
   changes the photo: reopen notice, no overwrite. Verify an unauthenticated
   or different seller session cannot fetch a fresh preview and cannot edit
   the test seller's listing. For a revoked session, check a fresh request,
   not pixels already displayed on the original device.
6. Retire the trial using the scoped runbooks. Remove only the exact
   disposable listing and newly created trial assets via approved staging
   admin paths. Keep the original photo untouched; don't delete a bucket or
   SDK-created account. Verify the temporary RPC/test flags are off, test
   uploads are gone, and the bucket is still private.

Report upload, save, preview, privacy, and cleanup as separate results.
Native iPhone HEIC decoding/orientation/metadata requires a device and is
not a pass in this web trial.
