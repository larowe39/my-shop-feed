import { classifyDiscoveryCatalogPage, type CatalogMarker, type CatalogReference } from "./discoveryCatalogCursor.ts";

type FetchPage<Row extends CatalogReference> = (input: {
  after?: CatalogMarker; size: number; signal: AbortSignal;
}) => Promise<{ rows: readonly Row[]; hasMore?: boolean }>;
export type DiscoveryPageDelta<Row> =
  | { status: "merged"; rows: readonly Row[]; more: boolean }
  | { status: "retry" | "stale" | "ignored" };

/** Viewer-scoped controller; callers still supply their permitted query and photo visibility checks. */
export function createDiscoveryPageFlow<Row extends CatalogReference>(
  fetchPage: FetchPage<Row>,
  canShow: (row: Row) => boolean,
  size = 120,
) {
  let owner: string | null = null;
  let epoch = 0;
  let after: CatalogMarker | undefined;
  let complete = false;
  let running: AbortController | null = null;
  let seen = new Set<string>();
  function reset(viewer: string | null) {
    epoch++;
    running?.abort();
    running = null;
    owner = viewer;
    after = undefined;
    complete = false;
    seen = new Set();
  }
  async function next(viewer: string): Promise<DiscoveryPageDelta<Row>> {
    if (!owner || !viewer || viewer !== owner || complete || running) return { status:"ignored" };
    const token = epoch;
    const active = new AbortController();
    running = active;
    try {
      const page = await fetchPage({ after, size, signal: active.signal });
      if (token !== epoch || owner !== viewer || active.signal.aborted) return {status:"stale"};
      const marker = classifyDiscoveryCatalogPage(page.rows, { after, size, hasMore: page.hasMore });
      if (marker.kind === "retry") return { status:"retry" };
      const updates: Row[] = [];
      // Do not write partial state if a photo-policy check fails.
      const nextSeen = new Set(seen);
      for (const row of page.rows) {
        const id = row.id!.toLowerCase();
        if (!nextSeen.has(id) && canShow(row)) {
          nextSeen.add(id);
          updates.push(row);
        }
      }
      if (token !== epoch || owner !== viewer || active.signal.aborted) return {status:"stale"};
      seen = nextSeen;
      if (marker.kind === "more") after = marker.after;
      else { after = marker.last; complete = true; }
      return {status:"merged", rows:updates, more:!complete};
    } catch {
      return token !== epoch || active.signal.aborted ? {status:"stale"} : {status:"retry"};
    } finally {
      if (running === active) running = null;
    }
  }
  return { reset, next };
}
