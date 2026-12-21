# Shared photos in an account-required app

A copied link for a verified public photo uses the existing sign-in route when
`EXPO_PUBLIC_PENCHANT_REQUIRE_APP_ACCOUNT=1`. It carries only the validated
photo ID. A signed-out recipient sees sign-in before any catalog request.
After signing in, the recipient is sent to that photo's normal detail route;
current visibility, moderation and seller blocks still apply. A signed-in
recipient uses the same link without entering a password again. Merely
opening the link does not Like, Save or open a store.

Guest-enabled builds keep their ordinary direct-photo URL. Both versions
still require explicit public/catalog approval and successful anonymous image
metadata verification before making the copy option available; unlisted or
private photos are not newly shareable. In particular a protected app's
routing policy is not a substitute for backend authorization.

Isolated checks:

```sh
node --test scripts/test-share-public-post.mjs
PENCHANT_SMOKE_ACCOUNT_SHARED_POST=1 node --test scripts/test-iphone-beta-web.mjs
PENCHANT_SMOKE_ACCOUNT_SHARED_POST=withdrawn node --test scripts/test-iphone-beta-web.mjs
PENCHANT_SMOKE_SHARE_PUBLIC_POST=1 node --test scripts/test-iphone-beta-web.mjs
```

These synthetic checks do not deploy or validate a hosted release.

For one repeatable, revision-bound check including signed-out Back/reload:

```sh
node scripts/pilot-regressions.mjs --group protectedPhotoShareRehearsal \
  --evidence /tmp/penchant-protected-photo-share.ndjson --evidence-for "$(git rev-parse HEAD)"
```
