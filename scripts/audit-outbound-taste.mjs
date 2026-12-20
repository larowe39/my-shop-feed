// Fixed, synthetic comparison of replay policies. No app, browser, database,
// credentials, or real events are used. This does not change the live policy.
import { buildTasteAffinityLookup } from "../lib/tasteAffinities.ts";
import { buildProductContextMap, buildTasteSnapshot } from "../lib/tasteGraph.ts";
import { rankForYouFeedV2 } from "../lib/forYouV2.ts";

const asOf = "2026-10-01T00:00:00.000Z";
const id = (n) => "f0f0f0f0-0000-4000-8000-" + String(n).padStart(12, "0");
const posts = [
  { id: id(1), title: "Built workbench" },
  { id: id(2), title: "Linked showroom stool", url: "https://example.invalid/stool" },
].map((post) => ({
  ...post, category: "home", created_at: asOf, image_url: "https://example.invalid/fixture.png",
}));
const [saved, linked] = posts;
const event = (n, event_type, product_id) => ({ id: id(n), event_type, product_id, created_at: asOf });
const activity = [
  event(10, "product_save", saved.id),
  event(20, "shop_click", linked.id),
  event(21, "shop_click", linked.id),
];

function compare(events, policy = "current") {
  const { affinities, version, stats } = buildTasteSnapshot(events, { asOf, productContext: buildProductContextMap(posts), policy });
  const entities = affinities.map((row, i) => ({ ...row, id: id(100 + i), display_name: null }));
  const rows = affinities.map((row, i) => ({ ...row, taste_entity_id: entities[i].id, updated_at: asOf }));
  const affinityLookup = buildTasteAffinityLookup(rows, entities);
  const order = rankForYouFeedV2(posts, { affinityLookup, nowMs: Date.parse(asOf), savedIds: [saved.id] })
    .map(({ title }) => title);
  const recentProductTaste = (post) => affinities.find((row) =>
    row.entity_type === "product" && row.entity_key === post.id)?.recent_score ?? 0;
  return { version, inputEvents: stats.eventsProcessed, order, savedPostTaste: recentProductTaste(saved), linkedPostTaste: recentProductTaste(linked) };
}

const result = {
  source: "fabricated fixture only; attempts are not visits",
  currentReplay: [0, 1, 2].map((outboundAttempts) => ({
    outboundAttempts, ...compare(activity.slice(0, 1 + outboundAttempts)),
  })),
  comparisonReplay: {
    policy: "ignore link attempts for taste only; do not alter recorded events",
    ...compare(activity, "photo-led-shadow"),
  },
};
console.log(JSON.stringify(result, null, 2));
