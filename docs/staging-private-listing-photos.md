# Private listing photo previews in PENCHANT staging

The staging `product-images` bucket stays private. The existing listing
image URL is used only to identify its object: the app doesn't fetch that
public Storage URL. It asks `private-listing-photo` for bytes for the
signed-in owner's own listing instead. The response is private and
uncached. Other viewers see a placeholder. Ordinary external/public
listing images are unchanged. PNG, JPEG and WebP are supported by this
preview. New HEIC/HEIF selections in the staging iPhone app now use
Expo ImageManipulator to make a bounded JPEG on the device before upload.
The private gateway still serves JPEG, PNG and WebP only. The app removes
its generated cache copy after reading it and never uploads the raw HEIC
if conversion fails. A browser asks for a JPEG or PNG copy rather than
attempting a conversion it cannot guarantee. Existing HEIC/HEIF listings
still show a placeholder; this does not migrate existing files or give
edit permission to replace their photo.

On the owner’s detail screen, a connection error, timeout, or potentially
temporary gateway error can be retried manually up to twice per visit.
There is no automatic retry. Access denials, missing photos, rate limits
and invalid successful responses stay on the placeholder. Retry uses the
same private gateway and the active session, never a public fallback.
There is no change to uploads, moderation, account deletion, or production.

This feature requires both an explicit Expo client flag and a server
flag, the **PENCHANT Staging** project
`vmyxehlsuxkgfebbbzmv`, and one of the two approved synthetic accounts.
The function checks the caller's Auth session before and after reading
through existing Storage ownership rules, with the caller's JWT. No
service-role credential or signed download URL is used. Signing out or
switching accounts drops the rendered image; already delivered bytes
cannot be recalled. The endpoint is not a substitute for separate
revocation enforcement on direct Storage paths.

## Pre-deployment checks

```sh
node --test scripts/test-private-listing-photo.mjs scripts/test-staging-listing-photo-retry.mjs scripts/test-staging-heic-upload.mjs
PENCHANT_SMOKE_STAGING_LISTING_PHOTOS=1 npm run beta:smoke:web
npm run beta:smoke:web
```

The staging-specific browser test routes the staging hostname to a
loopback fixture. It exercises actual Expo web rendering without
contacting any Supabase project, including recovery from HTTP 503,
the retry cap, denied and missing photo responses, and rejection of
bytes that do not have a real `no-store` directive.

## Staging acceptance after authorized CLI login

The Windows CLI verified registration of `private-listing-photo` on
December 18, 2026 without enabling preview. Don't redeploy just to begin
a test if the reviewed deployment is already present. The normal
`pilot:iphone` launcher strips client preview flags by design; setting
that flag before the regular launch will not enable preview. Use a
separately reviewed Staging-only launch for an approved photo trial.

1. On a trusted computer, sign into the CLI with `supabase login`. Use
   [PENCHANT Staging](https://supabase.com/dashboard/project/vmyxehlsuxkgfebbbzmv)
   only. Check the exact project ref before touching any flags. Never put
   tokens or passwords in chat, source files, or command-line arguments.
2. Deploy only `private-listing-photo` from the reviewed beta commit:
   `supabase functions deploy private-listing-photo --remote=vmyxehlsuxkgfebbbzmv --use-api --yes`.
   Verify the function exists and returns no photo while the server flag
   is unset. No production deploys or changes to gateway settings elsewhere.
3. Enable `PENCHANT_STAGING_LISTING_PHOTOS=1` for the staging function.
   Build Expo against the exact staging URL and its publishable key with
   `EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS=1`. Leave both flags unset in
   production. A client-only flag cannot give access.
4. Using a synthetic PNG listing, open its feed card and detail page as its
   owner. Confirm image bytes decode, the response is `private, no-store`,
   and no request goes to a public or signed Storage URL.
5. Confirm the second fixture user and a signed-out viewer cannot load
   the first owner's photo. Sign the owner out globally. A new preview
   request using the old session must yield no bytes; a fresh owner
   session should render the same photo. Remove only the temporary test
   listing and photo. Verify again on iPhone before declaring native
   support tested. If any denial fails, set the staging function flag
   back to 0 and stop.

Hosted and iPhone verification are separate from local tests. The
registered function and fixture browser passes are not proof that a live
owner can view a private photo or that the native HEIC path works.


## Before declaring iPhone HEIC support verified

Use a new native beta build that includes Expo ImageManipulator and
FileSystem. On a physical iPhone, select an actual orientation-tagged
HEIC photo with known test metadata and verify the preview orientation,
dimensions, and JPEG size; verify the uploaded derivative does not
retain any test location metadata. Check the normal camera/JPEG path,
and that an upload retry doesn't duplicate listings or use the original
HEIC bytes. Verify owner preview in iPhone and web, and denial for the
other fixture and guests. A Linux iOS bundle export and injected encoder
unit tests do not prove native conversion or rendering.
