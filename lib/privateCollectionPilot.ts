// This is deliberately staged behind the private Profile tab; don't expose a
// way to collect unsaved photos unless the viewer has a place to find them.
export const INDEPENDENT_PRIVATE_COLLECTIONS =
  process.env.EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS === "1" &&
  process.env.EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS === "1";
