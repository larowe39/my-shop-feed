import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sha40 = /^[a-f0-9]{40}$/;
const limit = 128 * 1024;
const validTime = (row) => {
  if (typeof row.at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(row.at)) return null;
  const time = Date.parse(row.at);
  return Number.isFinite(time) && new Date(time).toISOString() === row.at ? time : null;
};
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const keysMatch = (value, keys) => object(value) && Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

// This checks completeness and internal consistency of a local receipt.
// It is not a signature or proof that a physical device or hosted site ran.
export function verifyPilotReceipt(raw, sourceSha, expectedSuites) {
  if (!sha40.test(sourceSha ?? "") || !Array.isArray(expectedSuites) || !expectedSuites.length ||
      expectedSuites.length !== new Set(expectedSuites).size) return "invalid_expectation";
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > limit || !raw.endsWith("\n")) return "incomplete_receipt";
  let rows;
  try { rows = raw.slice(0, -1).split("\n").map((line) => JSON.parse(line)); }
  catch { return "malformed_receipt"; }
  if (!keysMatch(rows[0], ["event", "sourceSha"]) || rows[0].event !== "source" || rows[0].sourceSha !== sourceSha) return "wrong_revision";
  if (rows.length !== 1 + 2 * expectedSuites.length) return "wrong_coverage";
  let previous = -Infinity;
  for (const [index, suite] of expectedSuites.entries()) {
    const start = rows[1 + 2 * index];
    const finish = rows[2 + 2 * index];
    if (!keysMatch(start, ["event", "suite", "at"]) ||
        !keysMatch(finish, ["event", "suite", "at", "durationMs", "status"]) ||
        start.event !== "started" || finish.event !== "finished" ||
        start.suite !== suite || finish.suite !== suite || !Number.isSafeInteger(finish.durationMs) ||
        finish.durationMs < 0) return "wrong_coverage";
    const started = validTime(start);
    const finished = validTime(finish);
    if (started === null || finished === null || started < previous || finished < started) return "invalid_time";
    if (finish.status !== "passed") return "check_did_not_pass";
    previous = finished;
  }
  return "passed";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [sourceSha, group, file, ...extra] = process.argv.slice(2);
  try {
    if (!sha40.test(sourceSha ?? "") || !group || !file || extra.length) {
      console.error("Usage: node scripts/inspect-pilot-receipt.mjs <Git SHA> <fixture group> <receipt.ndjson>");
      process.exitCode = 2;
    } else {
      const { selectChecks } = await import("./pilot-regressions.mjs");
      const { names } = selectChecks(["--group", group]);
      const fileInfo = statSync(file);
      const result = !fileInfo.isFile() || fileInfo.size > limit
        ? "incomplete_receipt" : verifyPilotReceipt(readFileSync(file, "utf8"), sourceSha, names);
      if (result === "passed") console.log(`${names.length} passes for one exact revision (isolated browser only).`);
      else { console.error("Receipt did not establish a complete pass:", result); process.exitCode = 1; }
    }
  } catch { console.error("Could not read or select that fixture receipt."); process.exitCode = 2; }
}
