import type { Product } from "../hooks/ProductsContext";
import { rankForYouFeed, type RankFeedOptions } from "./feedRanking.ts";
import { hasUsableTasteAffinities, rankForYouFeedV2 } from "./forYouV2.ts";
import type { TasteAffinityLookup } from "./tasteAffinities.ts";

type DiscoveryFeedOptions = RankFeedOptions & {
  affinityLookup?: TasteAffinityLookup | null;
  nowMs: number;
};

// One decision point for Home and Search Explore. Both rank the same
// visible catalog using the same viewer signals and fallback semantics.
export function rankDiscoveryFeed(products: readonly Product[], options: DiscoveryFeedOptions): Product[] {
  const { affinityLookup, ...viewer } = options;
  if (affinityLookup && hasUsableTasteAffinities(affinityLookup)) {
    return rankForYouFeedV2(products, { affinityLookup, ...viewer });
  }
  return rankForYouFeed(products, viewer);
}
