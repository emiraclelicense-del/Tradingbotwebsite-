// 30 Dec (team note, point 1) "Wait for the retracement": a new trade with the trend is left out while the market has just made a
// fresh low (sell; a buy is the mirror), has hardly come back from it, and the 30-minute chart has already turned up. The rule reads only
// the entry minute and the side, so the server works it out once for every minute from the 1-minute candles (day-ranges.ts) and the
// page, the demo feed and the connector read one character a minute (retraceAt). Everything is read at the close of the minute before
// the entry. A sell is left out when all are true:
//   1) the last closed H4 candle (from 17:00 New York) closed under the EMA 50 of the H4 closes, and the EMA 20 is under the EMA 50
//   2) the newest closed H1 candle whose low is the lowest of the last 8 closed H1 candles; a later 1-minute low under it is the new
//      low; that low is less than 4 hours old
//   3) (until RW31_LIVE) the highest price since that low is less than 0.3 of a usual day above it (usual day = mean range of the 20
//      trading days before). 31 Dec (team note): this point goes out, the six others stay. A trade entered before that minute keeps it
//   4) M30 has turned up: its last close outside the 8 candles before it was over their high, not under their low
//   5) H1 has not turned up (the same reading)
//   6) the entry minute is 05:00 to 12:59 PKT
//   7) the last closed EURUSD M15 candle at the entry minute does not close above the last one closed at the minute of the low
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { RW31_LIVE } from "./switch-log";

export const RW = { n: 8, maxAge: 240, share: 0.3, from: 0, to: 480, eurOld: 60 };   // hours in UTC minutes: 05:00-12:59 PKT
type Ev = { end: number; s: number };   // s = the state after that candle: 1 up, -1 down, 0 not yet

type Bar = { end: number; h: number; l: number; c: number; hm: number; lm: number };   // hm / lm = the minute of the high / low
function bars(t: number[], h: number[], l: number[], c: number[], lastT: number, startOf: (min: number) => [number, number]): Bar[] {
  const out: Bar[] = []; let e = -1;
  for (let i = 0; i < t.length; i++) {
    const m = Math.floor(t[i] / 60);
    if (m >= e || !out.length) { const [, z] = startOf(m); e = z; out.push({ end: z, h: h[i], l: l[i], c: c[i], hm: m, lm: m }); continue; }
    const b = out[out.length - 1]; if (h[i] > b.h) { b.h = h[i]; b.hm = m; } if (l[i] < b.l) { b.l = l[i]; b.lm = m; } b.c = c[i];
  }
  while (out.length && out[out.length - 1].end * 60 > lastT + 60) out.pop();   // the newest candle only once it is complete
  return out;
}
// the 4-hour candle of a minute, counted from 17:00 New York
const ny4 = (m: number): [number, number] => { const s = tradingDayStart(tradingDayOf(m * 60000)) / 60000, a = s + Math.floor((m - s) / 240) * 240; return [a, a + 240]; };
const fixed = (n: number) => (m: number): [number, number] => { const a = m - (m % n); return [a, a + n]; };
const turned = (B: Bar[]): Ev[] => { let s = 0; return B.map((b, i) => { if (i >= RW.n) { let hi = -Infinity, lo = Infinity; for (let k = i - RW.n; k < i; k++) { if (B[k].h > hi) hi = B[k].h; if (B[k].l < lo) lo = B[k].l; } s = b.c > hi ? 1 : b.c < lo ? -1 : s; } return { end: b.end, s }; }); };

/** one character a minute from `base` (unix minute): "." = no, "s" = a sell is left out, "b" = a buy is left out, "e" = the EURUSD candles are too
 *  old and the others are true (the switch does not act). A capital letter = the same without point 3, which is not true there. usual(day) =
 *  the mean range of the 20 finished trading days before it (point 3) */
export function buildRetrace(t: number[], h: number[], l: number[], c: number[], eur: { t: number[]; c: number[] } | null, usual: (day: string) => number | null | undefined, from: number, lastT: number): { base: number; s: string; eurT: number } {
  const base = Math.floor(from / 60), end = Math.floor(lastT / 60) + 1, eurT = eur?.t.length ? eur.t[eur.t.length - 1] : 0;
  const h4 = bars(t, h, l, c, lastT, ny4);
  const h1 = bars(t, h, l, c, lastT, fixed(60)), t30 = turned(bars(t, h, l, c, lastT, fixed(30))), t60 = turned(h1);
  let e20 = NaN, e50 = NaN;
  const tr = h4.map((b) => { if (Number.isNaN(e20)) { e20 = b.c; e50 = b.c; } else { e20 += (2 / 21) * (b.c - e20); e50 += (2 / 51) * (b.c - e50); } return { end: b.end, s: b.c < e50 && e20 < e50 ? -1 : b.c > e50 && e20 > e50 ? 1 : 0 }; });
  const e15 = eur ? bars(eur.t, eur.c, eur.c, eur.c, eurT, fixed(15)) : [];
  const lastEnd = <T extends { end: number }>(A: T[], m: number) => { let lo = 0, hi = A.length; while (lo < hi) { const k = (lo + hi) >> 1; if (A[k].end <= m) lo = k + 1; else hi = k; } return lo - 1; };
  const firstT = (x: number) => { let lo = 0, hi = t.length; while (lo < hi) { const k = (lo + hi) >> 1; if (t[k] < x * 60) lo = k + 1; else hi = k; } return lo; };
  let out = "";
  for (let m = base; m <= end; m++) {
    const um = m % 1440; if (um < RW.from || um >= RW.to) { out += "."; continue; }
    const a = lastEnd(tr, m), d = a < 0 ? 0 : tr[a].s; if (!d) { out += "."; continue; }   // d = the trade's side: -1 sell, 1 buy
    const b30 = lastEnd(t30, m), b60 = lastEnd(t60, m);
    if (b30 < 0 || b60 < RW.n || t30[b30].s !== -d || t60[b60].s === -d) { out += "."; continue; }
    // the fresh low (high for a buy): the candle may be older than 4 hours, a later 1-minute low under it is the new low
    const px = (b: Bar) => (d < 0 ? b.l : -b.h);
    let lm = -1, lp = 0;
    for (let j = b60; j >= RW.n - 1; j--) { let ok = true; for (let k = j - RW.n + 1; k < j; k++) if (px(h1[k]) < px(h1[j])) { ok = false; break; } if (ok) { lm = d < 0 ? h1[j].lm : h1[j].hm; lp = px(h1[j]); break; } }
    if (lm < 0) { out += "."; continue; }
    let back = 0;
    for (let i = firstT(lm + 1); i < t.length && t[i] < m * 60; i++) { const p = d < 0 ? l[i] : -h[i], q = d < 0 ? h[i] : -l[i]; if (p < lp) { lp = p; lm = Math.floor(t[i] / 60); back = 0; } else if (q - lp > back) back = q - lp; }
    if (m - lm >= RW.maxAge) { out += "."; continue; }
    const u = usual(tradingDayOf(m * 60000)), put = (x: string) => { out += u && back < RW.share * u ? x : x.toUpperCase(); };
    let q = lastEnd(e15, m); const ei = eur ? eur.t.length : 0;
    let lo = 0, hi = ei; while (lo < hi) { const k = (lo + hi) >> 1; if (eur!.t[k] < m * 60) lo = k + 1; else hi = k; }
    if (q < 0 || !lo || m - Math.floor(eur!.t[lo - 1] / 60) > RW.eurOld) { put("e"); continue; }
    const now = e15[q].c; q = lastEnd(e15, lm);
    if (q < 0) { put("e"); continue; }
    if ((now - e15[q].c) * -d > 0) out += "."; else put(d < 0 ? "s" : "b");
  }
  return { base, s: out, eurT };
}
export type RetraceData = ReturnType<typeof buildRetrace>;

/** 2 Jan 2027 (team note, Golden Harvest's card "4-hour MACD lot"): the turns of the MACD 12, 26, 9 on the closes of the closed 4-hour candles
 *  from 17:00 New York: [the minute the candle closed (unix), the side from there on: 1 up = the MACD line above its signal line, -1 down].
 *  The averages start with the first candle (1 September); a candle with the two lines equal keeps the side before it */
export function buildMacd(t: number[], h: number[], l: number[], c: number[], lastT: number): [number, number][] {
  return macdTurns(bars(t, h, l, c, lastT, ny4).map((b) => [b.end, b.c]));
}
export function macdTurns(closes: [number, number][]): [number, number][] {
  const out: [number, number][] = []; let a = NaN, b = NaN, g = NaN, side = 0;
  for (const [end, c] of closes) {
    if (Number.isNaN(a)) { a = c; b = c; g = 0; continue; }
    a += (2 / 13) * (c - a); b += (2 / 27) * (c - b); const m = a - b; g += (2 / 10) * (m - g);
    const s = m > g ? 1 : m < g ? -1 : side; if (s !== side) { side = s; out.push([end, s]); }
  }
  return out;
}

const RW31_MS = Date.parse(RW31_LIVE);
/** the reading at an entry (unix ms) for a side (1 buy, -1 sell): true = left out, "old" = the EURUSD candles are too old, false = no.
 *  every = the form of now for every minute (the figures "if on" / "if off"); else point 3 still counts for an entry before RW31_LIVE */
export function retraceAt(r: RetraceData | null | undefined, ms: number, dir: number, every = false): boolean | "old" {
  if (!r || !Number.isFinite(ms)) return false;
  // (an entry in the minute the candle before it has not come for yet: the reading of the last minute known, at most 5 minutes old)
  const i = Math.floor(ms / 60000) - r.base, n = r.s.length, c0 = r.s[i >= n && i < n + 5 ? n - 1 : i], c = every || ms >= RW31_MS ? c0?.toLowerCase() : c0;
  return c === "e" ? "old" : c === (dir < 0 ? "s" : "b");
}
/** while the last EURUSD candle is more than an hour older than the last gold candle the switch leaves nothing out: the text for its card, else null */
export function eurOldOf(data: { four?: unknown }): string | null {
  const r = (data.four as { rw?: RetraceData } | null | undefined)?.rw; if (!r?.s?.length || !r.eurT) return null;
  const last = (r.base + r.s.length - 1) * 60; if (last - r.eurT <= RW.eurOld * 60) return null;
  return `the last EURUSD candle is from ${new Date(r.eurT * 1000 + 5 * 3600000).toISOString().slice(11, 16)} PKT, more than an hour old. No trade is left out until EURUSD candles come again.`;
}
