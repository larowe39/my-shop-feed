import { statfsSync } from "node:fs";
import { tmpdir } from "node:os";

const MiB = 1024n * 1024n;
const floors = Object.freeze({
  browser: { bytes: 128n * MiB, slots: 5_000n },
  native: { bytes: 256n * MiB, slots: 8_000n },
});

const positive = (value) => typeof value === "bigint" && value > 0n;
const available = (value) => typeof value === "bigint" && value >= 0n;

// Capacity can still change after this check. Unknown counters (including
// filesystems that report no inode count) are not evidence of exhaustion.
export function inspectOfflineScratch(kind, { base = tmpdir(), inspect = statfsSync } = {}) {
  const floor = floors[kind];
  if (!floor) throw new Error("Unrecognized offline check");
  let report;
  try { report = inspect(base, { bigint: true }); }
  catch { return { outcome: "unknown", problems: [] }; }
  const bytes = positive(report?.bsize) && available(report?.bavail) ? report.bsize * report.bavail : null;
  const slots = positive(report?.files) && available(report?.ffree) ? report.ffree : null;
  const problems = [];
  if (bytes !== null && bytes < floor.bytes) problems.push("not enough free space");
  if (slots !== null && slots < floor.slots) problems.push("not enough free file slots");
  return { outcome: problems.length ? "insufficient" : bytes === null && slots === null ? "unknown" : "ready", problems };
}

export function requireOfflineScratch(kind, options) {
  const result = inspectOfflineScratch(kind, options);
  if (result.outcome === "insufficient") {
    throw new Error(`Offline ${kind} check not started: ${result.problems.join(" and ")} in temporary storage. Clear completed local exports or choose a roomier temporary location, then retry only missing checks.`);
  }
  return result;
}
