# PENCHANT iOS signing and build handoff

These files prepare two **iOS-only** EAS profiles. Nothing here registers a
bundle ID, changes an Expo project, creates Apple credentials, triggers a
cloud build, uploads to TestFlight, or changes the production backend.

| Profile | Output, if run later | Distribution |
| --- | --- | --- |
| `ios-simulator` | Unsigned archive for an iOS Simulator on a Mac | EAS internal; not an iPhone installer |
| `ios-testflight` | Signed iPhone archive suitable for a later upload | Store build only; no automatic submission |

## Offline checks you can run now

```sh
npm ci
node --test scripts/test-ios-build-config.cjs
npm run beta:smoke:web
```

The first test uses fictitious values to exercise both profiles and rejects
mismatched identities, backend URLs and server credentials. The web test uses
its own local fake backend; see [the smoke test runbook](./iphone-beta-smoke.md)
for Chromium setup and the steps to repeat on iPhone. None of these commands
require Expo or Apple credentials. An Expo export or native prebuild is not
proof of device installation, signing, or submission.

## Before anyone starts a cloud build

1. Verify whether PENCHANT already has a suitable Expo/EAS project, Apple
   team/app record, approved iOS bundle ID and a non-production Supabase
   project. Obtain owner approval before requesting or creating any missing
   account, enabling charges, registering an identifier, or starting a cloud
   build. A simulator build does not need Apple signing. A device archive
   needs the correct Apple Developer team and approved signing credentials.
2. Confirm the staging project's ref, client key, schema, and test account
   in the Supabase dashboard. Use a separate staging account and data. The
   guard checks the supplied URL against the designated project ref; it
   **cannot independently tell whether that ref belongs to production**.
3. For an approved build, set the following values in the local build shell
   and in the existing Expo project's **preview** environment, if authorized.
   The Expo CLI must be able to evaluate the config locally before it can
   resolve the project's cloud environment. Do not put these in tracked
   files, and never supply a secret or service-role key.

| Variable | Approved value |
| --- | --- |
| `PENCHANT_IOS_BETA_EAS_PROJECT_ID` | UUID of the verified Expo project |
| `PENCHANT_IOS_BETA_BUNDLE_IDENTIFIER` | Owner-approved preregistered Apple bundle ID (or the intended ID for a simulator-only build) |
| `PENCHANT_IOS_BETA_BUILD_NUMBER` | An unused positive integer up to 9999 for this app version; increase for each new store upload |
| `PENCHANT_IOS_BETA_STAGING_SUPABASE_REF` | Exact ref of the verified non-production Supabase project |
| `EXPO_PUBLIC_SUPABASE_URL` | That project's HTTPS URL on `supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Its publishable key, or a matching legacy `anon` key; public client key only |

Locally, after those values are set, validate with
`EXPO_NO_DOTENV=1 PENCHANT_IOS_BETA_MODE=testflight npx expo config --type public`.
Check that the bundle ID, build number, and Expo project ID match what was
approved. `.easignore` excludes all dotenv files and local signing
credentials from the EAS upload. Do not copy the checkout's legacy `.env`
into the environment.

## Only after owner approval

- Use the approved simulator or store profile with an explicit
  `--platform ios`. For the eventual signed build, the command is
  `eas build --platform ios --profile ios-testflight`. Do **not** use
  `--auto-submit`. If EAS asks to create or replace an Expo project,
  identifier, certificate, or profile, stop rather than approving it blindly.
- Check the resulting artifact and run the [iPhone smoke test](./iphone-beta-smoke.md)
  against staging. A TestFlight upload or tester invitation is a separate
  action, requiring a separate approval. Keep production credentials,
  migrations, and deployments out of the beta workflow.
