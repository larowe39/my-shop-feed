const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const utcTime = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00:00)$/;
const maxSize = 200;
export type CatalogMarker = Readonly<{ createdAt: string; id: string }>;
export type CatalogReference = Readonly<{ created_at?: string | null; id?: string | null }>;
export type CatalogPageState =
  | { kind: "retry"; reason: "invalid-boundary" | "out-of-order" }
  | { kind: "more"; after: CatalogMarker }
  | { kind: "complete"; last?: CatalogMarker };

export function catalogMarker(row: CatalogReference): CatalogMarker | null {
  const match = typeof row.created_at === "string" ? utcTime.exec(row.created_at) : null;
  if (!match || typeof row.id !== "string" || !uuid.test(row.id)) return null;
  const start = match[1];
  const ms = Date.parse(start + "Z");
  // Reject the invalid dates Date.parse normalizes (like February 30) while
  // preserving the database's exact microsecond ordering, not just milliseconds.
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 19) !== start) return null;
  return { createdAt: start + "." + (match[2] ?? "").padEnd(6, "0") + "Z", id: row.id.toLowerCase() };
}

function followsInDescendingOrder(next: CatalogMarker, previous: CatalogMarker) {
  return next.createdAt < previous.createdAt || (next.createdAt === previous.createdAt && next.id < previous.id);
}

export function classifyDiscoveryCatalogPage(
  rows: readonly CatalogReference[], request: { size: number; after?: CatalogMarker; hasMore?: boolean },
): CatalogPageState {
  if (!Number.isInteger(request.size) || request.size < 1 || request.size > maxSize) {
    throw new RangeError("Use a bounded size for a photo catalog page.");
  }
  if (rows.length > request.size) return { kind: "retry", reason: "invalid-boundary" };
  let previous = request.after
    ? catalogMarker({ created_at: request.after.createdAt, id: request.after.id })
    : null;
  if (request.after && !previous) return { kind: "retry", reason: "invalid-boundary" };
  for (const row of rows) {
    const marker = catalogMarker(row);
    if (!marker) return { kind: "retry", reason: "invalid-boundary" };
    if (previous && !followsInDescendingOrder(marker, previous)) return { kind: "retry", reason: "out-of-order" };
    previous = marker;
  }
  if (rows.length === 0) return request.hasMore
    ? { kind: "retry", reason: "invalid-boundary" }
    : { kind: "complete", ...(previous ? { last: previous } : {}) };
  if ((request.hasMore ?? rows.length === request.size) && previous) return { kind: "more", after: previous };
  return { kind: "complete", ...(previous ? { last: previous } : {}) };
}
