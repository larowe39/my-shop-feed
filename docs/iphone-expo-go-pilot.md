# PENCHANT iPhone pilot (Expo Go, staging only)

This is an Expo Go device test, not TestFlight or a public launch. The iOS
JavaScript export does not produce an installable binary and does not prove
native behavior. Keep the production project and live app unchanged.

## Start the pilot on Windows

1. Use the candidate branch, Node.js 22.13 or newer (the candidate was checked
   on Node 24), and the App Store version of Expo Go that supports SDK 58.
2. Connect the Windows PC and iPhone to the same trusted Wi-Fi. Use the same
   Expo account on the CLI and Expo Go if it asks you to sign in. Don't paste
   Expo credentials or Supabase test credentials into chat.
3. In PowerShell at the repo root, supply the **PENCHANT Staging publishable
   key** from that project's dashboard, never a service-role or secret key:

```powershell
npm ci --no-audit --no-fund
$env:PENCHANT_STAGING_PUBLIC_KEY = Read-Host "PENCHANT Staging publishable key"
npm run pilot:iphone
```

To validate the setup without starting the server, run `npm run pilot:iphone -- --check`.
The launcher ignores repo dotenv files and leaves preview, replacement, and deletion off.

Scan the QR code with the iPhone and open it in Expo Go. Leave the terminal
running until the checks finish. Use an approved staging test account, not
a production account. The dashboard's publishable key identifies the project;
it isn't the user's password.

## Device checks in order

- Cold start and sign in; background, reopen, and verify the session survives.
- Open the Feed and Search tabs. Find the synthetic listing, save it, check
  it under Profile → Saved after a restart, then unsave it.
- From that listing while signed out, tap Save. Sign in and check you return
  to the same listing without it being saved automatically. If the test
  account requires onboarding, finish that first and check the same return.
- Verify Open Link shows the expected test destination.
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
