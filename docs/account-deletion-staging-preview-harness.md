# Synthetic account deletion preview

This harness is **plan only by default**, and can never send the deletion
operation. It verifies the separate read-only preview contract, not account
erasure or permission to delete. No hosted execution is part of this change.

```sh
node scripts/staging/account-deletion-preview.mjs
node --test scripts/test-staging-deletion-preview.mjs
npm run beta:smoke:web
```

The HTTP tests replace the network with a loopback server. They verify the
stage guard, synthetic sign-in and fresh token flow, exact preview intent,
and that unmatched identity, an unexpected outcome, or uncertainty stops
the run without a retry. The Expo browser fixture independently tests the
real screen: an in-progress HTTP 202 must not count as deletion, and retrying
local sign-out after confirmed deletion must not send another deletion request.

## Future, separately authorized staging preview

Do not run against hosting until the designated owner authorizes the staging
preview and the deployed function has been verified to implement the exact
preview-only contract. The function has its own server-side gate
(`PENCHANT_STAGING_DELETION_PREVIEW=1`). Leave the app UI release flag off.
The only allowed target is `https://vmyxehlsuxkgfebbbzmv.supabase.co`, and the
only allowed login is the email-confirmed, disposable
`penchant-staging-delete@example.com` account with its known synthetic UUID.
Do not use a personal account, any production project, an admin key, or the
older general-purpose staging test account.

For the future approved preview, supply these values privately in the process
environment. The script does not load .env files or print raw auth/preview
responses. Do not put credentials in command history, source, or logs.

| Variable | Purpose |
| --- | --- |
| `PENCHANT_DELETION_PREVIEW_ONLY=1` | Explicitly acknowledge this is not a deletion run |
| `PENCHANT_STAGING_SUPABASE_URL` | The exact approved staging origin above |
| `PENCHANT_STAGING_SUPABASE_ANON_KEY` | Staging publishable key or matching legacy anon key |
| `PENCHANT_STAGING_DELETE_EMAIL` | The exact reserved synthetic address above |
| `PENCHANT_STAGING_DELETE_USER_ID` | Independently recorded UUID of that confirmed synthetic user |
| `PENCHANT_STAGING_DELETE_PASSWORD` | Its private password |

With those prerequisites and approval, the explicit command is
`node scripts/staging/account-deletion-preview.mjs --run-preview`.
It signs in as the synthetic account (the auth service may create a transient
session), then POSTs only `{ "confirmation": "DELETE", "mode": "preview" }`
to the pinned function. It does not follow redirects, submit a deletion
operation, modify product/account records, or attempt cleanup.

The only accepted result is HTTP 200 with `mode: "preview"`,
`deleted: false`, `ready: false`, the known blocking reasons, and a sanitized
inventory with `visible_only` or `unknown` counts. A visible count is limited
by that caller’s view. It cannot establish storage ownership, total
database references, session revocation, or safe deletion.

## Remaining destructive staging test (not implemented or authorized here)

Before any later disposable-account deletion test, finish the storage and
database inventories, decide what must be retained, and verify session/write
fencing and cleanup retry behavior in an isolated backend. Maintain a separate
untouched fixture to check that unrelated records survive. Then obtain
approval for the exact synthetic account and deployment; verify the account,
its expected deletable copies, and only explicitly documented retention
after the run. A staged preview, mock UI, or missing sign-in does not prove
that associated data was removed.
