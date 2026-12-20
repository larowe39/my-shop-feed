// A one-shot, in-memory handoff for an intentional keyboard escape from a
// withdrawn photo. Never put viewer identity or focus state in the URL.
const maxAgeMs = 1500;
type Entry = { viewerId: string | undefined; source: HTMLElement; until: number };
let pending: Entry | null = null;

export function requestSearchEntryFocus(viewerId: string | undefined, source: HTMLElement | null, now = Date.now()) {
  pending = source ? { viewerId, source, until: now + maxAgeMs } : null;
}

export function takeSearchEntryFocus(viewerId: string | undefined, now = Date.now()): HTMLElement | null {
  const entry = pending;
  pending = null;
  return entry && entry.viewerId === viewerId && now < entry.until ? entry.source : null;
}
