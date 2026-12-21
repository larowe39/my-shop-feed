# Check the two kinds of offline proof together

Use the exact candidate checkout to review its local browser receipts and one
paired iOS/Android source-map receipt. This is an offline review gate, **not**
a real phone or hosted Staging check. It does not read the app backend.

For the Staging photo-upload details walkthrough, use the receipts generated
with the same clean checkout and choose their actual paths:

```powershell
$rev = git rev-parse HEAD
node .\scripts\check-offline-pilot-candidate.mjs --revision $rev --native-receipt $nativeReceipt --browser-receipt $browserReceipt --native-source "app/(tabs)/upload.tsx" --require-suite stageBrowserHeicDraftRecovery
```

Repeat `--browser-receipt`, `--native-source` and `--require-suite` for
more required evidence. The newest recorded attempt for each required
browser suite must be complete and passing. The native receipt must belong
to that same revision and Git tree, cover every named source, and contain
both platform exports. Missing required evidence returns a nonpassing
report; malformed or mismatched inputs produce no report.

Do not share raw receipts as proof of a deployment. For an iPhone result,
record that separate device retest with its candidate and environment.


For a photo-gesture pilot specifically, use `--photo-gestures-fixture` with
`scripts/check-native-pilot.mjs` and pass `--require-native-photo-gestures`
to this review tool. This records that the enabled branches were compiled
into both offline bundles. The flag is confined to the synthetic loopback
export and does not enable any deployed flags or test a physical gesture.
