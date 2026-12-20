# PENCHANT outbound traffic evidence

PENCHANT is where people post photos of things they own and others discover
them. No purchase is completed here. The destination site is responsible
for its products, checkout, and order outcomes.

## What the present event can prove

The existing `shop_click` event in Feed and listing detail is a **signed-in
outbound attempt**. The button validates the destination, records intent,
then calls the OS/browser to open the link. A failed open can be retried;
a short same-link guard avoids an immediate accidental double-open. An
accepted device launch still does not prove that the retailer page loaded.
Signed-out traffic is not included in this event and can still open links.
A sign-in change between the press and analytics write must not attribute
an older attempt to the new account. Missing analytics events never block
navigation. The isolated outbound-intent check distinguishes one failed
open and a successful retry (two signed-in attempts, only one external page
opened); a duplicate activation does not inflate that check.

The current offline cross-account regression checks that a viewer opens the
same exact destination the creator posted (including its query string), with
no in-app checkout. That is a fixture proof, not live merchant attribution.
Do not report the raw count as visits, billable events, purchases, or revenue.

## First partner pilot, only once agreed

- Agree with the participating merchant on the external destination,
  reporting window, attribution, how duplicates and known invalid traffic
  are treated, and a spend cap if they later choose per-click payment.
- Keep PENCHANT's view of attempts distinct from merchant-side confirmed
  sessions or approved conversions; reconcile only aggregated counts for the
  agreed reporting window and use the merchant's accepted source of truth.
- Start with discovery quality and voluntary creator links. Do not append
  affiliate parameters, intercept links, show advertising claims, or build
  billing on the basis of this engineering note.

The catalog fixture audit is separate: it checks whether there are enough
credible, approved photos and one expected outbound destination for the
phone reviewer. It neither verifies live visits nor creates referrals.

### Recommendation replay check (offline only)

Run `node scripts/audit-outbound-taste.mjs` to compare the same two fabricated
posts with zero, one, or two off-site attempts. In this example, two attempts
can put a linked post ahead of an explicitly saved post, even though the
attempts are not confirmed visits. The comparison ignores attempts only when
rebuilding taste and leaves event collection untouched. This is an experiment,
not a production setting or a measurement of real user behavior.


The stress comparison also holds photo metadata and the reference clock
constant across a Save-only control, five store attempts, an actual in-app
open, an undone Save, and a followed creator. A one-attempt-per-photo
comparison can still give the linked photo a stronger product taste score
than an explicit Save; excluding outbound attempts leaves organic open,
Save/undo, and follow behavior intact in these examples. These are synthetic
ranking inputs, not visitors, unique click counts, or visits. This report
writes no events and applies no live policy. It supports a photo-first
ranking experiment, not a pricing or deployment decision.
