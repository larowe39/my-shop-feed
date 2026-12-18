# Staging seller search in the Expo app

`node scripts/staging/seller-search-app-acceptance.mjs` prints the plan without starting network requests. Run the isolated existing browser smoke for offline coverage. Use `--staging` only after the staging RPC has been deployed, the independently approved disposable viewer has a confirmed login and no outstanding onboarding gate, and a separate synthetic accented-name seller has been prepared. No production or real users.

Supply these through the process environment without writing any credentials to a file, console or shell history:

- `PENCHANT_STAGING_URL`: exactly `https://vmyxehlsuxkgfebbbzmv.supabase.co`.
- `PENCHANT_STAGING_PUBLIC_KEY`: this stage's publishable key or legacy anon JWT; no elevated key.
- `PENCHANT_SEARCH_FIXTURE_EMAIL`: exactly `penchant-staging-search-viewer@example.com`.
- `PENCHANT_SEARCH_FIXTURE_PASSWORD`: that disposable viewer's secret.
- `PENCHANT_SEARCH_SELLER_ID`: the separate synthetic seller UUID.
- `PENCHANT_SEARCH_SELLER_NAME`: the exact accented synthetic display name.
- `PENCHANT_SEARCH_PLAIN_QUERY`: the expected normalized spelling in lowercase; e.g. `cafe noel` for `Café Noël`.
- `PENCHANT_SELLER_SEARCH_ACK`: exactly `DISPOSABLE-STAGING-READS`.
- Optional: `PENCHANT_CHROMIUM_PATH`: local Chromium binary.

Run `node scripts/staging/seller-search-app-acceptance.mjs --staging` from the checkout after installing repo dependencies. The runner exports an isolated Expo web build with accent seller search enabled and signs in through the ordinary app. It checks both inputs trigger the expected staging GET RPC, return HTTP 200 with the same synthetic seller ID and name, and render the seller. Browser page egress is limited to the temporary loopback app and allowlisted staging paths. Profile/analytics POSTs are intercepted locally; all other data writes are denied. Auth sign-in creates a disposable Auth session; browser state is discarded on exit, and the session may remain in staging until normal expiry. No result rows, cookies, or passwords are printed. This is not a native iPhone test or a write/production approval.

On a cloud machine that uses a configured HTTPS proxy, Node 24 can use it
for the allowlisted staging transport with `NODE_USE_ENV_PROXY=1`. The
runner never follows redirects or forwards browser cookies.

## Verified 2026-12-18

The staging RPC was installed with authenticated-only execution. A guest
request to the hosted RPC returned HTTP 401. In an isolated Expo web build
pointed at hosted staging, both plain and accented searches returned
HTTP 200, the same synthetic seller, and a visible seller result.
The two test accounts and the test seller profile were removed afterward;
the staging RPC remains installed. Production and native iPhone behavior
were not part of this run.
