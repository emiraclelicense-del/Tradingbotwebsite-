// 28 Dec (demo accounts): when each trade reached the site (tv_trades.created_at, ms), for the 7% side limit. A trade reported at once
// (a live fill) and one reported at its chart candle's close can carry the same or an older entry minute: by entry minute alone the
// one that arrived last could take the place of a trade already placed, and the demo account closed it seconds after its entry.
// From SEEN_FROM on the side limit is given in the order the trades arrived; every trade before it stays as it was.
export const SEEN_FROM = Date.parse("2026-12-28T09:09:00Z");
export const SEEN = new Map<string, number>();
export const addSeen = (s?: Record<string, number>) => { for (const [k, v] of Object.entries(s ?? {})) SEEN.set(k, v); };
/** the time a trade counts from in the side limit (ms): its arrival, or the start of its entry minute s0 */
export const seenMs = (key: string, s0: number) => { const t = s0 * 60000, v = t >= SEEN_FROM ? SEEN.get(key) : undefined; return v != null && v > t ? v : t; };
/** the arrival of the rows from SEEN_FROM on; a row stored later than its own chart candle's close + 6 minutes (the history sent again) has none */
export function seenOf(rows: Record<string, unknown>[], entry: (r: Record<string, unknown>) => unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const t = Date.parse(String(entry(r))), c = Date.parse(String(r.created_at));
    if (t >= SEEN_FROM && c >= t && c - t <= (Number(r.tf) + 6) * 60000) out[String(r.key)] = c;
  }
  return out;
}
