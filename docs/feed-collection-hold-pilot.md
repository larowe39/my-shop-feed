# Feed hold-to-organize pilot

`EXPO_PUBLIC_PENCHANT_FEED_COLLECTION_HOLD=1` enables an experimental
shortcut. Hold a readable Feed photo that is already confirmed saved to open
the existing private-list picker. A regular tap continues to open details.
Holding does not like, save, organize, or publish anything on its own.
Choosing a list changes only that viewer’s on-device list membership. The
normal button in photo details is still available.

The browser fixture uses simulated touch input and read-only mock
catalog photo. It does not prove device haptics, a physical iPhone, or
drag-to-collection, and the switch is off by default.

The signed-in, paged three-column Discover wall has a separate optional
`EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_HOLD=1` switch for the same
confirmed-saved-photo shortcut. It does not change typed Search results.
Both switches use the existing private list picker and leave the regular
short-tap route and all Save/Like actions unchanged.

The default-off profile candidate (`EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS=1`)
gives the signed-in viewer a Collections tab for private lists, distinct from
the Saved tab. The tab only renders list members still visible in the current
account’s confirmed Saved inventory, not arbitrary local IDs or global Saved.
Opening or renaming a collection doesn’t write to the server. Lists are still
device-local; no cloud sync, public sharing, or drag interaction is enabled.
Run `PENCHANT_SMOKE_PROFILE_COLLECTIONS=1 node --test scripts/test-iphone-beta-web.mjs`
to exercise Discover hold → Collections → rename → reload → Saved using a
synthetic signed-in fixture.

`EXPO_PUBLIC_PENCHANT_CATEGORY_COLLECTION_HOLD=1` extends hold-to-organize
to the ordinary category results route on the tagged photo pilot. The photo
must be public, still visible to this viewer, and already confirmed in Saved.
A short tap still opens the post. When the category or viewer can no longer
show the photo, the picker cannot remain open. Run the browser check with
`PENCHANT_SMOKE_CATEGORY_COLLECTION_HOLD=1 PENCHANT_SMOKE_PROFILE_COLLECTIONS=1`
to drill into the Accessories fixture, hold, organize, and find it again in
Profile Collections. This is not a fashion-demo fixture or an on-device test.

The hold picker displays the selected public photo in a bounded preview over
the dimmed original screen. If the image later fails to load, its title stays
visible and list actions still work. A short tap outside this workflow still
opens the post; adding is a separate tap, not drag-and-drop.

`EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS=1` (with the Profile
Collections and Discover hold flags) lets a signed-in viewer collect a visible,
public Discover photo without saving or liking it. Profile resolves only
currently visible or independently rechecked public members. The local list
continues to store only titles and IDs; it never caches private media. Feed and
Category still require a confirmed Save. Run the browser test with
`PENCHANT_SMOKE_INDEPENDENT_COLLECTIONS=1`. It verifies an unsaved synthetic
photo appears in its collection after reload and remains absent from Saved.

`EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_WEB_DRAG=1` is an experimental
Discover **web touch** option layered on the hold picker. Start on the photo,
keep the same finger down, then drag to an existing unselected list and
release. The photo follows the finger. A stationary hold, an interrupted
gesture, and release outside a list are not writes. The picker remains
tap/keyboard operable; it does not toggle existing membership on drop.
Native drag is unchanged, and physical iPhone Safari needs its own check.
Run `node --test scripts/private-collection-drop.test.mjs` and the isolated
browser smoke with `PENCHANT_SMOKE_DISCOVER_COLLECTION_WEB_DRAG=1`.

`EXPO_PUBLIC_PENCHANT_DISCOVER_WEB_DOUBLE_TAP_LIKE=1` is a separate
touch-only pilot flag on the signed-in Discover photo wall. Two quick taps on
one eligible photo add a Like, not toggle it. One tap still opens the post
after a short double-tap window. Keyboard activation remains immediate;
holding still opens the private list picker when that flag is on. Run
`PENCHANT_SMOKE_DISCOVER_WEB_DOUBLE_TAP_LIKE=1` on the isolated web smoke to
exercise repeated double taps, ordinary tap, keyboard, and hold. This does
not turn the interaction on for native, Search results, or other tabs.

## Bounded touch rehearsal

From a clean candidate revision, run the five synthetic web paths together:

```sh
node --test scripts/private-collection-drop.test.mjs scripts/test-pilot-regressions.mjs
node scripts/pilot-regressions.mjs --group photoWallTouchRehearsal --plan
node scripts/pilot-regressions.mjs --group photoWallTouchRehearsal \
  --evidence /tmp/penchant-touch-rehearsal.ndjson --evidence-for "$(git rev-parse HEAD)"
```

The receipt must be new and outside the checkout. These fixtures isolate
account ownership and list membership, category navigation, withdrawn photos,
drag cancellation/release, and Like refusal/retry/no-unlike on repeated tap.
The runner strips hosted credentials and flags. A green receipt is **not**
a physical Safari pass or rollout approval. Before enabling web gestures,
check real iPhone Safari with a short tap, quick double tap, an ordinary swipe,
and hold/cancel/outside/destination releases. Keep the native and current
private preview release choices separate.

To check a saved receipt against that same exact revision and reject partial or
failed files, run:

```sh
node scripts/inspect-pilot-receipt.mjs \
  "$(git rev-parse HEAD)" photoWallTouchRehearsal /tmp/penchant-touch-rehearsal.ndjson
```

This checks local receipt consistency; it does not authenticate the file.
