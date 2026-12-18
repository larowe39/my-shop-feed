# Release check: old sessions and photo links

**Scope:** isolated PENCHANT staging, disposable accounts, private synthetic
photos. Keep actual account deletion disabled. This note defines acceptance
criteria and records the hosted fixture check below. Do not log passwords, bearer tokens,
or signed URLs.

## What sign-out proves

Supabase sign-out clears the local session and revokes refresh tokens for the
affected sessions. Local and global sign-out have different scopes. A
previously issued access JWT may still pass signature and expiry checks until
it expires; inability to refresh is not proof that the JWT no longer grants
access. Deleting an Auth user alone does not guarantee immediate revocation.
[Sign-out](https://supabase.com/docs/guides/auth/signout) ·
[User sessions](https://supabase.com/docs/guides/auth/sessions) ·
[User management](https://supabase.com/docs/guides/auth/managing-user-data)

**Test using normal app actions:** Open two separate signed-in sessions of the
same fixture account and a third session for an unrelated fixture. For local
sign-out, verify the first clears its app state and the second still works.
For global sign-out, rely on a confirmed successful server response, then
verify both fixture sessions can no longer renew normally. Keep the third
session working. Record UI state, refresh result, and server-side authorization
result separately. A sign-in screen on one device is not sufficient evidence.

**Release gate:** For sensitive routes, validate the token and match verified
`sub` and `session_id` to an active server-side session belonging to that user.
Absence or an unavailable session check must deny access. Session-row presence
alone is not proof of configured inactivity limits or maximum lifetime. A
recent password check is separate from session validity and does not replace
it. Apply an account-level deletion-pending fence to all write paths (API, DB
policies, Storage policies, link issuance and background jobs), not just the
deletion button. Test normal requests from a second session as the fence is
set; a fresh session should not bypass it. Confirm an unrelated fixture keeps
working. Do not start irreversible cleanup until the fence is established.

## What a photo link proves

A private authenticated download requires authorization at the service; a
signed URL is a separate timed bearer capability. A signed URL's expiry,
CDN cache TTL, and browser/device cache lifetime are distinct. Smart CDN
may serve a cached signed response beyond token expiry. Supabase documents
that removing the object invalidates its CDN entries, but propagation is
not instantaneous; it does not erase copies already downloaded. A signed
upload capability also needs separate consideration: logging out or deleting
the user alone does not revoke it. Do not rotate project-wide signing keys
for this test. [Private downloads](https://supabase.com/docs/guides/storage/serving/downloads) ·
[Smart CDN](https://supabase.com/docs/guides/storage/cdn/smart-cdn) ·
[Signed upload lifecycle](https://supabase.com/kb/troubleshooting/storage-uploads-continue-via-signed-urls-after-account-deletion-6be764)

**Test synthetic photos only:** First confirm behavior of a private,
authenticated photo in a fresh signed-out browser context and separately
in the browser that viewed it before sign-out. Distinguish a locally cached
view from a new server response. For an approved disposable signed-link
fixture, record expiry and cache policy without recording the URL. Compare
previously viewed and never-viewed fixture links after expiration and after
approved Storage API removal, allowing for documented propagation. Keep a
separate unrelated control photo accessible. If the stage cannot issue signed
fixture links or reproduce the CDN configuration, mark those cases unverified.

**Release gate:** For links needing immediate revocation, keep the object
private and serve it through an authenticated app endpoint that rechecks
permissions, active session and deletion fence on every request. Return the
bytes rather than redirecting to a signed URL, and use `Cache-Control: private,
no-store` with no shared caching. Keep device copies out of durable caches
where practical and clear app-managed cached views on sign-out. For any
existing link or signed upload capability, stop issuing new links at the
fence, track outstanding expiry, and verify or wait out those capabilities
before reporting cleanup complete. Use the Storage API for object removal.
Never promise to revoke bytes a user already received.

## Observed in hosted staging, December 18, 2026

Two independent, normally authenticated clients used the same reserved staging
account. Global sign-out acknowledged success. The second client could no
longer look up its account or renew its session, but it still received its own
private test photo when requesting it normally with its existing session
state. This is not evidence of account deletion or immediate access revocation.

A short-lived signed link opened before sign-out still returned the synthetic
photo after sign-out. After the Storage API removed both source objects and
the owner listing was empty, the previously opened link still returned the
original fixture bytes on the immediate repeat check. The signed link that
had never been opened could not retrieve the removed fixture. This is
consistent with response caching, but the test did not determine which
intermediary served the repeat response or its cache lifetime. No tokens,
passwords, signed URLs, or real data are reproduced here. The private fixture
folder was confirmed empty. No production resource or setting was changed.

### Current app versus the private staging fixture

The current app's listing and profile upload paths use Storage public URLs and
set photo cache control to one hour. The hosted test used a separate private
fixture bucket, not that media path. Before launch, choose which photos
actually require a live permission check, and design an explicit migration
or separate delivery path for them. Do not silently privatize the public
bucket: feeds and existing image references may depend on it. Verify the
selected strategy with an active owner, a revoked session, an unrelated
viewer, and both already-issued and new links in staging.

In a separate check, both 15-second links stopped serving their images after
the expiry window, including the one that had opened successfully before
expiry. Both source images were still readable by the active test owner at
that point. That result verifies this fixture's short-link behavior, not an
immediate purge guarantee for other cache settings or clients.
