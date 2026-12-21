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
