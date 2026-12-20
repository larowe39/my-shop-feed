// Fixed, synthetic comparison. No app, browser, database, credentials,
// real events, or user-entered data. This does not change the live policy.
import { pathToFileURL } from "node:url";
import { buildTasteAffinityLookup } from "../lib/tasteAffinities.ts";
import { buildProductContextMap, buildTasteSnapshot } from "../lib/tasteGraph.ts";
import { rankForYouFeedV2 } from "../lib/forYouV2.ts";

const asOf = "2026-10-01T00:00:00.000Z";
const id = (n) => "f0f0f0f0-0000-4000-8000-" + String(n).padStart(12, "0");
const workshopCreator = id(8);
const posts = [
  { id: id(1), title: "Built workbench" },
  { id: id(2), title: "Linked showroom stool", url: "https://example.invalid/stool" },
  { id: id(3), title: "Cabinet from a followed creator", user_id: workshopCreator },
].map((post) => ({
  ...post, category: "home", created_at: asOf, image_url: "https://example.invalid/fixture.png",
}));
const [saved, linked] = posts;
const event = (n, event_type, extra) => ({ id: id(n), event_type, created_at: asOf, ...extra });
const save = event(10, "product_save", { product_id: saved.id });
const open = event(11, "product_open", { product_id: linked.id });
const unsave = event(12, "product_unsave", { product_id: saved.id });
const follow = event(13, "seller_follow", { seller_id: workshopCreator });
const attempts = [20, 21, 22, 23, 24].map((n) => event(n, "shop_click", { product_id: linked.id }));

function compare(events, { catalog = posts, savedIds = [saved.id], followingIds = [] } = {}) {
  const { affinities } = buildTasteSnapshot(events, { asOf, productContext: buildProductContextMap(catalog) });
  const entities = affinities.map((row, i) => ({ ...row, id: id(100 + i), display_name: null }));
  const rows = affinities.map((row, i) => ({ ...row, taste_entity_id: entities[i].id, updated_at: asOf }));
  const affinityLookup = buildTasteAffinityLookup(rows, entities);
  const order = rankForYouFeedV2(catalog, { affinityLookup, nowMs: Date.parse(asOf), savedIds, followingIds })
    .map(({ title }) => title);
  const recentProductTaste = (post) => affinities.find((row) =>
    row.entity_type === "product" && row.entity_key === post.id)?.recent_score ?? 0;
  const followedCreatorTaste = affinities.find((row) =>
    row.entity_type === "seller" && row.entity_key === workshopCreator)?.recent_score ?? 0;
  return { order, savedPostTaste: recentProductTaste(saved), linkedPostTaste: recentProductTaste(linked),
    ...(followingIds.length ? { followedCreatorTaste } : {}) };
}

function capOnceForComparison(events) {
  const seen = new Set();
  // The fixture represents one visitor and one replay, not merchant deduplication.
  return [...events].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .filter((event) => {
      if (event.event_type !== "shop_click") return true;
      if (seen.has(event.product_id)) return false;
      seen.add(event.product_id);
      return true;
    });
}

const withoutOutbound = (events) => events.filter(({ event_type }) => event_type !== "shop_click");

function scenario(name, events, settings) {
  return {
    name,
    inputOutboundAttempts: events.filter(({ event_type }) => event_type === "shop_click").length,
    current: compare(events, settings),
    firstAttemptPerPhoto: compare(capOnceForComparison(events), settings),
    noAttemptTaste: compare(withoutOutbound(events), settings),
  };
}

export function runOutboundTasteAudit() {
  const base = { catalog: posts.slice(0, 2) };
  const baseline = [save, ...attempts.slice(0, 2)];
  return {
    source: "fabricated fixture only; attempts are not visits",
    currentReplay: [0, 1, 2].map((outboundAttempts) => ({
      outboundAttempts, ...compare(baseline.slice(0, 1 + outboundAttempts), base),
    })),
    comparisonReplay: {
      policy: "ignore link attempts for taste only; do not alter recorded events",
      ...compare(withoutOutbound(baseline), base),
    },
    policyStress: [
      scenario("save-only control", [save], base),
      scenario("save versus five store attempts", [save, ...attempts], base),
      scenario("in-app open plus five store attempts", [save, open, ...attempts], base),
      scenario("intentional save reversed", [save, unsave, ...attempts], { ...base, savedIds: [] }),
      scenario("followed workshop creator", [save, follow, ...attempts], { followingIds: [workshopCreator] }),
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(runOutboundTasteAudit(), null, 2));
}
