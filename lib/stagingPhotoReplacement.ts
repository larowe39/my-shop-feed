import { isStagingPhotoUpload } from "./stagingHeicUpload.ts";

const fixtures = new Set([
  "d7915650-ffbf-4c8c-a7a7-1585f0f5f364",
  "dce1f651-5498-47e9-8fae-f6c342ba3ec2",
]);

export function photoReplacementEnabled(project: string | undefined, flag: string | undefined,
  ownerId: string | null | undefined, viewerId: string | undefined) {
  return flag === "1" && isStagingPhotoUpload(project) && !!ownerId && viewerId === ownerId && fixtures.has(ownerId);
}

export function photoReplacementConfirmed(data: unknown, listingId: string, locator: string) {
  return Array.isArray(data) && data.length === 1 && data[0]?.id === listingId && data[0].image_url === locator;
}

// An ordinary read can recover a lost acknowledgement, not authorize a write.
export function photoReplacementReadbackMatches(
  data: unknown, listingId: string, ownerId: string, locator: string,
) {
  return Array.isArray(data) && data.length === 1 && data[0]?.id === listingId &&
    data[0].user_id === ownerId && data[0].image_url === locator;
}

export type ConfirmedReplacement = Readonly<{ previous: string | null; next: string }>;

export function expectedReplacementPhoto(
  catalogPhoto: string | null, confirmation: ConfirmedReplacement | null,
) {
  // The local receipt bridges only a feed snapshot that still displays the
  // just-replaced locator. A newly refreshed value is the next baseline.
  return confirmation && catalogPhoto === confirmation.previous ? confirmation.next : catalogPhoto;
}
