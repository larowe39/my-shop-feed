// Only read an authorized local export or fabricated fixtures. No network,
// credentials, or public destinations. Default reports contain counts only.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ledgerTopicMentions } from "../lib/feedbackTopics.mjs";
import { LEDGER_KINDS, LEDGER_MAX_LENGTH, LEDGER_SURFACES } from "../lib/feedbackLedger.ts";

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
function epoch(value, label) {
  const ts = typeof value === "string" && TIMESTAMP.test(value) ? Date.parse(value) : NaN;
  if (!Number.isFinite(ts)) throw new Error(`${label} must be an ISO timestamp with a timezone.`);
  return ts;
}

export function summarizeLedger(rows, { from, until, expected, includeText = false } = {}) {
  if (!Array.isArray(rows)) throw new Error("Expected a JSON array of private Ledger entries.");
  const start = from === undefined ? -Infinity : epoch(from, "Window start");
  const end = until === undefined ? Infinity : epoch(until, "Window end");
  if (end <= start) throw new Error("Window end must be after the start.");
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 0)) {
    throw new Error("Expected count must be a non-negative integer.");
  }
  const byKind = Object.fromEntries(LEDGER_KINDS.map((kind) => [kind, 0]));
  const seen = new Set();
  const grouped = new Map();
  const topics = new Map();
  let unclassified = 0;
  let total = 0;
  for (const row of rows) {
    if (!row || !LEDGER_SURFACES.includes(row.surface) || !LEDGER_KINDS.includes(row.kind) ||
      typeof row.body !== "string" || !row.body.trim() || row.body.length > LEDGER_MAX_LENGTH) {
      throw new Error("Invalid Ledger record; no partial summary produced.");
    }
    const created = epoch(row.created_at, "Entry timestamp");
    if (row.id !== undefined) {
      if (typeof row.id !== "string" || !UUID.test(row.id)) throw new Error("Unexpected Ledger entry ID.");
      const id = row.id.toLowerCase();
      if (seen.has(id)) throw new Error("Duplicate Ledger entry in export; no partial summary produced.");
      seen.add(id);
    } else if (expected !== undefined) {
      throw new Error("Verified exports require an ID on every row to detect overlapping pages.");
    }

    if (created < start || created >= end) continue;
    total++;
    byKind[row.kind]++;
    const mentions = ledgerTopicMentions(row.body);
    if (!mentions.length) unclassified++;
    for (const topic of mentions) {
      if (!topics.has(topic)) topics.set(topic, { topic, count: 0, blocked: 0, disliked: 0, suggestion: 0 });
      const bucket = topics.get(topic);
      bucket.count++;
      bucket[row.kind]++;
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
      entries: entries.sort((a, b) => b.created - a.created).map(({ at, text }) => ({ at, text })),
    } : {}),
  }));
  groups.sort((a, b) => priorities[a.kind] - priorities[b.kind] || b.count - a.count || a.surface.localeCompare(b.surface));
  const topicMentions = [...topics.values()].sort((a, b) =>
    b.blocked - a.blocked || b.count - a.count || a.topic.localeCompare(b.topic));
  return { total, unclassified, topicMentions, rowsOutsideWindow: rows.length - total, window: { from: from ?? null, until: until ?? null },
    exportCountVerified: expected !== undefined, byKind, groups };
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
    if (!["--from", "--until", "--expected"].includes(flag) || i + 1 === argv.length) throw new Error("Unknown or incomplete report option.");
    const value = argv[++i];
    if (flag === "--expected") {
      if (!/^\d+$/.test(value)) throw new Error("Expected count must be a non-negative integer.");
      options.expected = Number(value);
    } else {
      options[flag.slice(2)] = value;
    }
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const options = parseReportFlags(process.argv.slice(2));
    const rows = JSON.parse(readFileSync(0, "utf8"));
    process.stdout.write(JSON.stringify(summarizeLedger(rows, options), null, 2) + "\n");
  } catch {
    // A JSON parser may incorporate raw message fragments into an error.
    process.stderr.write("Couldn’t summarize the Ledger export. Check the window, row count, IDs, and input format. No entries were printed.\n");
    process.exitCode = 1;
  }
}
