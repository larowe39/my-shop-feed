# Optional caption read boundary: offline model

The caption feature remains off on the pinned phone preview. Treat photo
visibility, text approval, and actual catalog permissions as separate
questions. A clear screen on one device is not evidence of what a response
contains for another viewer. A successful photo review is also not a text
review.

The isolated test uses a separate caption row and an independent review
record bound to both the caption and the media versions, not a second copy
of the text. A signed-in
author can edit their own draft. Another signed-in account can read only the
approved version of a caption for public media in its readable catalog.
Changing the text or replacing the photo ends the earlier approval.
Keeping media private, withdrawing approval, or hiding the catalog row
removes the caption from the nonauthor response. The model grants no
anonymous caption access; guests keep ordinary photo access when the
catalog already permits it.

Run `node --test scripts/test-photo-caption-read-policy-model.mjs` in the
offline test checkout. The test creates a disposable local database and
fabricated rows. It is not a migration, a source of production rules, or a
test of live Supabase grants. No app path points to these test tables.

Before any rollout, an authorized staging operator would need to validate
the existing catalog roles and trusted public-media source, migrate all app
reads and owner writes together, remove any older direct caption read path,
and verify guest, author, separate viewer, and reviewer behavior in that
exact environment. Agree on text review and guest access separately. None
of these steps is enabled or required for the pinned presentation.
