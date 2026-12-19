import { resolveStoreLink } from "./storeLink.ts";

/** Avatars are seller-provided network images, not local file or app URIs. */
export function avatarImageUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  return resolveStoreLink(raw)?.href ?? null;
}
