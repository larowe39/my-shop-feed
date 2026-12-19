const DOLLAR_AMOUNT = /^\$?\s*(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;

function parseDollarAmount(value: string) {
  const parts = DOLLAR_AMOUNT.exec(value);
  if (!parts) return null;
  return { dollars: parts[1].replace(/,/g, ""), fraction: parts[2] ?? "" };
}

/** Existing listing prices are USD unless they explicitly carry other text. */
export const missingListingPriceLabel = "Price not listed";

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


export type ListingPriceOrder = "price_low" | "price_high";
export type ListingSortOrder = "default" | ListingPriceOrder;

export function hasSortableListingPrices(matches: readonly { price?: string | number | null }[]): boolean {
  return matches.length > 1 && matches.some((row) => comparableListingPrice(row.price) !== null);
}

/** Unknown amounts follow known dollars in both orders; ties keep source order. */
export function sortListingsByPrice<P extends { price?: string | number | null }>(
  matches: readonly P[],
  sort: ListingPriceOrder,
): P[] {
  const direction = sort === "price_low" ? 1 : -1;
  return matches.map((row, index) => ({ row, index, price: comparableListingPrice(row.price) }))
    .sort((a, b) => {
      if (a.price === null || b.price === null) {
        if (a.price === b.price) return a.index - b.index;
        return a.price === null ? 1 : -1;
      }
      return (a.price - b.price) * direction || a.index - b.index;
    }).map(({ row }) => row);
}
