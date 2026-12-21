# PENCHANT iPhone pilot (Expo Go, staging only)

This is an Expo Go device test, not TestFlight or a public launch. The iOS
JavaScript export does not produce an installable binary and does not prove
native behavior. Keep the production project and live app unchanged.

In Upload, you can search within the selected brand by product name, model,
or the printed UPC/EAN/GTIN digits. A barcode match is a candidate to review,
not an automatic tag. It can only find records already in PENCHANT's catalog.
Equivalent leading-zero formats follow the [GS1 GTIN guidance](https://support.gs1.org/support/solutions/articles/43000734355-what-is-the-required-format-of-gtin-in-gs1-edi-standards-).
This search does not scan or transmit a photo. Indexed brand suggestions can
match a name typed without its accents while keeping the canonical spelling.
On the web, arrows move through suggestions, Enter picks the highlighted
option, and Escape closes the suggestions without changing what you typed.
If enabled in the pilot, **Report upload problem privately** opens a separate
blank Ledger form after an upload error. It does not share the post draft.
The combined offline check is `node scripts/pilot-regressions.mjs
--group creatorControlsContinuity --keep-going`.

Local creator follow-through:
`node scripts/pilot-regressions.mjs --group creatorCatalogContinuity --keep-going`.
This checks slow catalog results, manual category fallback, barcode and
model matching, publish retry, and photo review with synthetic data only.

Offline creator rehearsal: `node scripts/pilot-regressions.mjs --group mobileCreatorRelease --keep-going`.
That checks the combined upload and recovery screens with synthetic browser data.
It is not a substitute for retrying the same photo on an actual phone.

The Staging badge on Feed, Sign In, and Upload can show the first 12
characters of the checkout printed in PowerShell when Expo was started.
If those characters differ from the test candidate, rescan the QR from
the correct Expo server. A badge marked “with local edits” is not an exact
candidate. Restart Expo after changing source before comparing again.

If a JPEG is larger than the Staging photo limit, the iPhone app can
try making a smaller copy on the device before uploading. The original
photo is not replaced. If conversion cannot produce a compatible copy,
the caption stays in the composer and you can choose another photo.

If a retest still fails before saving a post, keep the draft and follow the
[read-only Staging photo triage](staging-photo-upload-triage.md). The metadata
interpreter does not contact the backend, change permissions or confirm an upload.

## One offline photo-first rehearsal

From the exact checkout, run
`node scripts/pilot-regressions.mjs --group photoLedPilotRehearsal --keep-going`.
Add `--plan` to see the cases without starting a run. These isolated
fixtures verify rejected-photo recovery, posting and discovering a photo,
Caption editing, safe replacement confirmation, intentional Save after
sign-in, and private feedback. They strip inherited hosted settings and do
not confirm a real iPhone upload. Keep the original pilot and physical
retest instructions separate from this evidence.

## Replacement photo rehearsal

The replacement control stays off in the normal pilot. These checks use
loopback fixtures; they do not enable replacement, private preview, or photo
readback on a hosted project.

- Choosing a replacement is a local draft. Back offers to keep or discard it.
  **Save changes** saves text; **Save replacement photo** saves the picture.
- If the first acknowledgement is lost, **Check replacement photo** reads
  the current post without sending the photo again. Not finding the expected
  photo does not prove that the first request failed.
- A newly refreshed photo becomes the baseline for a later selection. If
  the post's photo then changes again, the earlier selection cannot overwrite it.

Run `node scripts/pilot-regressions.mjs --group creatorReplacementContinuity --keep-going`
to rehearse the normal and lost-acknowledgement paths, author review, and
viewer History offline. A physical iPhone retest is a separate step.

## Start the pilot on Windows

1. Use the candidate branch, Node.js 24 LTS (24.3 or newer on that release
   line), and an App Store version of Expo Go that supports SDK 58.
2. Have an approved, disposable PENCHANT Staging buyer account and a visible
   synthetic listing with a known test store link before starting. Use a
   listing the buyer does not own. Do not assume that an earlier test account
   or sample listing still exists. If either is missing, pause the device
   trial rather than using production data or changing staging permissions.
3. Connect the Windows PC and iPhone to the same trusted Wi-Fi. Install the
   repo dependencies from the PENCHANT checkout, then check the Expo CLI identity:

```powershell
git rev-parse --short HEAD
node --version
npm.cmd ci --no-audit --no-fund
npx.cmd expo whoami
```

   Use the `.cmd` commands in PowerShell; they do not require changing the
   PowerShell script execution policy. If signed out, run `npx.cmd expo login`.
   Sign in to Expo Go on the iPhone with
   the **same Expo account** before scanning. That account is separate from
   the PENCHANT Staging buyer account. See [Expo's iOS sign-in requirement](https://docs.expo.dev/get-started/start-developing/#open-the-app-on-your-device).

4. In the same PowerShell window, provide the **PENCHANT Staging publishable
   key** from the staging dashboard. Never use a server key or share
   credentials in chat:

```powershell
$env:PENCHANT_STAGING_PUBLIC_KEY = Read-Host "PENCHANT Staging publishable key"
npm.cmd run pilot:iphone -- --check
npm.cmd run pilot:iphone
```

   `--check` validates the installed SDK and local key configuration only. It
   does not verify the Expo login, iPhone network reachability, hosted staging
   key, or buyer sign-in. The launcher ignores repo dotenv files and leaves
   preview, replacement, and deletion off.

5. Scan the QR code with the iPhone and open it in Expo Go. On this candidate
   the launcher enables the new tagged Upload preview for that Expo session
   only. Check that photo and Caption are above the divider, there is no
   price field, and choosing a suggested brand limits Product to that brand.
   Choosing a product fills a known category. Brand, product, category, and
   the safe external link are optional; missing catalog records cannot stop
   a post. The bundled starter list is generated from the repository catalog
   (including its nested batches) by `node scripts/sync-upload-catalog-starter.mjs`.
   Check the generated lists with the same command and `--check`. It is not a worldwide
   catalog. A starter suggestion can fill the category even when the live
   record is unavailable, but only a live match links a product ID.
   Products can also be found by model number or a known catalog alias.
   Name, model, and alias lookups stay within the selected brand; one
   unavailable lookup does not discard the others' matches.
   Leave PowerShell
   running. If the QR code opens but the bundle never loads, check that both
   devices are on the same Wi-Fi and that the network permits devices to
   reach one another. Do not disable the firewall or expose the pilot on a
   public network. If Expo Go reports a login mismatch, compare its account
   with `npx.cmd expo whoami` before retrying.

## Device checks in order

Use the [buyer acceptance worksheet](iphone-buyer-acceptance.md) to record
the tested commit, device version, and pass/fail results.

- Cold start and sign in; background, reopen, and verify the session survives.
- Open the Feed and Search tabs. Find the synthetic listing, save it, check
  it under Profile → Saved after a restart, then unsave it.
- From that listing while signed out, tap Save. Sign in and check you return
  to the same listing without it being saved automatically. If the test
  account requires onboarding, finish that first and check the same return.
- Verify Open Link shows the expected test destination. On the candidate with
  the small-screen listing fix, also scroll down to reach Save on a small
  display or with larger text, and confirm Back returns to Search if opened
  there.
- In a separately authorized seller fixture run, choose a genuine iPhone HEIC.
  Confirm portrait/landscape orientation, then confirm staging receives a JPEG
  without GPS metadata. A browser rehearsal or iOS bundle alone does not prove
  the iPhone picker, converter, or metadata behavior.
- Private photo preview remains **off**. A placeholder while it is off is
  expected. Do not expose a bucket or substitute a public link to make a
  preview pass.

Report the device/iOS version and pass/fail for each check; never include
passwords, tokens, personal photos or private URLs in the report. Stop the
development server and clean up only the disposable accounts or assets created
for the test.

References: [Expo Go setup](https://docs.expo.dev/get-started/set-up-your-environment/?device=physical&mode=expo-go&platform=ios),
[Expo SDK compatibility](https://docs.expo.dev/versions/), and
[the iOS Expo Go App Store release](https://apps.apple.com/us/app/expo-go/id982107779).

## Candidate scope

- The web app remains a single-page export for compatibility with the existing
  static web test and hosting setup.
- This upgrade holds Supabase JS at the already-tested beta version. Upgrading
  client session-cleanup behavior is separate from moving the app's Expo SDK.
- The candidate does not enable account deletion or private listing photos on
  the server. Browser checks for protective behavior use fixtures only.
## Optional local caption backup

In a tagged iPhone or Android composer, **Save caption on this phone**
backs up only the text for the signed-in account. Reopen Upload on the
same phone and use **Restore saved caption** while the field is empty.
Select the photo again. The backup does not store the picture, a file path,
a product selection, or a source link, and nothing is sent to Staging by
saving or restoring it. Other accounts on the phone have separate backups.

Backups expire after 24 hours and are removed when next read. A confirmed
publish clears a matching backup; an interrupted publish leaves it alone.
**Remove saved caption** deletes it without clearing the current composer.
This is optional and does not back up or publish the entire post. The local
browser rehearsal uses only a fake same-tab store and synthetic data. It does
not verify real device keychain behavior.

### Offline tagged photo collection rehearsal

On a candidate that includes tagged photo navigation, run:

```sh
node scripts/pilot-regressions.mjs --group galleryPrivateCollectionRehearsal --keep-going
```

The browser fixtures check that keyboard navigation focuses the photo that opens and that a guest returns to that same gallery photo after signing
in, explicitly saves it, and adds only that photo to a private list on a short screen.
They also check that sign-in suppresses a photo from a blocked creator and that a
reload and retry during required taste setup preserves the bounded gallery destination.
The list name remains in that device's storage. These loopback checks do not verify
a physical iPhone, Staging, or production.
### Offline Studio photo preparation rehearsal

Run `node scripts/pilot-regressions.mjs --group studioPhotoPreparationRehearsal --keep-going`
against a candidate to check the following with isolated fixture data:

- A rejected JPEG can be made into a smaller browser copy without uploading it
  during preparation. Undo restores the original; only Publish sends the chosen copy.
- Where HEIC preparation is unsupported, the draft stays available for a
  deliberate new pick.
- A delayed file read must not start an upload later, and a delayed upload
  acknowledgement must not be shown as a confirmed post.

Run `node --experimental-strip-types --test scripts/test-staging-heic-upload.mjs`
to also drive the iPhone preparation boundary with synthetic bytes and a fake
converter. These tests do not exercise the physical iPhone converter or
connect to Staging or production.

### Connected creator and viewer rehearsal

`node scripts/pilot-regressions.mjs --group creatorPhotoToPrivateCollectionRehearsal --keep-going`
runs the same offline candidate through Studio photo recovery, keyboard gallery
navigation to a private collection, required setup recovery, and both possible
late upload responses across an account switch. These are isolated mock cases;
a passing result does not replace the real-device check or change the pinned pilot.

### Photo discovery and private feedback rehearsal

`node scripts/pilot-regressions.mjs --group photoDiscoveryAndPrivateFeedbackRehearsal --keep-going`
tests photo recovery, keyboard gallery-to-private-list discovery, and reporting a
failed optional link privately without retrying it automatically. It also checks
that sign-out closes an unsent feedback draft. The fixtures send only fabricated
feedback to a local test handler; this does not enable Ledger, verify an
external website, or validate a real iPhone. The original pinned retest remains separate.

### Rehearse catalog interruptions without losing the photo

The isolated `creatorPartialCatalogToPrivateSourceFeedback` case starts with a
partial brand lookup, keeps the creator’s photo and caption, then verifies
the creator can recover and deliberately tag the post. A separate synthetic
viewer later reports a failed optional link privately. The partial lookup is
not treated as a missing brand and no feedback is sent automatically. Run this
with `studioEditTagAfterPartialCatalog` to check the same fallback from Edit.
These are loopback rehearsals, not reachability checks against real indexes.
