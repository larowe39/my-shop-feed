// Keep keyboard intent off the URL. Only that photo in the same exact
// gallery and viewer session can consume the short-lived handoff.
type Entry = { scope: string; source: HTMLElement; until: number };
let pending: Entry | null = null;

export function requestGalleryPhotoFocus(scope: string, source: HTMLElement | null, now = Date.now()) {
  pending = source ? { scope, source, until: now + 1500 } : null;
}

export function takeGalleryPhotoFocus(scope: string, now = Date.now()): HTMLElement | null {
  const entry = pending;
  if (!entry) return null;
  if (entry.until <= now) {
    pending = null;
    return null;
  }
  if (entry.scope !== scope) return null;
  pending = null;
  return entry.source;
}
