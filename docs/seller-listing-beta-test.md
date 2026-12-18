# Seller listing regression (offline beta)

The seller upload form validates photo selection, title, brand, category,
price, and store URL before it uploads anything. Store URLs use the shared
HTTP(S) link parser. A price may be omitted; the app does not strip arbitrary
text or turn a negative price into a positive one.

A synchronous submit guard prevents overlapping presses. A failed photo upload
keeps the form. If the database explicitly rejects a listing insert, another
attempt with the same selected photo and signed-in owner reuses the confirmed
upload. This is in-memory draft recovery, not background retry, permanent
draft storage, or photo deletion. If the app cannot confirm whether the insert
committed, it tells the seller to check their profile before trying again.
A confirmed listing does not become a reported failure just because the feed
refresh or moderation request fails.

Check form validation with `node --test scripts/test-listing-draft.mjs`.
`npm run beta:smoke:web` runs the actual Expo web screen with synthetic
Auth, Storage, database, and moderation responses. The ordinary browser
flow verifies required fields, real file selection, repeated presses,
one failed upload, a rejected insert with photo reuse, and successful
publication. No hosted photos or products are used. iPhone camera/library
behavior and real hosted seller write permissions are still separate checks.

## Editing an existing listing

The same price and store-link checks run when a seller edits an existing
listing; they don't have to supply a replacement photo. The editor keeps the
unsaved draft if a feed refresh updates the same product or if a normal save
fails. It waits for a confirmed update, and repeat presses during a pending
request do not send additional updates. It only sends title, brand, category,
price, and store URL, filtered by the listing ID and signed-in owner.

The Expo web fixture checks prefilled fields, rejects invalid input without an
update, simulates a save error followed by one committed retry, and checks
saved fields after reloading. A different seller's listing has no ordinary
edit action or editable form. This exercises app behavior with an isolated
backend fixture; it does not certify a hosted database's authorization
policies or an iPhone build.
