import { stat } from "node:fs/promises";
import { join } from "node:path";

export const FIXTURE_WEB_EXPORT_LIMIT_MS = 210_000;
export const FIXTURE_WEB_CASE_LIMIT_MS = 270_000;

export async function verifyWebExportReceipt({ directory, exitCode, signal, expired, output }) {
  if (expired) throw new Error("Offline Expo export exceeded its allowed time.");
  if (exitCode !== 0 || signal) {
    throw new Error(`Offline Expo export did not complete${signal ? ` (${signal})` : ""}.\n${output}`);
  }
  const index = await stat(join(directory, "index.html")).catch(() => null);
  if (!index?.isFile() || index.size === 0) {
    throw new Error("Offline Expo reported success without a usable index.html.");
  }
}
