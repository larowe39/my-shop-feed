const retailLengths = [8, 12, 13, 14] as const;

// A GTIN is an identifier, not a guessed model. Preserve meaningful digits,
// require its check digit, and support the documented zero-padded storage.
export function catalogTradeItemForms(input: string): string[] {
  if (input.length > 40 || /[^0-9 -]/.test(input)) return [];
  const digits = input.replace(/[ -]/g, "");
  if (!retailLengths.some((size) => size === digits.length) || /^0+$/.test(digits)) return [];
  let weighted = 0;
  for (let i = digits.length - 1, offset = 0; i >= 0; i--, offset++) {
    weighted += Number(digits[i]) * (offset % 2 ? 3 : 1);
  }
  if (weighted % 10 !== 0) return [];
  const padded = digits.padStart(14, "0");
  return [...new Set([digits, padded, ...retailLengths.flatMap((length) => {
    const prefix = padded.slice(0, 14 - length);
    return /^0*$/.test(prefix) ? [padded.slice(-length)] : [];
  })])];
}
