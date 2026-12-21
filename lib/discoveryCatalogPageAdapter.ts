import { discoveryCatalogPageQuery, splitDiscoveryCatalogWindow } from "./discoveryCatalogPageQuery.ts";
import type { CatalogMarker, CatalogReference } from "./discoveryCatalogCursor.ts";

type ReadSession = { viewerId: string; token: string };
type Request = { size: number; after?: CatalogMarker; signal: AbortSignal };
type AuthClient = { readSession: () => Promise<ReadSession | null> };
export function makeDiscoveryPageReader<Row extends CatalogReference>(
  endpoint: string, publicKey: string, viewer: string, auth: AuthClient,
  request: typeof fetch = fetch,
) {
  const base = new URL(endpoint);
  if (base.protocol !== "https:" && !(base.protocol === "http:" && base.hostname === "127.0.0.1")) {
    throw new Error("Invalid photo catalog endpoint");
  }
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/") {
    throw new Error("Invalid photo catalog endpoint");
  }
  return async ({size,after,signal}: Request) => {
    const session = await auth.readSession();
    if (signal.aborted || !viewer || !session?.token || session.viewerId !== viewer) {
      throw new Error("Sign in to load more photos.");
    }
    const url = new URL("/rest/v1/products",base);
    url.search = discoveryCatalogPageQuery(size,after).toString();
    const response = await request(url, {
      method:"GET", credentials:"omit", redirect:"error", signal,
      headers:{ apikey:publicKey, authorization:"Bearer "+session.token, accept:"application/json" },
    });
    if (!response.ok || signal.aborted) throw new Error("Couldn’t load more photos. Try again.");
    const data: unknown = await response.json();
    if (!Array.isArray(data) || signal.aborted) throw new Error("Couldn’t read more photos.");
    const sameViewer = await auth.readSession();
    if (sameViewer?.viewerId !== viewer || signal.aborted) throw new Error("This photo request expired.");
    return splitDiscoveryCatalogWindow(data as Row[],size);
  };
}
