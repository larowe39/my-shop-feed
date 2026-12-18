import { STAGING_ORIGIN, SYNTHETIC_EMAIL } from "./account-deletion-preview.mjs";

export const PHOTO_FIXTURE_BUCKET = "penchant-photo-cleanup-fixtures";
export const PHOTO_CONTROL_EMAIL = "penchant-staging-photo-control@example.com";
export const PHOTO_NAMES = Object.freeze(["fixture-listed.png", "fixture-orphan.png"]);
const exactUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function buildPhotoCleanupPlan({
  url = STAGING_ORIGIN, bucket = PHOTO_FIXTURE_BUCKET, ownerId, controlId,
} = {}) {
  if (url !== STAGING_ORIGIN && url !== STAGING_ORIGIN + "/") {
    throw new Error("Photo cleanup fixtures are pinned to the designated staging origin.");
  }
  if (bucket !== PHOTO_FIXTURE_BUCKET) {
    throw new Error("Only the private photo-cleanup fixture bucket may be used.");
  }
  if (!exactUuid.test(ownerId ?? "") || !exactUuid.test(controlId ?? "") || ownerId === controlId) {
    throw new Error("Supply two distinct recorded synthetic UUIDs.");
  }
  return {
    mode: "plan-only",
    stagingOrigin: STAGING_ORIGIN,
    bucket: PHOTO_FIXTURE_BUCKET,
    owner: { email: SYNTHETIC_EMAIL, id: ownerId, paths: PHOTO_NAMES.map((name) => `${ownerId}/${name}`) },
    control: { email: PHOTO_CONTROL_EMAIL, id: controlId, paths: PHOTO_NAMES.map((name) => `${controlId}/${name}`) },
  };
}
