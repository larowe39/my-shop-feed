// Fixed, synthetic comparison of replay policies. No app, browser, database,
// credentials, or real events are used. This does not change the live policy.
import { pathToFileURL } from "node:url";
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
const event = (n, event_type, product_id, extra = {}) => ({
  id: id(n), event_type, product_id, created_at: asOf, ...extra,
});
const activity = [
  event(10, "product_save", saved.id),
  event(20, "shop_click", linked.id),
  event(21, "shop_click", linked.id),
];

function compare(events, savedIds = [saved.id]) {
  const { affinities } = buildTasteSnapshot(events, { asOf, productContext: buildProductContextMap(posts) });
  const entities = affinities.map((row, i) => ({ ...row, id: id(100 + i), display_name: null }));
  const rows = affinities.map((row, i) => ({ ...row, taste_entity_id: entities[i].id, updated_at: asOf }));
  const affinityLookup = buildTasteAffinityLookup(rows, entities);
  const order = rankForYouFeedV2(posts, { affinityLookup, nowMs: Date.parse(asOf), savedIds })
    .map(({ title }) => title);
  const recentProductTaste = (post) => affinities.find((row) =>
    row.entity_type === "product" && row.entity_key === post.id)?.recent_score ?? 0;
  return { order, savedPostTaste: recentProductTaste(saved), linkedPostTaste: recentProductTaste(linked) };
}

const comparisonEvents = (events) => events.filter(({ event_type }) => event_type !== "shop_click");

export function compareOutboundTasteFixtures() {
  const result = {
    source: "fabricated fixture only; attempts are not visits",
    currentReplay: [0, 1, 2].map((outboundAttempts) => ({
      outboundAttempts, ...compare(activity.slice(0, 1 + outboundAttempts)),
    })),
    comparisonReplay: {
      policy: "ignore link attempts for taste only; do not alter recorded events",
      ...compare(comparisonEvents(activity)),
    },
  };
  const linkedViewAndLike = [
    event(30, "product_open", linked.id),
    event(31, "product_dwell", linked.id, { metadata: { duration_ms: 8_000 } }),
    event(32, "product_like", linked.id),
  ];
  const compareJourney = (name, events, savedIds) => ({
    name,
    // Same input in both arms. Neither arm knows why the OS opened or failed.
    outboundAttempts: events.filter(({ event_type }) => event_type === "shop_click").length,
    current: compare(events, savedIds),
    discoveryOnly: compare(comparisonEvents(events), savedIds),
  });
  return {
    ...result,
    photoFirstJourneys: [
      compareJourney("Voluntary link attempts beside a saved workshop photo", activity, [saved.id]),
      compareJourney("The linked photo actually earns an open, dwell and like",
        [...activity, ...linkedViewAndLike], [saved.id]),
      compareJourney("A viewer undoes the save and linked-photo like",
        [...activity, ...linkedViewAndLike, event(40, "product_unsave", saved.id),
          event(41, "product_unlike", linked.id)], []),
      compareJourney("Two outbound attempts without any in-app interest evidence",
        activity.slice(1), []),
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(compareOutboundTasteFixtures(), null, 2));
}
