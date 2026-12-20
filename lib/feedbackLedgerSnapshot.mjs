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
