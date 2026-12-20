# Staging fixture photo replacement

This is an optional manual SQL preparation, not a migration or authorization
to deploy. Independently verify the exact staging project and confirmed
synthetic users; substitute the staging acknowledgement in
`scripts/staging/replace-staging-listing-photo.sql` only after review. The SQL
never makes the bucket public. The stored path is the existing app locator,
not a public or signed URL. The existing private preview gateway still
authorizes and verifies the bytes.

Use the normal synthetic owner session to upload a new JPG/PNG/WebP object
(without overwrite) before requesting replacement. Send its relative key,
listing UUID, and the last observed `image_url` (including null). A successful
response is one row with `id` and `image_url`; `40001` means reload due to a
stale expected URL; `42501` means replacement unavailable. A lost response is
not proof that no update happened: reload the listing before proceeding.
No object, report, account, moderation row or non-photo field is changed.
Upload and listing update are separate services: an unlinked upload can
remain on failure. Do not auto-delete it or the old photo.

The RPC checks the live Auth session row, matching subject and confirmed
fixture account, JWT expiry, and session time-box marker when present. Ensure
the trial project uses the expected session settings; this is not a
general implementation of Supabase's inactivity or single-session policies.
[Supabase session semantics](https://supabase.com/docs/guides/auth/sessions)

The trial refuses **all** listings with a moderation row or report. The
transaction locks those tables for the brief check/update so an existing
approval cannot carry across concurrently. Before running any hosted trial,
keep existing asynchronous moderation writers disabled or idle for the
trial fixtures. A queued job that later writes by listing ID without
verifying the current image could otherwise attach an old verdict after
this transaction. That broader workflow needs image-bound results before
publication. The Storage check validates trusted object metadata and does
not inspect image bytes. It is not a production cleanup or moderation flow.

Run `node --test scripts/test-staging-replace-listing-photo.mjs` for the
disposable SQL tests. These do not prove hosted PostgREST roles, Storage
metadata or Auth-schema compatibility; inspect those in authorized staging
before installing. To retire an approved trial, first disable the client
feature, then drop only
`public.replace_staging_listing_photo(uuid,text,text)` with no cascade in
the verified stage. No table ACLs require restoration.

## Beta app and local checks

The Edit screen has a separate **Replace listing photo** section when
`EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT=1`, the app targets the
exact PENCHANT Staging project, and the viewer owns an approved fixture
listing. The default build leaves it off. The section uploads to private
storage and then calls the replacement RPC. Saving a photo doesn't save
text edits, and the app doesn't remove the old file. A concurrent photo
change or uncertain result requires reopening the listing before retrying.
A picker's HEIC selection follows the same iPhone JPEG path as new
staging listings. Physical iPhone testing is still separate.

```sh
node --test scripts/test-staging-replace-listing-photo.mjs scripts/test-staging-photo-replacement-client.mjs
PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT=1 npm run beta:smoke:web
```

The browser fixture verifies an owner can keep the draft after failed upload,
save the selected replacement, keep separate text edits, and cannot
overwrite a photo changed by a different session. The mocked staging
origin never reaches a live service. A hosted test requires separate
approval and a synthetic, unmoderated/unreported fixture while the
moderation writer is idle. Keep the bucket private and leave the production
flag unset.

If the replacement write reply has not arrived after eight seconds, it
is unconfirmed, not failed. **Check replacement photo** can verify the
existing owner and exact uploaded photo without recording another save.
An early read of the old photo still leaves the original attempt
unconfirmed. Unsaved post text remains local. The offline
`mockTaggedReplacementHeldReceipt` case holds the original response until
after reconciliation; retrying or reopening the private preview does not
resubmit the replacement. No hosted flag changes are included.
