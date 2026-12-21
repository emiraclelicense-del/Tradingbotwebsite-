// Kaiser 18 Dec (E2): the 1-minute candles joined into a higher timeframe, for the M1 Data page and the connector's m1_candles.
// M5 / M15 / M30 / H1 on the UTC clock; H4 counted from the trading day start (17:00 New York) in 4-hour steps; D1 = the trading
// day (17:00 New York to 17:00 New York). A candle = first open, highest high, lowest low, last close, volume summed; t = the
// candle's open time (UTC); n = the 1-minute candles inside it (a candle still forming or with gaps has fewer).
import { tradingDayOf, tradingDayStart } from "../trading-day";

export const TFS = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"] as const;
export type Tf = (typeof TFS)[number];
const MIN: Record<Tf, number> = { M1: 1, M5: 5, M15: 15, M30: 30, H1: 60, H4: 240, D1: 1440 };
export const tfMinutes = (tf: Tf) => MIN[tf];

export function bucketOf(ms: number, tf: Tf) {
  if (tf === "D1" || tf === "H4") {
    const s = tradingDayStart(tradingDayOf(ms));
    return tf === "D1" ? s : s + Math.floor((ms - s) / 14400000) * 14400000;
  }
  const w = MIN[tf] * 60000;
  return Math.floor(ms / w) * w;
}

type C = { t: string; o: number; h: number; l: number; c: number; v?: number | null };
// rows oldest first
export function joinCandles<T extends C>(rows: T[], tf: Tf): (C & { n: number })[] {
  if (tf === "M1") return rows.map((r) => ({ t: r.t, o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c), v: r.v ?? null, n: 1 }));
  const out: (C & { n: number })[] = [];
  let k = NaN;
  for (const r of rows) {
    const ms = Date.parse(r.t); if (!Number.isFinite(ms)) continue;
    const b = bucketOf(ms, tf), o = Number(r.o), h = Number(r.h), l = Number(r.l), c = Number(r.c), v = r.v == null ? null : Number(r.v);
    if (b !== k) { out.push({ t: new Date(b).toISOString(), o, h, l, c, v, n: 1 }); k = b; continue; }
    const x = out[out.length - 1];
    if (h > x.h) x.h = h; if (l < x.l) x.l = l; x.c = c; x.n++;
    if (v != null) x.v = (x.v ?? 0) + v;
  }
  for (const x of out) if (x.v != null) x.v = Math.round(x.v * 100) / 100;
  return out;
}

// 21 Dec: candles uploaded in a higher timeframe (an H1 or D1 CSV file) are kept in htf_candles, not in m1_candles (that table
// stays 1-minute only, which every other page and the connector rely on). A view = the 1-minute candles joined, plus the stored
// higher-timeframe candles of the same or a lower timeframe; where both cover the same candle the finer data wins.
export const STORED_TFS = TFS.filter((x) => x !== "M1");
export const tfOfGap = (minutes: number): Tf => { let best: Tf = "M1"; for (const x of TFS) if (MIN[x] <= minutes) best = x; return best; };
export type ViewCandle = C & { n: number; from: Tf; source?: string | null };
export function viewCandles<T extends C & { source?: string | null }>(m1: T[], stored: { tf: Tf; rows: (C & { source?: string | null })[] }[], tf: Tf): ViewCandle[] {
  const out = new Map<string, ViewCandle>();
  const put = (x: ViewCandle) => { const k = String(Date.parse(x.t)); if (!out.has(k)) out.set(k, x); };
  joinCandles(m1, tf).forEach((x, i) => put({ ...x, from: "M1", source: tf === "M1" ? m1[i].source ?? null : null }));
  for (const s of [...stored].filter((x) => MIN[x.tf] <= MIN[tf]).sort((a, b) => MIN[a.tf] - MIN[b.tf])) {
    if (s.tf === tf) s.rows.forEach((r) => put({ t: r.t, o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c), v: r.v == null ? null : Number(r.v), n: 1, from: s.tf, source: r.source ?? null }));
    else joinCandles(s.rows, tf).forEach((x) => put({ ...x, from: s.tf, source: null }));
  }
  return [...out.values()].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
}
