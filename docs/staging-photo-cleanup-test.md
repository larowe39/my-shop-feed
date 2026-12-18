# Staging photo cleanup test (synthetic assets only)

Do not deploy account deletion or enable the client deletion flag. This
test exercises a separate private bucket, not `product-images` or any
live user photos. It does not change Auth, listings, or any production settings.

## Authorize and install

1. Independently verify the Supabase dashboard and its SQL Editor are on project
   `vmyxehlsuxkgfebbbzmv`. SQL itself cannot verify the project. In the dashboard,
   verify `penchant-photo-cleanup-fixtures` is private, versioning is off,
   max size 4096 bytes, and allowed MIME types is only `image/png`.
2. Use confirmed disposable Auth users `penchant-staging-delete@example.com`
   and `penchant-staging-photo-control@example.com`. Neither account may contain
   real user data. Keep credentials out of screenshots, CLI arguments, logs and code.
3. Review `scripts/staging-photo-cleanup-policies.sql`; substitute
   `REPLACE_WITH_STAGING_ACK` with
   `PENCHANT-PHOTO-FIXTURES:vmyxehlsuxkgfebbbzmv` and set the distinct
   `REPLACE_WITH_OWNER_UUID` / `REPLACE_WITH_CONTROL_UUID` from verified Auth
   IDs. The two email addresses are fixed in SQL. Execute the transaction
   once only; an unexpected existing policy, wrong bucket state or unconfirmed
   identity must fail closed. Leave sharing off and never mint signed URLs.

## Verify in separate authenticated sessions

- Upload the provided one-pixel PNG files in
  `scripts/fixtures/staging-photo-cleanup/` via normal authenticated Storage
  API, with `upsert:false` and explicit `image/png`. Admin dashboard uploads
  and service-role uploads do not exercise normal ownership. Owner uploads
  `<owner-uuid>/fixture-listed.png` and `<owner-uuid>/fixture-orphan.png`;
  control uploads `<control-uuid>/fixture-listed.png` with the same listed
  PNG. Check the exact fixture names and the native `owner_id` before removals.
  The names stand in for referenced and unreferenced photos; no real listing
  or production photo is used or modified.
- Download each owner's own file and verify content against the supplied
  fixture (SHA256 or byte comparison). As the owner session, attempt read and
  remove of the control's same-basename path through the normal Storage API.
  Access must not expose bytes or remove the control file. Storage removal may
  report empty success when no row is visible; verify by re-downloading the
  control file as its owner, not by interpreting HTTP status alone.
- Remove only the owner's two exact fixture keys through Storage. Recheck that
  both are absent from owner list and direct private download, and the control
  object still downloads with its initial bytes. Retry one absent path: no
  object must reappear and control remains unchanged.
- To test interruption, start with fresh fixtures, remove just the listed
  fixture, then stop the test client before the orphan removal call. Verify
  exactly one owner fixture remains, control is intact, and a retry restricted
  to the same exact two owner keys reaches absence for both. This tests
  resumption, not atomic rollback across an object store; do not promise a
  deleted photo can be restored. A future real-deletion workflow must treat
  incomplete Storage cleanup as pending and not delete the Auth user yet.
- Leave the control fixture intact through assertions. With separate approval,
  remove it via its own session after testing and verify the bucket is empty.
  Keep restrictive policies while the bucket exists; dropping them first
  could expose it via unrelated policies. If asked to retire the setup,
  verify the exact empty staging bucket, remove it via supported Storage
  tools, then drop only the five `penchant_photo_fixture_*` policies.

## Local verification and limitations

Run `node --test scripts/test-staging-photo-cleanup-policy.mjs` after installing
the repo dependencies. The test uses disposable in-memory PGlite; no DB URL or
cloud credentials. It checks guarded install, own and anonymous access,
cross-owner isolation despite broad existing permissive policies, no UPDATE,
unrelated-bucket behavior, row rollback, idempotent removal and control
retention. Do not delete Storage metadata in SQL outside this disposable
fixture. It does not simulate Supabase Storage's protocol, underlying bytes,
retry mechanics, CDN behavior, signed URLs, or service/account cleanup.

## Hosted staging verification

On December 18, 2026, the two reserved disposable accounts uploaded only the
generated PNGs to the private, 4 KiB fixture bucket. Normal authenticated
Storage requests verified that an unrelated account could not read or remove a
control PNG, and an anonymous read was denied. The second cleanup run checked
the list immediately after the first removal, resumed with one already-missing
target, verified both target objects absent, and confirmed both control PNGs
were byte-for-byte unchanged. The control fixtures were then removed under
the control identity and both fixture prefixes were verified empty.

An earlier repeat read of the same URL returned a 200 after removal; its cause
was not established. The passing run checked the Storage list and used fresh,
cache-bypassing read requests. This does not certify revocation of cached
copies, previously-issued signed URLs, live account sessions, or the in-app
end-to-end deletion flow. No real photos, production resources, or app
account-deletion settings were changed.
