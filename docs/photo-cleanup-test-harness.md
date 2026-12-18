# Synthetic photo cleanup test harness

This harness uses the existing Supabase Storage SDK against a loopback server.
It does **not** connect to hosted Staging or Production, read credentials,
upload real photos, delete account records, or run migrations.

```sh
node scripts/staging/photo-cleanup-test.mjs
node scripts/staging/photo-cleanup-test.mjs --loopback
node --test scripts/test-photo-cleanup-fixtures.mjs
```

The first command prints a read-only plan. After independently recording two
disposable user UUIDs, the exact paths can be printed without credentials or
network requests:

```sh
node scripts/staging/photo-cleanup-test.mjs --plan --owner-id=OWNER_UUID --control-id=CONTROL_UUID
```

The plan is pinned to `https://vmyxehlsuxkgfebbbzmv.supabase.co` and only the
private bucket `penchant-photo-cleanup-fixtures`. It expects the reserved
synthetic owner `penchant-staging-delete@example.com` and separate synthetic
control `penchant-staging-photo-control@example.com`. The only planned object
names are `<owner-uuid>/fixture-listed.png` and
`<owner-uuid>/fixture-orphan.png`, with the same names under the distinct
control UUID. An alternate bucket, different stage, or matching UUIDs must
not be used. The tool does not provision accounts or a bucket.

## What the loopback test proves

- The SDK sends bounded PNG uploads without upsert, collects a baseline, and
  sends **one** removal for the target’s two exact fixture paths.
- To return success, the target inventory must be empty, each target object
  must respond not found, and the control inventory and original bytes must
  be unchanged under the control identity.
- A 200 deletion response with partial removal, a failed verification read,
  or a missing control photo is not a passing result and does not trigger
  another removal.

The names model a listing photo and an orphan photo; the mock does not create
a listing association or prove storage ownership. It does not verify hosted
object policies, database references, cleanup of another storage location, or
account deletion. Hosted policy verification and any fixture uploads or
deletions are separate, explicitly authorized tasks. **No hosted mutation
command is implemented** by this tool. Do not apply its results to the
`product-images` bucket or to a real user.
