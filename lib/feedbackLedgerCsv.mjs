// Operator-only local export format. Reject extra columns instead of
// ingesting identities, arbitrary metadata, or a different table's export.
const COLUMNS = ["id", "surface", "kind", "body", "created_at"];

function readCsvRows(input) {
  const rows = [];
  let fields = [];
  let field = "";
  let state = "plain";
  const joinField = () => {
    fields.push(field);
    field = "";
    state = "plain";
  };
  const joinRow = () => {
    joinField();
    rows.push(fields);
    fields = [];
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (state === "quoted") {
      if (char !== '"') field += char;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else state = "closed";
    } else if (char === ",") {
      joinField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r") {
        if (input[i + 1] !== "\n") throw new Error("Invalid CSV line ending.");
        i++;
      }
      joinRow();
    } else {
      if (state === "closed") throw new Error("Invalid CSV quoted field.");
      if (char === '"') {
        if (field) throw new Error("Invalid CSV quoted field.");
        state = "quoted";
      } else field += char;
    }
  }
  if (state === "quoted") throw new Error("Unterminated CSV quoted field.");
  if (field || fields.length || state === "closed") joinRow();
  return rows;
}

function normalizeExplicitTimestamp(value) {
  // PostgreSQL CSV can use a space and omit an explicit zero minute offset.
  // Keep the original precision and let the report validate the actual date.
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(Z|[+-]\d{2})(?::?(\d{2}))?$/.exec(value);
  if (!match || (match[3] === "Z" && match[4])) return value;
  const [, date, time, offset, minutes] = match;
  return date + "T" + time + (offset === "Z" ? offset : offset + ":" + (minutes ?? "00"));
}

export function parseLedgerCsv(input) {
  if (typeof input !== "string") throw new Error("Expected a CSV export.");
  const [header, ...rows] = readCsvRows(input.replace(/^\uFEFF/, ""));
  if (!header || header.length !== COLUMNS.length || new Set(header).size !== COLUMNS.length ||
      !COLUMNS.every((name) => header.includes(name))) throw new Error("Unexpected Ledger CSV columns.");
  return rows.map((fields) => {
    if (fields.length !== COLUMNS.length) throw new Error("Unexpected Ledger CSV row width.");
    const row = Object.fromEntries(header.map((name, i) => [name, fields[i]]));
    return { ...row, created_at: normalizeExplicitTimestamp(row.created_at) };
  });
}
