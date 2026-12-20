import { pathToFileURL } from "node:url";
import { selectChecks } from "./pilot-regressions.mjs";

const allowedOutcomes = new Set(["passed", "failed", "interrupted"]);
const names = selectChecks(["--group", "photoLedPilotRehearsal"]).names;
const sha = /^[0-9a-f]{40}$/;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const parseTime = (raw) => typeof raw === "string" && stamp.test(raw) ? Date.parse(raw) : NaN;

export function summarizePhotoPilotEvidence(text, revision) {
  if (!sha.test(revision ?? "")) throw new Error("Provide one exact, full checkout revision.");
  if (typeof text !== "string" || text.length > 16_384) throw new Error("Provide just the isolated photo pilot evidence.");
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0 || lines.length > 1 + names.length * 2) throw new Error("Unexpected number of evidence events.");
  let events;
  try {
    events = lines.map((line) => JSON.parse(line));
  } catch {
    throw new Error("The pilot evidence is incomplete or not valid NDJSON.");
  }
  const [source, ...checks] = events;
  if (source?.event !== "source" || source?.sourceSha !== revision) throw new Error("The evidence revision does not match.");
  const outcomes = [];
  let offset = 0;
  let lastFinish = -Infinity;
  for (const suite of names) {
    const started = checks[offset];
    const finished = checks[offset + 1];
    if (!started) {
      outcomes.push({ suite, state: "not-run" });
      continue;
    }
    const start = parseTime(started.at);
    if (started.event !== "started" || started.suite !== suite || !Number.isFinite(start) || start < lastFinish) {
      throw new Error("The pilot start events are not in the expected order.");
    }
    offset++;
    if (!finished) {
      outcomes.push({ suite, state: "unfinished" });
      continue;
    }
    const end = parseTime(finished.at);
    if (finished.event !== "finished" || finished.suite !== suite || !Number.isFinite(end) || end < start ||
        !Number.isSafeInteger(finished.durationMs) || finished.durationMs < 0 || !allowedOutcomes.has(finished.status)) {
      throw new Error("A pilot finish event is invalid.");
    }
    offset++;
    lastFinish = end;
    outcomes.push({ suite, state: finished.status, fixtureElapsedMs: finished.durationMs });
    if (finished.status === "interrupted" && offset !== checks.length) throw new Error("Unexpected events after an interruption.");
  }
  if (offset !== checks.length) throw new Error("Unexpected extra pilot evidence.");
  return {
    revision, complete: outcomes.every((outcome) => outcome.state === "passed"), cases: outcomes,
    physicalDeviceVerified: false, hostedStagingVerified: false,
  };
}

async function main() {
  const [flag, revision, ...extra] = process.argv.slice(2);
  if (flag !== "--revision" || !revision || extra.length) {
    throw new Error("Use: node scripts/summarize-photo-pilot-evidence.mjs --revision SHA");
  }
  const chunks = [];
  let total = 0;
  for await (const bytes of process.stdin) {
    total += bytes.length;
    if (total > 16_384) throw new Error("Provide just the isolated photo pilot evidence.");
    chunks.push(bytes);
  }
  const output = summarizePhotoPilotEvidence(Buffer.concat(chunks).toString("utf8"), revision);
  console.log(JSON.stringify(output, null, 2));
  if (!output.complete) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
