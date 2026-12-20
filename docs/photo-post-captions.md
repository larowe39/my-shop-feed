# Optional creator caption pilot

A creator can explain how they use an object or what they like about it. The
caption is plain text, optional, at most 280 characters, and does not need a
brand, price or product link. It appears on the photo detail, not as a sales
callout. Draft recovery and owner edits include the caption; an unrelated edit
does not rewrite it. The ordinary form does not emit a caption analytics event.

This candidate is off by default. Before setting
`EXPO_PUBLIC_PHOTO_POST_CAPTIONS=1`, run the caption migration in an approved
test project and confirm existing products still load. The migration adds one
nullable column without making any row public. A stale-schema read falls back
only when the caption column itself is missing. A failing write must keep the
creator's text rather than retrying silently without it.

Both the composer and edit form explain who can read the caption and ask authors to leave out personal details. The hint remains available to assistive technology when a field error appears. Don't enable captions on public
traffic before reviewing the existing report flow and deciding how submitted
text is moderated. Photo moderation is not text moderation. The viewer does not
see captions on posts with unapproved or covered media.

Use `photoCaptionPilot` for create/edit/discover/Saved with a different viewer
and `photoCaptionFallback` for older schema compatibility. The disposable database
test verifies size/blank validation and unchanged owner/read permissions.

In the photo-first composer, Edit post doesn't add or change a price.
**Clear brand and link** only clears those visible optional details after
a deliberate save. It leaves any historical price stored on the post
alone; this is not a migration or a change to the older editor.

A photo can remain uncategorized when edited. Deleting its existing
category clears that category only after saving; it doesn't attach a
different product or change the caption, older price, or source. A
post with no category opens with the optional field empty. The older
editor still validates categories the way it did before.

A synthetic author-to-viewer rehearsal posts a handmade object without
catalog details, then adds and removes a category. Those edits only
update the category field. A separate fixture viewer can still find
the original caption and deliberately save the same photo after a
reload. No catalog item or retailer link is invented in this path.
