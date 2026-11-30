/** Minor units → "A$1,284" / "A$12.9K". Zero-decimal currencies are rare here; JPY etc. handled. */
const ZERO_DECIMAL = new Set(["jpy", "krw", "vnd", "clp", "isk", "ugx", "xof", "xaf"]);

export function formatMoney(minor: number, currency: string, compact = false): string {
  const cur = currency.toUpperCase();
  const major = ZERO_DECIMAL.has(currency.toLowerCase()) ? minor : minor / 100;
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: cur,
    notation: compact && Math.abs(major) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: compact || Number.isInteger(major) ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(major);
}
