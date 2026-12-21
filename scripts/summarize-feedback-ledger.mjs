// Only read an authorized local export or fabricated fixtures. No network,
// credentials, or public destinations. Default reports contain counts only.
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ledgerTopicMentions } from "../lib/feedbackTopics.mjs";
import { parseLedgerCsv } from "../lib/feedbackLedgerCsv.mjs";
import { LEDGER_KINDS, LEDGER_MAX_LENGTH, LEDGER_SURFACES, ledgerSectionLabel } from "../lib/feedbackLedger.ts";

const EXPORT_COLUMNS = new Set(["id", "surface", "kind", "body", "created_at"]);
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
function epochMicros(value, label) {
  const parts = typeof value === "string" ? TIMESTAMP.exec(value) : null;
  const ts = parts ? Date.parse(value) : NaN;
  if (!Number.isFinite(ts)) throw new Error(`${label} must be an ISO timestamp with a timezone.`);
  const [, yearText, monthText, dayText, fraction = ""] = parts;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!maxDay || day < 1 || day > maxDay) throw new Error(`${label} must name a real calendar date.`);
  // Date.parse preserves the time-zone offset but silently truncates sub-millisecond precision.
  return BigInt(ts) * 1000n + BigInt(fraction.padEnd(6, "0").slice(3));
}

export function summarizeLedger(rows, { from, until, expected, includeText = false } = {}) {
  if (!Array.isArray(rows)) throw new Error("Expected a JSON array of private Ledger entries.");
  const start = from === undefined ? null : epochMicros(from, "Window start");
  const end = until === undefined ? null : epochMicros(until, "Window end");
  if (start !== null && end !== null && end <= start) throw new Error("Window end must be after the start.");
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 0)) {
    throw new Error("Expected count must be a non-negative integer.");
  }
  const byKind = Object.fromEntries(LEDGER_KINDS.map((kind) => [kind, 0]));
  const seen = new Set();
  const grouped = new Map();
  const topics = new Map();
  const sectionTopics = new Map();
  const unmatchedSections = new Map();
  let unclassified = 0;
  let total = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
      Object.keys(row).some((key) => !EXPORT_COLUMNS.has(key)) ||
      !LEDGER_SURFACES.includes(row.surface) || !LEDGER_KINDS.includes(row.kind) ||
      typeof row.body !== "string" || !row.body.trim() || row.body.length > LEDGER_MAX_LENGTH) {
      throw new Error("Invalid Ledger record; no partial summary produced.");
    }
    const created = epochMicros(row.created_at, "Entry timestamp");
    if (row.id !== undefined) {
      if (typeof row.id !== "string" || !UUID.test(row.id)) throw new Error("Unexpected Ledger entry ID.");
      const id = row.id.toLowerCase();
      if (seen.has(id)) throw new Error("Duplicate Ledger entry in export; no partial summary produced.");
      seen.add(id);
    } else if (expected !== undefined) {
      throw new Error("Verified exports require an ID on every row to detect overlapping pages.");
    }

    if ((start !== null && created < start) || (end !== null && created >= end)) continue;
    total++;
    byKind[row.kind]++;
    const mentions = ledgerTopicMentions(row.body, { surface: row.surface });
    if (!mentions.length) {
      unclassified++;
      const key = row.surface + ":" + row.kind;
      const bucket = unmatchedSections.get(key) ?? { surface: row.surface, kind: row.kind, count: 0 };
      bucket.count++;
      unmatchedSections.set(key, bucket);
    }
    for (const topic of mentions) {
      if (!topics.has(topic)) topics.set(topic, { topic, count: 0, blocked: 0, disliked: 0, suggestion: 0 });
      const bucket = topics.get(topic);
      bucket.count++;
      bucket[row.kind]++;
      const sectionKey = row.surface + ":" + topic;
      if (!sectionTopics.has(sectionKey)) {
        sectionTopics.set(sectionKey, { surface: row.surface, topic, count: 0, blocked: 0, disliked: 0, suggestion: 0 });
      }
      const section = sectionTopics.get(sectionKey);
      section.count++;
      section[row.kind]++;
    }
    const key = row.surface + ":" + row.kind;
    if (!grouped.has(key)) grouped.set(key, { surface: row.surface, kind: row.kind, count: 0, entries: [] });
    const group = grouped.get(key);
    group.count++;
    if (includeText) group.entries.push({ at: row.created_at, text: row.body, created });
  }
  if (expected !== undefined && total !== expected) {
    throw new Error("Ledger count does not match the expected window; check for missing export pages.");
  }
  const priorities = { blocked: 0, disliked: 1, suggestion: 2 };
  const groups = [...grouped.values()].map(({ surface, kind, count, entries }) => ({
    surface, kind, count, ...(includeText ? {
      entries: entries.sort((a, b) => a.created === b.created ? 0 : a.created > b.created ? -1 : 1).map(({ at, text }) => ({ at, text })),
    } : {}),
  }));
  const sectionOrder = (a, b) => priorities[a.kind] - priorities[b.kind] || b.count - a.count || a.surface.localeCompare(b.surface);
  groups.sort(sectionOrder);
  const unclassifiedBySection = [...unmatchedSections.values()].sort(sectionOrder);
  const topicMentions = [...topics.values()].sort((a, b) =>
    b.blocked - a.blocked || b.count - a.count || a.topic.localeCompare(b.topic));
  const sectionTopicMentions = [...sectionTopics.values()].sort((a, b) =>
    b.blocked - a.blocked || b.disliked - a.disliked || b.count - a.count ||
    a.surface.localeCompare(b.surface) || a.topic.localeCompare(b.topic));
  return { total, unclassified, unclassifiedBySection, topicMentions, sectionTopicMentions, rowsOutsideWindow: rows.length - total, window: { from: from ?? null, until: until ?? null },
    exportCountVerified: expected !== undefined, byKind, groups };
}

// Compare like-for-like receipt windows, never raw messages or user activity.
export function compareLedgerWindows(rows, { from, until, expected, expectedPrevious, includeText = false } = {}) {
  if (includeText) throw new Error("An aggregate comparison cannot include original feedback.");
  if (from === undefined || until === undefined) throw new Error("Comparison requires both window boundaries.");
  if (!Number.isSafeInteger(expected) || expected < 0 || !Number.isSafeInteger(expectedPrevious) || expectedPrevious < 0) {
    throw new Error("Comparison requires two independently verified counts.");
  }
  const start = epochMicros(from, "Window start");
  const end = epochMicros(until, "Window end");
  if (start % 1000n !== 0n || end % 1000n !== 0n) {
    throw new Error("Comparison boundaries must align to exact milliseconds.");
  }
  if (end <= start) throw new Error("Window end must be after the start.");
  const previousStart = new Date(Number((start - (end - start)) / 1000n)).toISOString();
  const current = summarizeLedger(rows, { from, until, expected });
  const prior = summarizeLedger(rows, { from: previousStart, until: from, expected: expectedPrevious });
  const deltaRows = (currentRows, priorRows, keyOf, labelOf) => {
    const buckets = new Map();
    for (const [period, values] of [["current", currentRows], ["previous", priorRows]]) {
      for (const row of values) {
        const key = keyOf(row);
        if (!buckets.has(key)) buckets.set(key, { ...labelOf(row), current: 0, previous: 0 });
        buckets.get(key)[period] = row.count;
      }
    }
    return [...buckets.values()].map((row) => ({ ...row, change: row.current - row.previous }));
  };
  const priority = { blocked: 0, disliked: 1, suggestion: 2 };
  const bySection = deltaRows(current.groups, prior.groups, (row) => row.surface + ":" + row.kind,
    ({ surface, kind }) => ({ surface, kind }));
  bySection.sort((a, b) => priority[a.kind] - priority[b.kind] || b.current - a.current ||
    b.change - a.change || a.surface.localeCompare(b.surface));
  const unclassifiedBySection = deltaRows(current.unclassifiedBySection, prior.unclassifiedBySection,
    (row) => row.surface + ":" + row.kind, ({ surface, kind }) => ({ surface, kind }));
  unclassifiedBySection.sort((a, b) => priority[a.kind] - priority[b.kind] || b.current - a.current ||
    a.surface.localeCompare(b.surface));
  const topics = deltaRows(current.topicMentions, prior.topicMentions, (row) => row.topic, ({ topic }) => ({ topic }));
  topics.sort((a, b) => b.current - a.current || b.change - a.change || a.topic.localeCompare(b.topic));
  const totals = (a, b) => ({ current: a, previous: b, change: a - b });
  const priorSectionTopics = new Map(prior.sectionTopicMentions.map((row) => [row.surface + ":" + row.topic, row]));
  const currentSectionTopics = current.sectionTopicMentions.map(({ surface, topic, count, blocked, disliked, suggestion }) => {
    const before = priorSectionTopics.get(surface + ":" + topic);
    return { surface, topic, mentions: totals(count, before?.count ?? 0),
      blockers: totals(blocked, before?.blocked ?? 0), dislikes: totals(disliked, before?.disliked ?? 0),
      suggestions: totals(suggestion, before?.suggestion ?? 0) };
  });
  // A category may still draw suggestions while its earlier blocker no
  // longer appears. Compare negative types separately at the same surface.
  const currentSectionIndex = new Map(current.sectionTopicMentions.map((row) => [row.surface + ":" + row.topic, row]));
  const priorIssueTypesNotRepeated = prior.sectionTopicMentions.flatMap(({ surface, topic, blocked, disliked }) => {
    const now = currentSectionIndex.get(surface + ":" + topic);
    return [["blocked", blocked], ["disliked", disliked]].flatMap(([kind, count]) =>
      count > 0 && !now?.[kind] ? [{ surface, topic, kind, previous: count, current: 0 }] : []);
  }).sort((a, b) => priority[a.kind] - priority[b.kind] || b.previous - a.previous ||
    a.surface.localeCompare(b.surface) || a.topic.localeCompare(b.topic));
  return {
    basis: "submitted-feedback-counts",
    window: { from, until },
    previousWindow: prior.window,
    exportCountsVerified: true,
    receipts: totals(current.total, prior.total),
    unclassified: totals(current.unclassified, prior.unclassified),
    unclassifiedBySection,
    byKind: Object.fromEntries(LEDGER_KINDS.map((kind) => [kind, totals(current.byKind[kind], prior.byKind[kind])])),
    bySection,
    topicMentions: topics,
    currentSectionTopics,
    priorIssueTypesNotRepeated,
  };
}

const KIND_LABELS = Object.freeze({ blocked: "Blocker", disliked: "Dislike", suggestion: "Suggestion" });
const TOPIC_LABELS = Object.freeze({
  "sign-in": "Sign-in", "post-and-edit": "Posting and editing", "find-and-browse": "Find and browse",
  "search-read-stalled": "Search results not loading", "search-no-matches": "Search reports no matches",
  "following-feed-stalled": "Following feed not loading",
  "for-you-feed-stalled": "For You feed not loading",
  "account-profile-editor-stalled": "Edit Profile not loading",
  "account-profile-save-unconfirmed": "Profile save awaiting confirmation",
  "post-edit-save-unconfirmed": "Post edit awaiting confirmation",
  "post-photo-transfer-rejected": "Photo upload rejected",
  "post-publish-unconfirmed": "Publication awaiting confirmation",
  "post-publish-reminder-unavailable": "Publish reminder unavailable",
  "post-product-tag-unavailable": "Selected product tag unavailable",
  "post-missing-brand-suggestion": "Missing brand suggestion",
  "post-missing-product-suggestion": "Missing product suggestion",
  "post-starter-catalog-check-incomplete": "Starter catalog check incomplete",
  "post-photo-label-unrecognized": "Brand label not recognized in the photo",
  "post-barcode-not-visible": "No visible barcode in the photo",
  "post-barcode-unreadable": "No readable barcode",
  "post-barcode-no-match": "Barcode read but no catalog match",
  "post-barcode-catalog-unavailable": "Barcode catalog check unavailable",
  "post-barcode-ambiguous": "Multiple barcodes in one photo",
  "bookmark-confirmation-unavailable": "Saved change awaiting confirmation",
  "setup-photos": "Setup photo choices",
  "setup-photo-load": "Setup photos not loading",
  "saved-posts": "Saved photos", "saved-availability": "Availability of saved photos",
  "history-availability": "Availability of recently viewed photos", "caption-find": "Finding photos by caption", "device-history": "Device viewing history",
  "creator-page-stalled": "Creator page not loading",
  "photo-page-read-stalled": "Photo page not loading",
  "photo-image-load-failed": "Photo image not loading",
  "creator-browsing": "Finding a creator", "creator-credit": "Identifying the poster",
  following: "Following", "links-and-sharing": "Link or share button (unspecified)",
  "external-source": "Optional external sources", "photo-sharing": "Sharing a PENCHANT photo",
  "feedback-and-safety": "Feedback and safety", "availability-and-speed": "Availability and speed",
  "accessibility-and-layout": "Accessibility and layout",
});

const TOPIC_NEXT_CHECKS = Object.freeze({
  "sign-in": "Try signing in with a disposable account, then check whether it returns to the intended screen.",
  "setup-photos": "With a disposable first-time viewer, check which approved public photos are selectable; the complaint is not a catalog inventory.",
  "setup-photo-load": "Confirm the photo is approved before checking whether the image loads; retry only the unavailable images and confirm earlier choices stay.",
  "post-and-edit": "Post a photo without a retailer link, then edit its story and confirm the original photo stays attached.",
  "bookmark-confirmation-unavailable": "With a disposable viewer, recheck the confirmed Saved state before suggesting another bookmark change. Do not assume it was added or removed.",
  "find-and-browse": "Try the same search from the start, then refresh results without clearing the query or filter.",
  "saved-posts": "Save one photo, reopen the app, and check that it is still in Saved.",
  "saved-availability": "Check whether the saved photo is still visible and approved. Refresh its availability without saving it again; an unavailable photo is not proof the bookmark was removed.",
  "history-availability": "With device history explicitly turned on, recheck the viewed photo’s availability without clearing local history or modifying Saved.",
  "caption-find": "Find a known photo by a word only in its approved caption, then check that a covered caption cannot match.",
  "device-history": "With a disposable account, verify that viewing history starts off and clearing it does not remove Saves.",
  "creator-browsing": "Open a creator from a photo and check that the profile shows that person’s posts.",
  "creator-credit": "Open a branded photo and check that its poster’s profile and product brand stay separate.",
  following: "Follow one creator and confirm their next approved photo appears on Following.",
  "links-and-sharing": "Identify whether the affected button opens an optional source or shares a PENCHANT photo.",
  "external-source": "Check the optional source without opening it; separately verify a deliberate opening reaches the expected page.",
  "photo-sharing": "Open the shared PENCHANT photo as a permitted viewer; do not treat a retailer link as a shared photo.",
  "feedback-and-safety": "With a disposable account, confirm feedback stays private and only the operator can review it.",
  "availability-and-speed": "Separate a loading delay or read failure from a confirmed empty result before changing anything.",
  "accessibility-and-layout": "Try the affected screen at a narrow width with keyboard and screen-reader navigation.",
});

const STUDIO_FIRST_CHECKS = Object.freeze({
  "post:post-photo-transfer-rejected": "With a disposable creator, check the upload response, verify no post was saved, then retry a supported copy without clearing the caption.",
  "post:post-publish-unconfirmed": "With a disposable creator, check the profile for the original post before retrying. An unclear response does not mean publishing failed.",
  "post:post-publish-reminder-unavailable": "With a disposable creator, check whether the local reminder can be read after reopening Studio. Check their earlier posts before retrying; this warning does not say what the server saved.",
  "post:post-product-tag-unavailable": "With a disposable creator, discard only the unavailable product tag and check that the photo, caption, and source link stay. Submit only after reviewing the draft.",
  "post:post-missing-brand-suggestion": "Try the brand and a known alias. Check coverage separately from whether a photo and caption can be posted.",
  "post:post-starter-catalog-check-incomplete": "Keep the starter category selected and use a disposable draft to check the exact catalog lookup. Do not treat an incomplete read as evidence a product is missing.",
  "post:post-missing-product-suggestion": "Try the exact name or model under its selected brand. Separately verify that the photo can be published without a product tag.",
  "post:post-photo-label-unrecognized": "Check that manual brand entry and skipping product details are still available. A photo label miss does not show the upload failed or that the brand is missing from the catalog.",
  "post:post-barcode-not-visible": "Make it clear a separate photo can show the barcode, or leave optional product details blank. The absence of a barcode does not show the reader failed.",
  "post:post-barcode-unreadable": "Try a clearer photo with one visible barcode. Check that the caption and typed product search stay available if it cannot be read.",
  "post:post-barcode-no-match": "Verify the number against the selected brand’s catalog. Try manual search rather than treating no match as a broken upload.",
  "post:post-barcode-catalog-unavailable": "Verify the catalog lookup can be retried without replacing the photo or reopening the uploader. An unavailable catalog does not prove there is no match.",
  "post:post-barcode-ambiguous": "Try a photo with only one visible code and verify a multi-code photo does not tag a product automatically.",
});
const SECTION_NEXT_CHECKS = Object.freeze({
  ...STUDIO_FIRST_CHECKS,
  "post:post-edit-save-unconfirmed": "With a disposable creator, check whether the original post edit completed before retrying. Compare the latest approved caption and keep the unsent draft separate.",

  "account:account-profile-save-unconfirmed": "With a disposable viewer, check whether the original profile save completed before suggesting another submission. Keep feedback and profile edits separate.",

  "account:account-profile-editor-stalled": "With a disposable viewer, use Back or retry the profile read before editing. Confirm no draft or photo upload starts by itself.",

  "feed:for-you-feed-stalled": "With a disposable viewer, retry the feed read and confirm photos return before treating the community as empty.",
  "feed:following-feed-stalled": "With a disposable viewer, retry Following only and confirm For You and Saved stay available. Do not assume anyone was unfollowed.",

  "search:search-read-stalled": "With a disposable viewer, retry the Search read and check that the query and Photos filter are preserved. A read failure is not an empty result.",
  "search:search-no-matches": "Try the query against a known eligible photo and confirm the active filter; do not assume a network failure.",

  "account_setup:setup-photo-load": "Check that the listed photo is approved, then retry only the unavailable images and confirm earlier choices stay.",
  "account_setup:setup-photos": "Count distinct approved public photos with a disposable first-time viewer. Refresh the choices and check that only still-eligible picks remain.",
  "profile:caption-find": "In Profile → Saved, search by a word only in a bookmarked photo’s approved caption and check an unrelated bookmark is unchanged.",
  "saved_history:caption-find": "In Recently Viewed on the same device, search for a viewed photo by an approved caption word, not its title.",
  "saved_history:device-history": "Turn off or clear local Recently Viewed and check that deliberate bookmarks remain in Saved.",
  "saved_history:history-availability": "Recheck the viewed photo’s availability on this device without clearing local history or modifying Saved.",
  "profile:saved-availability": "In Saved, recheck photo availability before asking the viewer to save again. Confirm the bookmarked photo returns when available.",
  "category:caption-find": "Search inside the same Category by an approved caption word and confirm refreshing keeps the filter.",
  "brand:caption-find": "Search inside the same Brand by an approved caption word and make sure unrelated brands don’t appear.",
  "photo:photo-image-load-failed": "With a disposable viewer, retry only the image on an otherwise open photo page. Do not infer a missing post or a failed upload.",
  "photo:photo-page-read-stalled": "With a disposable viewer, retry the photo page before treating it as unavailable. Check that no Saved change was made.",
  "creator:creator-page-stalled": "With a disposable viewer, retry the creator profile and verify its posts before treating it as empty.",
  "creator:caption-find": "In the same creator profile, search by a whole approved caption word, then refresh and check both the filter and keyboard focus.",
  "creator:creator-browsing": "Open the creator from a photo, filter their posts, and check that Back preserves the filter.",
  "creator:creator-credit": "Compare the creator profile name and one branded photo: the product’s brand should never stand in for the poster.",

});

function markdownLedgerBrief(report) {
  const compared = report.exportCountsVerified === true;
  if (!compared && !report.exportCountVerified) throw new Error("A readable brief needs a verified receipt count.");
  const sectionLines = [];
  const topicLines = [];
  const triageLines = [];
  const manualReviewLines = [];
  const nextChecks = [];
  const checkedTopics = new Set();
  const priorities = compared
    ? report.currentSectionTopics.filter((row) => row.blockers.current || row.dislikes.current)
    : report.sectionTopicMentions.filter((row) => row.blocked || row.disliked);
  const targeted = new Set(priorities.filter(({ surface, topic }) => topic === "caption-find" &&
    SECTION_NEXT_CHECKS[surface + ":" + topic]).map(({ surface }) => surface));
  const searchHasSpecificCheck = priorities.some(({ surface, topic }) => surface === "search" &&
    ["search-read-stalled", "search-no-matches"].includes(topic));
  const followingHasSpecificCheck = priorities.some(({ surface, topic }) =>
    surface === "feed" && topic === "following-feed-stalled");
  const photoReadHasSpecificCheck = priorities.some(({ surface, topic }) => surface === "photo" && ["photo-page-read-stalled", "photo-image-load-failed"].includes(topic));
  const creatorReadHasSpecificCheck = priorities.some(({ surface, topic }) => surface === "creator" && topic === "creator-page-stalled");
  const editorHasSpecificCheck = priorities.some(({ surface, topic }) =>
    surface === "account" && ["account-profile-editor-stalled", "account-profile-save-unconfirmed"].includes(topic));
  const studioHasSpecificCheck = priorities.some(({ surface, topic }) => Boolean(STUDIO_FIRST_CHECKS[surface + ":" + topic]));
  const count = (row, key) => compared ? row[key + "s"].current : row[key === "blocker" ? "blocked" : "disliked"];
  const hasScopedCheck = (row) => Number(Boolean(SECTION_NEXT_CHECKS[row.surface + ":" + row.topic]));
  const scopedPriorities = [...priorities].sort((a, b) => count(b, "blocker") - count(a, "blocker") ||
    count(b, "dislike") - count(a, "dislike") || hasScopedCheck(b) - hasScopedCheck(a));
  for (const { topic, surface } of scopedPriorities) {
    const scopedKey = surface + ":" + topic;
    const scopedCheck = SECTION_NEXT_CHECKS[scopedKey];
    const checkKey = scopedCheck ? scopedKey : topic;
    const next = scopedCheck ?? TOPIC_NEXT_CHECKS[topic];
    // Keep broad counts intact; avoid suggesting the same investigation
    // twice if this section already has a more direct caption check.
    if (targeted.has(surface) && ["find-and-browse", "post-and-edit", "creator-browsing"].includes(topic)) continue;
    if (surface === "search" && searchHasSpecificCheck && ["find-and-browse", "availability-and-speed"].includes(topic)) continue;
    if (surface === "feed" && followingHasSpecificCheck && ["following", "availability-and-speed"].includes(topic)) continue;
    if (surface === "photo" && photoReadHasSpecificCheck && topic === "availability-and-speed") continue;
    if (surface === "creator" && creatorReadHasSpecificCheck && ["creator-browsing", "availability-and-speed"].includes(topic)) continue;
    if (surface === "account" && editorHasSpecificCheck && ["post-and-edit", "availability-and-speed"].includes(topic)) continue;
    if (surface === "post" && studioHasSpecificCheck && ["post-and-edit", "find-and-browse", "availability-and-speed"].includes(topic)) continue;
    if (checkedTopics.has(checkKey) || !next) continue;
    checkedTopics.add(checkKey);
    nextChecks.push(`- ${ledgerSectionLabel(surface)} / ${TOPIC_LABELS[topic]}: ${next}`);
    if (nextChecks.length === 3) break;
  }
  const formatWindow = ({ from, until }) => `${from ?? "All earlier receipts"} → ${until ?? "latest receipt"}`;
  const movement = (row) => `${row.current} now, ${row.previous} prior (${row.change > 0 ? "+" : ""}${row.change})`;
  if (compared) {
    for (const row of report.bySection) {
      sectionLines.push(`- ${KIND_LABELS[row.kind]} · ${ledgerSectionLabel(row.surface)}: ${movement(row)}`);
    }
    for (const row of report.topicMentions) {
      topicLines.push(`- ${TOPIC_LABELS[row.topic]}: ${movement(row)}`);
    }
    for (const row of report.unclassifiedBySection.filter((row) => row.current && row.kind !== "suggestion")) {
      manualReviewLines.push(`- ${KIND_LABELS[row.kind]} · ${ledgerSectionLabel(row.surface)}: ${movement(row)}.`);
    }
    for (const row of scopedPriorities.slice(0, 5)) {
      triageLines.push(`- ${ledgerSectionLabel(row.surface)} / ${TOPIC_LABELS[row.topic]}: blockers ${movement(row.blockers)}; dislikes ${movement(row.dislikes)}.`);
    }
  } else {
    for (const row of report.groups) {
      sectionLines.push(`- ${KIND_LABELS[row.kind]} · ${ledgerSectionLabel(row.surface)}: ${row.count}`);
    }
    for (const row of report.topicMentions) {
      topicLines.push(`- ${TOPIC_LABELS[row.topic]}: ${row.count} mention${row.count === 1 ? "" : "s"}`);
    }
    for (const row of report.unclassifiedBySection.filter((row) => row.kind !== "suggestion")) {
      manualReviewLines.push(`- ${KIND_LABELS[row.kind]} · ${ledgerSectionLabel(row.surface)}: ${row.count}.`);
    }
    for (const row of scopedPriorities.slice(0, 5)) {
      triageLines.push(`- ${ledgerSectionLabel(row.surface)} / ${TOPIC_LABELS[row.topic]}: blockers ${row.blocked}, dislikes ${row.disliked}.`);
    }
  }
  const unreported = compared ? report.priorIssueTypesNotRepeated : [];
  const unreportedLines = unreported.slice(0, 5).map(({ surface, topic, kind, previous }) =>
    `- ${KIND_LABELS[kind]} · ${ledgerSectionLabel(surface)} / ${TOPIC_LABELS[topic]}: 0 current receipts; ${previous} prior.`);
  const followUpLines = compared && unreported.length ? [
    "## Earlier feedback not repeated in this window",
    "",
    report.receipts.current === 0
      ? "No feedback was submitted in the current window. Check the earlier items before closing them."
      : "These specific reports weren’t repeated in the current receipts. Other feedback about the same screen can still be present.",
    "",
    ...unreportedLines,
    ...(unreported.length > 5 ? [`- ${unreported.length - 5} more group(s) in the counts-only comparison.`] : []),
    "",
  ] : [];
  return [
    "# Private PENCHANT feedback",
    "",
    `Window: ${formatWindow(report.window)}.`,
    ...(compared ? [`Prior window: ${formatWindow(report.previousWindow)}.`] : []),
    `Verified feedback receipts: ${compared ? movement(report.receipts) : report.total}.`,
    "",
    "## Where people got stuck or left feedback",
    "",
    ...(sectionLines.length ? sectionLines : ["No feedback receipts in the verified window."]),
    "",
    "## Where to investigate first",
    "",
    ...(triageLines.length ? triageLines : ["No topic-matched blockers or dislikes in the current receipts."]),
    "",
    "These are topic mentions, not confirmed causes; the section is where feedback was opened.",
    "",
    "## Blockers and dislikes to read privately",
    "",
    "These current receipts didn’t match a fixed topic. This counts feedback, not how many distinct problems exist.",
    "",
    ...(manualReviewLines.length ? manualReviewLines : ["None in the current window."]),
    "",
    ...followUpLines,
    "## Topics to review",
    "",
    ...(topicLines.length ? topicLines : ["No fixed-topic mentions in these receipts."]),
    `- Unclassified: ${compared ? movement(report.unclassified) : report.unclassified}`,
    "",
    "## Suggested first checks",
    "",
    "These are ways to investigate reported topics, not confirmed causes or fixes.",
    "",
    ...(nextChecks.length ? nextChecks : ["No category-based checks in this window. Review unmatched complaints privately if present."]),
    "",
    "Counts are feedback receipts, not distinct people. Topic mentions can overlap; changes do not establish that a problem was fixed.",
    "",
  ].join("\n");
}

// Check each file’s placement independently; a correct merged total must
// never allow swapped or mixed-window exports to produce a report.
export function compareSeparateLedgerExports(currentRows, previousRows, options) {
  if (!Array.isArray(currentRows) || !Array.isArray(previousRows)) {
    throw new Error("Expected two arrays of private Ledger entries.");
  }
  const compared = compareLedgerWindows([...currentRows, ...previousRows], options);
  const current = summarizeLedger(currentRows, { ...compared.window, expected: options.expected });
  const previous = summarizeLedger(previousRows, { ...compared.previousWindow, expected: options.expectedPrevious });
  if (current.rowsOutsideWindow || previous.rowsOutsideWindow) {
    throw new Error("Each separate export must contain receipts only from its own verified window.");
  }
  return compared;
}

function readRegularPriorExport(file) {
  const selected = lstatSync(file);
  if (!selected.isFile()) throw new Error("The prior export must be a regular file.");
  const flags = process.platform === "win32" ? "r"
    : constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const fd = openSync(file, flags);
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.dev !== selected.dev || opened.ino !== selected.ino) {
      throw new Error("The prior export changed before it could be opened.");
    }
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}

export function parseReportFlags(argv) {
  const options = {};
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (seen.has(flag)) throw new Error("Report option supplied more than once.");
    seen.add(flag);
    if (flag === "--include-text") {
      options.includeText = true;
      continue;
    }
    if (!["--from", "--until", "--expected", "--expected-previous", "--previous-export", "--format", "--input-format"].includes(flag) || i + 1 === argv.length) throw new Error("Unknown or incomplete report option.");
    const value = argv[++i];
    if (flag === "--input-format") {
      if (!["json", "csv"].includes(value)) throw new Error("Input format must be json or csv.");
      options.inputFormat = value;
    } else if (flag === "--format") {
      if (!["json", "markdown"].includes(value)) throw new Error("Report format must be json or markdown.");
      options.format = value;
    } else if (flag === "--previous-export") {
      if (!value || value.startsWith("-") || /[\r\n\0]/.test(value) ||
          /^[\\/]{2}|^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
        throw new Error("Use a local file for the prior export.");
      }
      options.previousExport = value;
    } else if (flag === "--expected" || flag === "--expected-previous") {
      if (!/^\d+$/.test(value)) throw new Error("Expected count must be a non-negative integer.");
      options[flag === "--expected" ? "expected" : "expectedPrevious"] = Number(value);
    } else {
      options[flag.slice(2)] = value;
    }
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const options = parseReportFlags(process.argv.slice(2));
    if (options.inputFormat === "csv" && (options.includeText || options.expected === undefined)) {
      throw new Error("CSV reports require a verified count and cannot print comments.");
    }
    if (options.format === "markdown" && (options.includeText || options.expected === undefined)) {
      throw new Error("A readable brief requires a verified count and cannot include comments.");
    }
    if (options.previousExport !== undefined && (options.includeText || options.expected === undefined ||
        options.expectedPrevious === undefined || options.from === undefined || options.until === undefined)) {
      throw new Error("Separate exports require verified counts, both bounds, and count-only output.");
    }
    const decode = options.inputFormat === "csv" ? parseLedgerCsv : JSON.parse;
    const rows = decode(readFileSync(0, "utf8"));
    let report;
    if (options.previousExport !== undefined) {
      const previousRows = decode(readRegularPriorExport(options.previousExport));
      report = compareSeparateLedgerExports(rows, previousRows, options);
    } else {
      report = options.expectedPrevious === undefined ? summarizeLedger(rows, options) : compareLedgerWindows(rows, options);
    }
    process.stdout.write(options.format === "markdown" ? markdownLedgerBrief(report) : JSON.stringify(report, null, 2) + "\n");
  } catch {
    // A JSON parser may incorporate raw message fragments into an error.
    process.stderr.write("Couldn’t summarize the Ledger export. Check the window, row count, IDs, and input format. No entries were printed.\n");
    process.exitCode = 1;
  }
}
