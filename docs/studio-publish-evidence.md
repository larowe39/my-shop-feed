# Studio Publish: what is verified and what still needs the phone

PENCHANT is for posting and discovering photos of things people own. A product
tag or outbound source link is optional; there is no in-app purchase.

## Test this first on the iPhone

Use the existing [photo-upload transport candidate](https://github.com/larowe39/my-shop-feed/commit/6f206b48b2309bef522efab4751a15305b0e4aa2)
and the [Expo Go staging setup](iphone-expo-go-pilot.md). The checkout must be
clean and at that commit; Node, a successful `pilot:iphone -- --check`, or a QR
opening is not evidence that Publish works. Keep production, private preview,
replacement, and account deletion unchanged for this retest.

1. If a draft still exists, copy its caption for safekeeping before restarting
   Expo. Use the same non-sensitive test photo that failed, if available.
2. Scan the fresh QR from the running Windows Expo session on the same Wi-Fi.
   Sign in to the authorized Staging test account and open Upload. Check the
   photo and caption. Leave optional tags and links blank for this transport
   check, so a second feature does not obscure the result.
3. Tap **Publish to Feed** once. On **Post saved**, check your posts for that
   exact photo and caption once. Count it as a verified phone upload only if
   both the receipt and the post are present; the receipt alone does not
   confirm public visibility.
4. On an unconfirmed receipt, check your posts before considering another
   attempt. On a storage refusal, keep the draft and record the exact sanitized
   message and stage, such as `photo upload, HTTP 400`. Do not paste keys,
   session tokens, signed URLs, personal images, or raw logs with identifiers.
   See [read-only staging triage](staging-photo-upload-triage.md); a 400 alone
   does not prove which setting, if any, is wrong.

If the phone is unavailable, record **not tested**. Do not replace this result
with an Expo export, mock upload, or browser rehearsal.

## Separate recovery candidates

These isolated browser tests and offline mobile bundles are evidence for the
listed code snapshots, not features enabled from the current phone QR.

| Candidate | What the isolated scenario verified |
| --- | --- |
| [Retired tag and discovery](https://github.com/larowe39/my-shop-feed/commit/67b2ab70eb6f1ef0607da8a061cd195ea36d61c4) | A creator removed the unavailable tag without uploading a new photo. The same post was discoverable by brand. |
| [Retired tag after editing](https://github.com/larowe39/my-shop-feed/commit/521cc043bdb66def7e3a42e33ea86edc8e5310e7) | Discarding a proposed tag kept the new caption, original photo and optional source link. |
| [Explicit publish unlock](https://github.com/larowe39/my-shop-feed/commit/13ccbe470aac04cc5d02069a41e1be8d77cdb740) | Cancelling left the draft locked. Unlocking did not send or upload anything; a separate Publish action was necessary. |
| [Recovery through returning viewer](https://github.com/larowe39/my-shop-feed/commit/77353f2256ecfc590554e4138a10af23841dc0dd) | One post and one caption edit survived lost replies. The viewer found the same photo, saved it across reload, and attempted to open precisely the original optional source. |
| [Private restart reminder](https://github.com/larowe39/my-shop-feed/commit/4d5d1cb6ac5a0665ad7fde6daac7180a17ddf973) | The original test account recovered only its unresolved reminder after reload. Neither draft contents nor a media locator were stored. Another account did not see it. |

A browser fixture controls the replies and test identities. An offline iOS or
Android export confirms code made it into a bundle, not that the device ran
it. A captured outbound open is an **attempt**, not proof the retailer
received traffic. Review the candidates separately before changing the
physical-pilot checkout.
