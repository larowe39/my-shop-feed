# Staging listing and photo writes

This is a manual, staging-only policy setup, not a production migration.
The SQL cannot identify its hosted project. Independently verify that SQL
Editor is open on PENCHANT Staging project `vmyxehlsuxkgfebbbzmv`. Use only the
two confirmed synthetic accounts pinned in the SQL. Do not apply to any
other project.

1. Confirm `product-images` is private, object versioning is off, and its
   maximum size is at most 5 MiB with exactly JPEG, PNG, WebP, HEIC, and HEIF.
2. Review `scripts/staging-seller-listing-writes.sql` and replace the
   staging acknowledgement placeholder with
   `PENCHANT-SELLER-LISTING-WRITES:vmyxehlsuxkgfebbbzmv`. Run the transaction
   once. Unexpected schema, permissions, or an already-present named policy
   should abort the transaction, not be overridden. Existing read grants and
   policies remain; app-client product write grants are replaced with the
   exact permit list. The managed Storage grants and other buckets are unchanged.
3. For each designated account, upload a disposable PNG with a normal signed-in
   session (no service role), `upsert:false`, and path
   `<caller UUID>/<13 digits>-<hex>.png`. Confirm a byte-identical authenticated
   download. Publish a synthetic listing with the current payload, then edit
   only its title/brand/category/price/store link. Confirm a separate synthetic
   session cannot edit the first listing and cannot read its photo through
   normal private download. No browser-seeding of real listings or assets.
4. Stop if the expected publish, own-row or own-object checks fail. Do not
   widen permissions, use signed URLs as a workaround, or make the bucket
   public. With an independently authorized fixture cleanup, use supported
   Storage tools and remove only named synthetic objects and listings.

A normal uploader currently stores a URL from `getPublicUrl`. For a private
bucket that is only a constructed URL and will not load the image or make it
available to a moderation service. These permissions test writes and private
authenticated retrieval, not app photo rendering, moderation processing, or
stale-session fencing. Storage SELECT for its own synthetic objects can enable
the owner's signed-link creation; this test does not create any. The separate
private-photo gateway and its fixture bucket are unchanged.

Local check: `node --test scripts/test-staging-seller-listing-writes.mjs`.
The disposable PGlite fixture tests SQL and row-level policy behavior, not the
hosted Storage or PostgREST wire behavior.

## Verified on hosted staging

On December 18, 2026, the five listing policies and five photo policies were
installed on PENCHANT Staging only. Both confirmed synthetic sessions
uploaded their own tiny generated PNG, downloaded byte-identical bytes via
authenticated Storage, and could not load the photo through the unsigned
public URL. Each session also created one synthetic listing and updated its
own listing through the usual authenticated data API. The two generated
photos and the two temporary listings were then removed; the designated
accounts, private bucket, and scoped permissions remain for repeat tests.

Owner scope and denial for unrelated roles were checked in the disposable
SQL test; the hosted check did not try to modify any other user's listing or
access any other user's photo. The real Expo client still needs private photo
rendering before a complete seller flow can pass. Nothing in production was
changed.
