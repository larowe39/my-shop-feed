# Account deletion UI

The account deletion control is **off by default**. Do not set
`EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION=1` outside an authorized staging test until
the separate server deletion/retention implementation and identity prerequisites
are verified. The flag only controls UI visibility; the backend still decides
whether deletion is available and checks authorization.

When enabled, the signed-in viewer opens **Profile → Delete account**, reads
the permanent-deletion warning, types `DELETE`, and re-enters the current
account password. The app signs in again with the viewer’s existing email,
checks the returned user matches, and sends `POST /functions/v1/delete-account`
with the freshly issued access token and JSON `{ "confirmation": "DELETE" }`.
It never sends the password to the deletion endpoint.

The app reports deletion only after the endpoint confirms
HTTP 200 and `{ "deleted": true }` without an error. The endpoint must not return that
result after partial cleanup. If the result is missing, unexpected, or an
error, the app shows **Deletion not confirmed** and does not automatically
retry. After confirmation it signs out the current device. If only local
session cleanup fails, the on-screen retry signs out without sending another
deletion request.

## Isolated verification

```sh
node --test scripts/test-account-deletion-ui.mjs
npm run beta:smoke:web
PENCHANT_SMOKE_ACCOUNT_DELETION=off npm run beta:smoke:web
```

The first browser run explicitly enables the UI against the existing
loopback-only fake backend; it checks cancel, an incorrect password, an
unconfirmed response, and confirmed deletion with sign-out. The second run
omits the feature flag and checks both the profile and a direct route.
The fixture does not delete actual accounts, run server cleanup, or contact
production. It does not replace staging validation or device testing.
