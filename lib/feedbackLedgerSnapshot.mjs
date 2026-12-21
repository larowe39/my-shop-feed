export const LEDGER_SNAPSHOT_ROW_LIMIT = 500;
export const LEDGER_SNAPSHOT_INPUT_LIMIT = 8 * 1024 * 1024;
const VERSION = "penchant-private-ledger-window-v1";
const UTC = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/;
const SNAPSHOT_KEYS = ["version", "from", "until", "closed", "overflow", "expected", "rows"];
const RECORD_KEYS = ["id", "surface", "kind", "body", "created_at"];

function canonicalUtc(value) {
  if (typeof value !== "string" || value.startsWith("0000") || !UTC.test(value)) throw new Error("Use an exact UTC boundary.");
  const expected = value.length === 20 ? value.slice(0, -1) + ".000Z" : value;
  if (new Date(value).toISOString() !== expected) throw new Error("Use a real UTC date and time.");
  return expected;
}

function validateWindow({ from, until }) {
  const start = canonicalUtc(from);
  const end = canonicalUtc(until);
  if (end <= start) throw new Error("End must be later than start.");
  return { from: start, until: end };
}

// This emits one SELECT for a separately authorized operator. It doesn't
// connect, issue credentials, create a database object, or change a grant.
export function buildLedgerSnapshotSql(bounds) {
  const { from, until } = validateWindow(bounds);
  return `-- Private operator-only export. Do not post the result in chat.
with requested as (
  select timestamptz '${from}' as start_at,
         timestamptz '${until}' as end_at
), eligible as materialized (
  select l.id, l.surface, l.kind, l.body, l.created_at
  from public.feedback_ledger l cross join requested r
  where r.end_at <= pg_catalog.now()
    and l.created_at >= r.start_at and l.created_at < r.end_at
  order by l.created_at, l.id
  limit ${LEDGER_SNAPSHOT_ROW_LIMIT + 1}
), result as (
  select count(*) as observed,
         coalesce(jsonb_agg(to_jsonb(e) order by e.created_at, e.id), '[]'::jsonb) as entries
  from eligible e
)
select jsonb_build_object(
  'version', '${VERSION}', 'from', '${from}', 'until', '${until}',
  'closed', r.end_at <= pg_catalog.now(),
  'overflow', result.observed > ${LEDGER_SNAPSHOT_ROW_LIMIT},
  'expected', case when r.end_at <= pg_catalog.now() and result.observed <= ${LEDGER_SNAPSHOT_ROW_LIMIT}
                   then result.observed else null end,
  'rows', case when r.end_at <= pg_catalog.now() and result.observed <= ${LEDGER_SNAPSHOT_ROW_LIMIT}
               then result.entries else '[]'::jsonb end
) as ledger_window
from requested r cross join result;
`;
}

function exactKeys(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

// Match the window the operator requested, not merely the dates in the file.
// A SQL-editor JSON export may wrap the single column in a one-row array.
export function readLedgerSnapshot(input, bounds, separatelyExpected) {
  const requested = validateWindow(bounds);
  const envelope = Array.isArray(input) && input.length === 1 && exactKeys(input[0], ["ledger_window"])
    ? input[0].ledger_window : input;
  if (!exactKeys(envelope, SNAPSHOT_KEYS) || envelope.version !== VERSION ||
      envelope.closed !== true || envelope.overflow !== false ||
      envelope.from !== requested.from || envelope.until !== requested.until ||
      !Number.isSafeInteger(envelope.expected) || envelope.expected < 0 ||
      envelope.expected > LEDGER_SNAPSHOT_ROW_LIMIT ||
      !Array.isArray(envelope.rows) || envelope.rows.length !== envelope.expected ||
      (separatelyExpected !== undefined && separatelyExpected !== envelope.expected) ||
      !envelope.rows.every((row) => exactKeys(row, RECORD_KEYS))) {
    throw new Error("Invalid, incomplete or open Ledger snapshot.");
  }
  return { rows: envelope.rows, ...requested, expected: envelope.expected };
}

const COMPARISON_VERSION = "penchant-private-ledger-comparison-v1";

function adjacentLedgerWindows(bounds) {
  const current = validateWindow(bounds);
  const milliseconds = Date.parse(current.until) - Date.parse(current.from);
  const previous = validateWindow({
    from: new Date(Date.parse(current.from) - milliseconds).toISOString(),
    until: current.from,
  });
  return { current, previous };
}

export function buildLedgerComparisonSql(bounds) {
  const { current, previous } = adjacentLedgerWindows(bounds);
  const subquery = (window) => buildLedgerSnapshotSql(window).trimEnd().replace(/;$/, "");
  // Both subqueries are within one statement. If either one is not fully
  // usable the result hides both windows, not just the failed one.
  return `-- Private operator-only comparison. Do not post the result in chat.
with current_window as materialized (
${subquery(current)}
), previous_window as materialized (
${subquery(previous)}
), verified as (
  select c.ledger_window as current_snapshot, p.ledger_window as previous_snapshot,
         ((c.ledger_window->>'closed')::boolean and not (c.ledger_window->>'overflow')::boolean
          and (p.ledger_window->>'closed')::boolean and not (p.ledger_window->>'overflow')::boolean) as ready
  from current_window c cross join previous_window p
)
select jsonb_build_object(
  'version', '${COMPARISON_VERSION}', 'ready', ready,
  'current', case when ready then current_snapshot else null end,
  'previous', case when ready then previous_snapshot else null end
) as ledger_comparison
from verified;
`;
}

export function readLedgerSnapshotComparison(input, bounds, expected, expectedPrevious) {
  const windows = adjacentLedgerWindows(bounds);
  const pair = Array.isArray(input) && input.length === 1 && exactKeys(input[0], ["ledger_comparison"])
    ? input[0].ledger_comparison : input;
  if (!exactKeys(pair, ["version", "ready", "current", "previous"]) ||
      pair.version !== COMPARISON_VERSION || pair.ready !== true) {
    throw new Error("Invalid or incomplete Ledger comparison.");
  }
  return {
    current: readLedgerSnapshot(pair.current, windows.current, expected),
    previous: readLedgerSnapshot(pair.previous, windows.previous, expectedPrevious),
  };
}

export const LEDGER_SNAPSHOT_SERIES_LIMIT = 4;

function singleWindowEntry(input) {
  if (exactKeys(input, ["ledger_window"])) return input.ledger_window;
  if (Array.isArray(input) && input.length === 1 && exactKeys(input[0], ["ledger_window"])) {
    return input[0].ledger_window;
  }
  return input;
}

// A series is several separately read snapshots. Require the exact
// requested outer bounds and each adjacent closed interval in order.
export function readLedgerSnapshotSeries(input, bounds, separatelyExpected) {
  const desired = validateWindow(bounds);
  if (!Array.isArray(input) || input.length < 1 || input.length > LEDGER_SNAPSHOT_SERIES_LIMIT) {
    throw new Error("Expected one to four private snapshot windows.");
  }
  let start = desired.from;
  let total = 0;
  const windows = [];
  for (const value of input) {
    const entry = singleWindowEntry(value);
    if (!exactKeys(entry, SNAPSHOT_KEYS) || entry.from !== start || entry.until > desired.until) {
      throw new Error("Snapshot windows must be adjacent and within the requested bounds.");
    }
    const window = readLedgerSnapshot(entry, { from: start, until: entry.until });
    total += window.expected;
    windows.push(window);
    start = window.until;
  }
  if (start !== desired.until || (separatelyExpected !== undefined && separatelyExpected !== total)) {
    throw new Error("Snapshot windows do not cover the requested report.");
  }
  return { windows, ...desired, expected: total };
}
