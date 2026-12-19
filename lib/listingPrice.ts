const DOLLAR_AMOUNT = /^\$?\s*(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;

function parseDollarAmount(value: string) {
  const parts = DOLLAR_AMOUNT.exec(value);
  if (!parts) return null;
  return { dollars: parts[1].replace(/,/g, ""), fraction: parts[2] ?? "" };
}

/** Existing listing prices are USD unless they explicitly carry other text. */
export function displayListingPrice(price: string | number | null | undefined): string | null {
  const raw = price == null ? "" : String(price).trim();
  if (!raw) return null;
  const parsed = parseDollarAmount(raw);
  // Preserve legacy non-dollar labels and amounts without assigning a currency.
  if (!parsed) return raw;
  const grouped = parsed.dollars.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${grouped}.${parsed.fraction.padEnd(2, "0")}`;
}

export function comparableListingPrice(price: string | number | null | undefined): number | null {
  const raw = price == null ? "" : String(price).trim();
  const parsed = parseDollarAmount(raw);
  if (!parsed) return null;
  const amount = Number(`${parsed.dollars}.${parsed.fraction}`);
  return Number.isFinite(amount) ? amount : null;
}
