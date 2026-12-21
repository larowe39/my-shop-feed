import { PhotoUploadTransferError, photoStorageStatus } from "./photoUploadTransport.ts";

import { StagingHeicUploadError, type StagingPhotoPreparationReason } from "./stagingHeicUpload.ts";

type Stage = "prepare" | "catalog" | "photo" | "insert" | "saved" | "moderation-row" | "review" | "refresh";

export function photoPublishDiagnostic(stage: Stage, error: unknown) {
  if (stage === "photo" && error instanceof StagingHeicUploadError) {
    const preparation: StagingPhotoPreparationReason = error.reason;
    return { stage, photoPhase: "prepare", preparation } as const;
  }
  const info: { stage: Stage; status?: number; sqlState?: string; photoPhase?: "read" | "storage" } = { stage };
  const fields = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const status = photoStorageStatus(error) ?? photoStorageStatus(fields.context);
  if (status) info.status = status;
  if ((stage === "insert" || stage === "moderation-row") &&
      typeof fields.code === "string" && /^(22|23|42)[A-Z0-9]{3}$/.test(fields.code)) {
    info.sqlState = fields.code;
  }
  if (stage === "photo" && error instanceof PhotoUploadTransferError) info.photoPhase = error.phase;
  return info;
}
