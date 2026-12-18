# Post-deploy private photo acceptance (staging only)

`node scripts/staging/private-photo-acceptance.mjs` is plan-only. For offline regression use
`node --test scripts/test-staging-private-photo-acceptance.mjs`. These tests run the real Edge
handler with synthetic Auth and Storage responses; they do not prove hosted Auth revocation.

A separately authorized staging operator may use `--staging` only after the gateway and
private fixture policies are deployed and the exact listed synthetic PNG is seeded.
Verify this is the disposable account and **no other fixture activity is in progress**:
the check intentionally revokes **all** sessions for the synthetic account. Do not use an
app user's email/password, production configuration, or admin/service-role key.

Provide in the process environment without pasting secret values into commands or logs:

- `PENCHANT_STAGING_URL`: exactly `https://vmyxehlsuxkgfebbbzmv.supabase.co`.
- `PENCHANT_STAGING_PHOTO_FIXTURE_ID`: the verified UUID for the runner’s registered
  confirmed `penchant-staging-delete@example.com` user.
- `PENCHANT_STAGING_PUBLIC_KEY`: the staging publishable key or staging legacy anon JWT.
- `PENCHANT_STAGING_PHOTO_FIXTURE_PASSWORD`: the disposable account password.
- `PENCHANT_PHOTO_GLOBAL_SIGNOUT_ACK`: exactly `REVOKE-DISPOSABLE-FIXTURE-SESSIONS`.

Run `node scripts/staging/private-photo-acceptance.mjs --staging`. The runner signs in twice
with the confirmed fixture identity; checks each session gets the same bounded PNG with
`private, no-store`; signs out the fixture globally; requires the other previously valid
session to get HTTP 401; and checks a fresh sign-in reads the original bytes. Transient
sessions are cleaned up and the result cannot pass if logout cleanup is unconfirmed.
No images, tokens, or passwords are printed or persisted. No Storage objects, application
records, or account are created, edited or deleted. Auth sign-ins and sign-outs do change
the disposable account’s session state. If hosted GoTrue does not actually retire the second
session immediately, the check fails rather than waiting for token expiry or claiming success.
