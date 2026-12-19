# iPhone buyer release candidate

This candidate is for the **staging-only Expo Go buyer pilot**. It is not a
TestFlight build or a public release. Do not open up Staging permissions or
switch to production to clear a failed check.

| Evidence | Scope |
| --- | --- |
| Buyer browser gate | Local synthetic checks for sign-in, Feed, Save, reload hydration, opening the store, required setup, Undo, and Search return. |
| Native export | The SDK 58 iOS bundle can compile offline. Export is not a device test and is not an installable binary. |
| Last physical iPhone pass | `e6e7938758f7fd045e125b406fa4bb36748b18ec`. The approved Staging buyer signed in, saved the fixture, restarted, checked Saved, removed and restored the item, and opened the link. |
| Physical pass for this branch | **Not run.** The older result does not certify this checkout. |

```sh
node scripts/verify-iphone-buyer-candidate.mjs --plan
node scripts/verify-iphone-buyer-candidate.mjs
```

The Saved test waits for confirmed Undo before checking the fixture store.
An optimistic tile reappearing is not counted as durable evidence.

**First remaining gate:** check out this exact candidate on Windows, run the
[staging-only setup](iphone-expo-go-pilot.md), and prove its QR opens the
app on a real iPhone using the matching Expo account and approved test
shopper. Then run the core actions in the
[acceptance worksheet](iphone-buyer-acceptance.md). A successful local
`--check` does not validate the live key, network reachability, or login.
If cold launch or sign-in fails, record the first screen and exact error
before considering any permissions or deployment change.
