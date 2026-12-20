// Use only with an authorized local export or fabricated fixtures. This
// reads stdin, makes no network calls, and sends nothing automatically.
import { readFileSync } from "node:fs";
import { LEDGER_KINDS, LEDGER_SURFACES } from "../lib/feedbackLedger.ts";

const rows = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(rows)) throw new Error("Expected a JSON array of private Ledger entries.");
const grouped = new Map();
for (const row of rows) {
  if (!row || !LEDGER_SURFACES.includes(row.surface) || !LEDGER_KINDS.includes(row.kind) ||
    typeof row.body !== "string" || !Number.isFinite(Date.parse(row.created_at))) {
    throw new Error("Unexpected Ledger record; no partial summary produced.");
  }
  const key = row.surface + ":" + row.kind;
  if (!grouped.has(key)) grouped.set(key, { surface: row.surface, kind: row.kind, entries: [] });
  grouped.get(key).entries.push({ at: row.created_at, text: row.body });
}
const groups = [...grouped.values()].map(({ surface, kind, entries }) => ({
  surface, kind, count: entries.length, entries: entries.sort((a, b) => b.at.localeCompare(a.at)),
}));
groups.sort((a, b) => b.count - a.count || a.surface.localeCompare(b.surface) || a.kind.localeCompare(b.kind));
process.stdout.write(JSON.stringify({ total: rows.length, groups }, null, 2) + "\n");
