/**
 * Product URLs are seller-supplied. Accept HTTP(S) and ordinary domains without
 * a scheme; don't pass other schemes, credentials, or junk to the OS.
 */
export function resolveStoreLink(value: string | null | undefined): URL | null {
  const raw = value?.trim();
  if (!raw || /[\s\\\u0000-\u001F\u007F]/u.test(raw)) return null;

  const hasWebScheme = /^https?:\/\//i.test(raw);
  if (!hasWebScheme && !/^[^:/?#@]+\.[^:/?#@]+(?::\d+)?(?:[/?#]|$)/u.test(raw)) {
    return null;
  }
  const hostPart = raw.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0];
  if (!hostPart || hostPart.includes("@")) return null;

  try {
    const parsed = new URL(hasWebScheme ? raw : `https://${raw}`);
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed : null;
  } catch {
    return null;
  }
}
