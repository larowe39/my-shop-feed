// Aggregate only local isolated browser-suite receipts, never user records.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { selectChecks } from "./pilot-regressions.mjs";

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const SHA = /^[a-f0-9]{40}$/;
const SUITE = /^[a-zA-Z][a-zA-Z0-9]{0,79}$/;

export function summarizePilotEvidence(files, { requiredRevision, requiredSuites } = {}) {
  if (requiredRevision !== undefined && !SHA.test(requiredRevision)) throw new Error("Invalid required revision.");
  if (!Array.isArray(files) || !files.length || files.some((file) => typeof file !== "string")) {
    throw new Error("Expected at least one local receipt file.");
  }
  if (requiredSuites !== undefined && (!requiredRevision || !Array.isArray(requiredSuites) ||
    !requiredSuites.length || requiredSuites.some((name) => typeof name !== "string" || !SUITE.test(name)) ||
    new Set(requiredSuites).size !== requiredSuites.length)) {
    throw new Error("Expected distinct required suites and an exact revision.");
  }
  const latest = new Map();
  function observe(suite, start, status) {
    if (!requiredSuites?.includes(suite)) return;
    const previous = latest.get(suite);
    // Copies of unfinished receipts do not supersede a finish for the same attempt.
    if (!previous || start > previous.start || (start === previous.start && status !== "unfinished")) {
      latest.set(suite, { start, status });
    }
  }
  const statuses = { passed: 0, failed: 0, interrupted: 0 };
  const intervals = [];
  const seen = new Map();
  const unfinished = new Set();
  for (const file of files) {
    let open = null;
    let lastEnd = -Infinity;
    let sourceSha = null;
    let sawRow = false;
    const inFile = new Set();
    for (const line of file.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      if (row?.event === "source") {
        if (sawRow || Object.keys(row).length !== 2 || typeof row.sourceSha !== "string" || !SHA.test(row.sourceSha)) {
          throw new Error("Invalid source header.");
        }
        sourceSha = row.sourceSha;
        sawRow = true;
        continue;
      }
      sawRow = true;
      if (requiredRevision && sourceSha !== requiredRevision) throw new Error("Receipt is not bound to the required revision.");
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
        const key = JSON.stringify([sourceSha, row.suite, open.at]);
        const before = seen.get(key);
        if (before && (before.end !== at || before.status !== row.status || before.durationMs !== row.durationMs)) {
          throw new Error("Conflicting duplicate receipt.");
        }
        if (!before) {
          seen.set(key, { end: at, status: row.status, durationMs: row.durationMs });
          statuses[row.status]++;
          intervals.push([open.at, at]);
        }
        observe(row.suite, open.at, row.status);
        lastEnd = at;
        open = null;
      } else {
        throw new Error("Unknown receipt event.");
      }
    }
    if (requiredRevision && sourceSha !== requiredRevision) throw new Error("Receipt is not bound to the required revision.");
    if (open) {
      unfinished.add(JSON.stringify([sourceSha, open.suite, open.at]));
      observe(open.suite, open.at, "unfinished");
    }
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
  const unfinishedStarts = [...unfinished].filter((key) => !seen.has(key)).length;
  const required = requiredSuites?.map((suite) => ({ suite, status: latest.get(suite)?.status ?? "missing" }));
  return { scope: "finished local browser suites only", statuses, unfinishedStarts, coveredMs,
    ...(requiredRevision === undefined ? {} : { sourceSha: requiredRevision }),
    ...(required === undefined ? {} : { gate: { passed: required.every(({ status }) => status === "passed"), required } }) };
}

// Plan only. Do not guess whether an unfinished receipt has a live runner,
// write to an old receipt, or accept evidence from a different revision.
export function planPilotEvidenceResume(files, { requiredRevision, requiredSuites } = {}) {
  if (!requiredRevision || !requiredSuites?.length) throw new Error("A resume plan needs an exact revision and selected checks.");
  const summary = summarizePilotEvidence(files, { requiredRevision, requiredSuites });
  const retry = summary.gate.required.filter(({ status }) => status !== "passed");
  return {
    scope: "same-revision local browser resume plan only",
    sourceSha: summary.sourceSha,
    browserChecksComplete: summary.gate.passed,
    verified: summary.gate.required.filter(({ status }) => status === "passed").map(({ suite }) => suite),
    remaining: retry,
    confirmOldRunnerStopped: retry.some(({ status }) => status === "unfinished"),
    runnerArgs: retry.length ? [
      ...retry.flatMap(({ suite }) => ["--suite", suite]),
      "--keep-going", "--evidence-for", summary.sourceSha,
    ] : [],
    newEvidenceFileRequired: retry.length > 0,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    let requiredRevision;
    let resumePlan = false;
    const selection = [];
    const files = [];
    while (args.length) {
      const token = args.shift();
      if (token === "--resume-plan" && !resumePlan) {
        resumePlan = true;
      } else if (token === "--require-revision") {
        if (requiredRevision !== undefined || !SHA.test(args[0] ?? "")) throw new Error("Invalid required revision.");
        requiredRevision = args.shift();
      } else if (token === "--require-group" || token === "--require-suite") {
        const name = args.shift();
        if (!SUITE.test(name ?? "")) throw new Error("Invalid required check.");
        selection.push(token === "--require-group" ? "--group" : "--suite", name);
      } else if (!token.startsWith("-") && token.endsWith(".ndjson")) {
        files.push(token);
      } else {
        throw new Error("Expected local NDJSON receipts.");
      }
    }
    const requiredSuites = selection.length ? selectChecks(selection).names : undefined;
    const receipts = files.map((path) => readFileSync(path, "utf8"));
    const options = { requiredRevision, requiredSuites };
    const summary = resumePlan ? planPilotEvidenceResume(receipts, options) : summarizePilotEvidence(receipts, options);
    process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
    // Distinguish incomplete, valid evidence from invalid input (which emits no report).
    if (summary.gate && !summary.gate.passed) process.exitCode = 2;
  } catch {
    process.stderr.write("Could not summarize the local browser receipts. No partial totals were printed.\n");
    process.exitCode = 1;
  }
}
