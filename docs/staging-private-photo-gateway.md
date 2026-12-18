# Staging private fixture photo gateway

This isolated proof does not change PENCHANT feed/profile photos, delete
accounts, or enable any production behavior. It is disabled unless the server
is on `vmyxehlsuxkgfebbbzmv.supabase.co` and explicitly configured. Deploy
only in the separately approved staging project, after the private
`penchant-private-photo-gateway-fixtures` bucket and restrictive policies
deny direct client reads/writes and signing. Do not reuse an app bucket.
Only the two exact PNGs seeded under the verified synthetic user's UUID are
in scope; no real photos. Use a trusted staging operator to seed fixtures;
never expose a service key or place it in an Expo variable, logs, or CLI output.

## Contract and configuration

Set server-only `PENCHANT_STAGING_PRIVATE_PHOTO_GATEWAY=1` and
`PENCHANT_STAGING_PRIVATE_PHOTO_USER_ID` to the confirmed Auth UUID for
`penchant-staging-delete@example.com`. The gateway uses managed Supabase
URL, anon and service-role environment values. Without this setup it returns
503. Leave normal Edge JWT verification in place if the project's
gateway configuration supports its signing keys; the function still
performs its own online Auth check.

An approved native or staging verification client may use
`GET /functions/v1/private-fixture-photo?photo=fixture-listed.png` or
`?photo=fixture-orphan.png` with the current fixture session's bearer token.
There is no target user parameter, URL parameter, listing, cross-origin
browser support, redirect, or signed URL. A successful response is raw bounded
PNG with `Cache-Control: private, no-store`. No bytes are returned on denial
or error. The service credential is used only for the exact authenticated
Storage GET; the live Auth gate uses the anon key and caller token, independently
before and after the Storage read. Logout after the final Auth check is not
atomic with delivery. Bytes already delivered cannot be recalled.

## Verification and acceptance

Run `node --test scripts/test-private-fixture-photo.mjs` for local mock coverage.
This is not evidence of a deployed Deno/Edge or Storage test. Before admitting
this gateway to a hosted test, verify all of these on authorized synthetic
fixtures, without printing tokens, response bytes, or signed URLs:

- Active signed-in fixture session gets only expected PNG bytes and private,
  no-store. Compare a local fixture hash; verify no redirect or signed link.
- A separate normal fixture cannot read these objects; direct Storage reads
  and link creation are denied even for the designated client. The old
  signed-out session must get no bytes from the gateway after normal global
  logout. New sign-in of the designated fixture should work.
- If the deployed project's live Auth gate does not reject a revoked session,
  do not enable this endpoint. Require a private server-side active-session
  check against the verified session and user rather than treating JWT
  validity as proof of an active session. This proof is not a general
  account-deletion fence or a guarantee of immediate cache invalidation.

### Hosted staging checkpoint

The separate private 4 KiB PNG fixture bucket and both restrictive Storage
policies were applied and verified, with one generated 1 × 1 test PNG. A
normal anonymous request and a signed-in fixture request were denied direct
reads; the signed-in fixture also could not create a Storage signed URL. The
existing app media and other staging bucket were not changed.

The gateway handler was also exercised locally against **live staging Auth**
with mocked server-side Storage. A confirmed sign-in got the expected PNG
and a non-cacheable response. After global sign-out the other signed-in client
was denied before the gateway read Storage; a fresh sign-in worked. This
validates the session guard against live Auth, not the deployed Edge runtime.

The Supabase editor did not register the staged function after deployment
attempts; its function inventory stayed empty and its URL returned
`NOT_FOUND`. The server enable switch was put back to `0`. The private
fixture is intentionally unavailable to direct clients until an approved
staging deployment passes both the active and signed-out checks. Do not
change a public media policy or expose the service credential to work around
this. No Google or Apple accounts, production resources, or account deletion
settings were changed.
