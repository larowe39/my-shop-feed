export const ACCOUNT_DELETION_CONFIRMATION = "DELETE";

export function isAccountDeletionEnabled(value: string | undefined): boolean {
  return value === "1";
}

export function isAccountDeletionConfirmed(confirmation: string): boolean {
  return confirmation === ACCOUNT_DELETION_CONFIRMATION;
}

// Expo inlines this public setting into the app. It is a UI release gate,
// not authorization; the server must separately validate and enable deletion.
export const accountDeletionEnabled = isAccountDeletionEnabled(
  process.env.EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION,
);
