# Seller blocks

A signed-in viewer can use **Block seller** on another seller’s profile.
The viewer’s **Profile → Blocked sellers** links back to that seller’s profile
so they can choose **Unblock seller** even after the listings disappear.
Blocking leaves the viewer’s saved products and existing follows intact.
Unblocking makes a previously saved product visible again if it still exists.

The app filters seller listings by the signed-in viewer in Home/Following,
Search, product details, Saved, category/brand listings that use the shared
product list, and the seller storefront. Seller names can still appear in
social lists and profile routes. Signed-out users can still browse public
listings. This is a viewer-facing visibility preference, not a ban, a change
to product read permissions, or a guarantee that the seller cannot see the viewer.
The seller’s account and public listing records remain accessible through the
existing public interfaces.

While a viewer’s block list loads, or if reading it fails, the app does
not render other sellers’ listings until the check succeeds. The affected
screens explain how to retry. The viewer’s own products and unowned content
remain eligible. A failed write does not tell the viewer the seller is blocked.

**Staging gate:** Apply the new `20261218000100_add_seller_blocks.sql` migration
to an authorized non-production database before testing this build with
live data. The app intentionally does not fall back to an empty block list
if the table is missing. The offline browser fixture checks normal product
visibility and authenticated report/block requests but does not run Postgres
policies or verify a real backend or physical iPhone. No production migration
is part of this work.
