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
