// Aggregate only local isolated browser-suite receipts, never user records.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const SUITE = /^[a-zA-Z][a-zA-Z0-9]{0,79}$/;

export function summarizePilotEvidence(files) {
  if (!Array.isArray(files) || !files.length || files.some((file) => typeof file !== "string")) {
    throw new Error("Expected at least one local receipt file.");
  }
  const statuses = { passed: 0, failed: 0, interrupted: 0 };
  const intervals = [];
  const seen = new Map();
  const unfinished = new Set();
  const endedStarts = new Set();
  for (const file of files) {
    let open = null;
    let lastEnd = -Infinity;
    const inFile = new Set();
    for (const line of file.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      const at = row && typeof row.at === "string" && UTC.test(row.at) ? Date.parse(row.at) : NaN;
      if (!row || typeof row.suite !== "string" || !SUITE.test(row.suite) || !Number.isFinite(at) || new Date(at).toISOString() !== row.at) {
        throw new Error("Malformed receipt row.");
      }
      if (row.event === "started") {
        if (Object.keys(row).length !== 3 || open || at < lastEnd || inFile.has(row.suite)) {
          throw new Error("Unexpected receipt start.");
        }
        open = { suite: row.suite, at };
        inFile.add(row.suite);
      } else if (row.event === "finished") {
        if (Object.keys(row).length !== 5 || !open || row.suite !== open.suite || at < open.at ||
            typeof row.status !== "string" || !Object.hasOwn(statuses, row.status) || !Number.isSafeInteger(row.durationMs) || row.durationMs < 0) {
          throw new Error("Unexpected receipt finish.");
        }
        const key = JSON.stringify([row.suite, open.at, at]);
        const before = seen.get(key);
        if (before && (before.status !== row.status || before.durationMs !== row.durationMs)) {
          throw new Error("Conflicting duplicate receipt.");
        }
        if (!before) {
          seen.set(key, { status: row.status, durationMs: row.durationMs });
          statuses[row.status]++;
          intervals.push([open.at, at]);
        }
        endedStarts.add(JSON.stringify([open.suite, open.at]));
        lastEnd = at;
        open = null;
      } else {
        throw new Error("Unknown receipt event.");
      }
    }
    if (open) unfinished.add(JSON.stringify([open.suite, open.at]));
  }
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let window;
  let coveredMs = 0;
  for (const interval of intervals) {
    if (!window || interval[0] > window[1]) {
      if (window) coveredMs += window[1] - window[0];
      window = [...interval];
    } else window[1] = Math.max(window[1], interval[1]);
  }
  if (window) coveredMs += window[1] - window[0];
  const unfinishedStarts = [...unfinished].filter((key) => !endedStarts.has(key)).length;
  return { scope: "finished local browser suites only", statuses, unfinishedStarts, coveredMs };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const paths = process.argv.slice(2);
    if (paths.some((path) => !path.endsWith(".ndjson"))) throw new Error("Expected local NDJSON receipts.");
    process.stdout.write(JSON.stringify(summarizePilotEvidence(paths.map((path) => readFileSync(path, "utf8"))), null, 2) + "\n");
  } catch {
    process.stderr.write("Could not summarize the local browser receipts. No partial totals were printed.\n");
    process.exitCode = 1;
  }
}
