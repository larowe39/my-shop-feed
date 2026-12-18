# Private gateway photo fixture policy

The only intended hosted target is the independently verified staging project
`vmyxehlsuxkgfebbbzmv`. The dedicated bucket is
`penchant-private-photo-gateway-fixtures`. This is not the older
`penchant-photo-cleanup-fixtures` workflow, and does not change production,
`product-images`, or any existing object paths.

## Separate, authorized staging setup

1. In the verified staging project, create the exact new bucket **private**,
   only `image/png`, with a limit of at most 4 KiB. Leave it **empty**.
2. Independently record the UUID of the confirmed disposable
   `penchant-staging-delete@example.com` account. In a copy of
   [the one-time staging SQL](../scripts/staging-private-photo-gateway-policies.sql),
   replace the staging acknowledgement with
   `PENCHANT-PRIVATE-PHOTO-GATEWAY:vmyxehlsuxkgfebbbzmv` and the owner
   placeholder with that UUID. Run only after explicit staging approval.
   The acknowledgement is not a remote project identity check. The SQL
   requires an empty isolated bucket, confirmed synthetic identity, and
   already-enabled Storage RLS; it installs restrictive policies only.
3. Only after policies are in place, the trusted staging seeder may upload
   the approved PNG fixtures to `<owner-uuid>/fixture-listed.png` and/or
   `<owner-uuid>/fixture-orphan.png`. A client should not be granted upload
   or other Storage object/bucket access for this fixture. The gateway uses a
   server-only Storage reader and the caller only receives the approved PNG
   bytes after a live active Auth check. It does not issue signed links.

The new bucket disables **direct** listing, download, signed-link creation,
and mutation for anonymous and authenticated clients, including the intended
active fixture caller. The restrictive policies also prevent a client from
making this bucket public via an unrelated permissive policy. A credential
that bypasses RLS must stay server-side, limited in gateway code to the exact
validated staging bucket/path. Do not reuse this seeder for your live app.

[Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
explains that an already-issued signed URL can keep working until it expires.
The new bucket starts empty and never signs a URL. These policies do not revoke
old URLs for other buckets, nor can they recall images already downloaded.
Do not relax the new restrictions while fixture photos remain in the bucket.

## Verified locally

```sh
node --test scripts/test-staging-private-photo-gateway-policy.mjs
```

The SQL executes in disposable PGlite with an unrelated permissive policy to
verify that the new fixture still denies direct reads and mutations and the
legacy fixture owner can still read. The loopback contract uses the actual
Supabase Storage SDK for direct download/signing attempts, backed by those
local row checks. A mocked gateway guard rejects anonymous/retired sessions
before the trusted read, while the active synthetic session can receive the
known PNG with no-store response headers.

This does not contact hosted Storage or real Auth, verify an actual signature,
or test production access. Hosted checks and the actual gateway-auth path must
be verified separately before any release claim.
