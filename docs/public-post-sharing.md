# Share a PENCHANT photo

A PENCHANT share opens the original photo post, not an external store. It does
not send messages on anyone's behalf, change visibility, or record a store
click. The app shares only the PENCHANT post URL and its title; it never
includes a storage URL, credentials or a private media locator.

The affordance stays hidden unless `EXPO_PUBLIC_POST_SHARE_ORIGIN` is set to an
explicit approved HTTPS host. Before offering the link, the app freshly checks
the same post using public catalog credentials without the viewer's session.
No offer is made for hidden, blurred, pending, private, missing or unverified
photos. Currently only approved creator photos stored in the public product
bucket are eligible. The destination still applies its normal server access
rules, so sharing a link is not a promise of future access.

Before configuring a public host, verify the exact canonical origin, direct
guest routing, real server access and moderation, and the device share sheet.
The isolated `sharePublicPost` test never contacts its example domain. It proves
that the copied path opens the expected post in a fresh guest context, that
view-only sharing doesn't count as a store click, and that a failed guest
check does not produce a public link.
