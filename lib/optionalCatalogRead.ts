import { catalogReadWithDeadline } from "./catalogReadDeadline.ts";

// Optional search metadata degrades independently of the primary catalog.
export async function optionalCatalogRead<T>(
  run: (signal: AbortSignal) => PromiseLike<T>, timeoutMs = 1800,
): Promise<T | null> {
  try {
    return await catalogReadWithDeadline(run, timeoutMs);
  } catch {
    return null;
  }
}
