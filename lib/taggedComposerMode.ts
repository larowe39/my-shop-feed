// The photo-led pilot shares one opt-in across Create, Edit, and discovery.
// Legacy views remain unchanged, and stored price fields are not migrated.
export const TAGGED_PHOTO_COMPOSER = process.env.EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER === "1";
