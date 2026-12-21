# Centered category selection pilot

`EXPO_PUBLIC_PENCHANT_CENTERED_CATEGORY_SELECTION=1` makes a category or
its selected brand the large centered heading above filtered photos. The
previous category remains visible as a smaller label when a brand is active.
The heading, filters and photos scroll together; Back remains available.
Clearing the brand restores the larger category label and all matching posts.

This is the ordinary category route, not a new Fashion hierarchy, and does
not seed the hosted catalog. Default builds are unchanged. The browser
fixture uses synthetic posts and checks keyboard selection, live heading
changes, filtering and ordinary scroll position.

The separate opt-in `EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_WALL=1` presents
a three-wide wall beneath the selection. Only visible, approved-or-legacy
posts with a usable photo are counted. Filters refresh the pictures,
and the photo opens details. Prices and price sorting are out of the wall.
The default view and the app's hosted configuration do not change.

In a local pilot with the wall, tagged composer, and
`EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_GESTURES=1`, a double tap in the browser asks for
one Like. Turning on independent private collections also lets the
viewer hold a visible photo and choose their own collection without
using global Save. Dragging into a list is available in the browser. A single tap still opens details. The two browser
gesture checks use synthetic touch events, not a physical iPhone.
