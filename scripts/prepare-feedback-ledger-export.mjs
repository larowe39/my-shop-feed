import { buildLedgerComparisonSql, buildLedgerSnapshotSql } from "../lib/feedbackLedgerSnapshot.mjs";

try {
  const [first, from, second, until, ...extra] = process.argv.slice(2);
  const compare = extra.length === 1 && extra[0] === "--compare";
  if (first !== "--from" || second !== "--until" || (extra.length && !compare)) throw new Error("Expected a fixed window.");
  process.stdout.write((compare ? buildLedgerComparisonSql : buildLedgerSnapshotSql)({ from, until }));
} catch {
  process.stderr.write("Expected --from and --until in UTC, with the end after the start. No query was printed.\n");
  process.exitCode = 1;
}
