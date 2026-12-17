// Kaiser 17 Dec "four new switches" (page and connector first): the candle readings, worked out once on the server from the
// XAUUSD 1-minute candles (m1_candles, /api/day-ranges) and read by the page at each row's entry minute. Every reading uses the
// last CLOSED candle of its timeframe at the entry minute (a candle of the minute that is still open never counts).
//  - Switch 2 (aligned): charts M1 M2 M3 M4 M5 M6 M10 M15 M30 H1 built from M1 on the UTC clock; EMA 50 of the closes (first
//    close as its start, from 1 Sep 2026); per entry minute: how many of the 10 charts closed above / below their EMA 50.
//    up / dn = one character a minute from `base` (0-9, A = 10, ? = no reading), m5 = M5 close against its EMA 50 (+, -, 0, ?).
//  - Switch 3 (pause after a big move has stalled), Kaiser 17 Dec version 2: the day's open = the OPEN of the 1-minute candle at
//    18:05 New York (23:05 UTC in winter, 22:05 UTC in summer; the first candle at or after it); the day's high / low from that
//    candle on; the trading day = to 17:00 New York (tradingDayOf); before 18:05 New York there is no day move; hi / lo = every M1 candle that made a new day's high / low: [candle start (unix s), price]; atr = ATR(14, Wilder:
//    first = the average of the first 14 true ranges) of the closed H1 candles, by candle start (unix s).
export type FourData = { base: number; up: string; dn: string; m5: string; atr: Record<string, number>; days: Record<string, { o: number; s: number; hi: [number, number][]; lo: [number, number][] }> };
import { beforeDayOpen, tradingDayOf } from "../trading-day";

const TFS = [1, 2, 3, 4, 5, 6, 10, 15, 30, 60];

// t = candle start (unix s, ascending), o h l c; from = first minute (unix s) of the per-minute readings; lastT = newest candle
export function buildFour(t: number[], o: number[], h: number[], l: number[], c: number[], from: number, lastT: number): FourData {
  const base = Math.floor(from / 60) * 60, endMin = Math.floor(lastT / 60) + 1;   // readings up to the minute after the newest candle
  // closed bars of each timeframe: [end minute, sign of close - EMA 50]
  const ev: [number, number][][] = TFS.map(() => []);
  TFS.forEach((p, k) => {
    const P = p * 60, a = 2 / 51;
    let bs = -1, bc = 0, ema: number | null = null;
    const close = () => { ema = ema == null ? bc : ema + a * (bc - ema); ev[k].push([(bs + P) / 60, Math.sign(bc - ema)]); };
    for (let i = 0; i < t.length; i++) {
      const s = t[i] - (t[i] % P);
      if (s !== bs) { if (bs >= 0) close(); bs = s; }
      bc = c[i];
    }
    if (bs >= 0 && bs + P <= lastT + 60) close();   // the newest bar only once it is complete
  });
  let up = "", dn = "", m5 = "";
  const ptr = TFS.map(() => -1);
  for (let m = base / 60; m <= endMin; m++) {
    let u = 0, d = 0, known = true, s5 = 0;
    TFS.forEach((p, k) => {
      const e = ev[k];
      while (ptr[k] + 1 < e.length && e[ptr[k] + 1][0] <= m) ptr[k]++;
      if (ptr[k] < 0) { known = false; return; }
      const sg = e[ptr[k]][1];
      if (sg > 0) u++; else if (sg < 0) d++;
      if (p === 5) s5 = sg;
    });
    up += known ? (u === 10 ? "A" : String(u)) : "?";
    dn += known ? (d === 10 ? "A" : String(d)) : "?";
    m5 += ptr[4] < 0 ? "?" : s5 > 0 ? "+" : s5 < 0 ? "-" : "0";
  }
  // H1 ATR (Wilder 14) of the closed H1 candles
  const atr: Record<string, number> = {};
  { let bs = -1, bh = 0, bl = 0, bc = 0, pc: number | null = null, k = 0, sum = 0, v: number | null = null;
    const close = () => { if (pc != null) { const tr = Math.max(bh - bl, Math.abs(bh - pc), Math.abs(bl - pc)); k++; if (k <= 14) { sum += tr; if (k === 14) v = sum / 14; } else v = (v! * 13 + tr) / 14; if (v != null) atr[String(bs)] = v; } pc = bc; };
    for (let i = 0; i < t.length; i++) {
      const s = t[i] - (t[i] % 3600);
      if (s !== bs) { if (bs >= 0) close(); bs = s; bh = h[i]; bl = l[i]; }
      else { if (h[i] > bh) bh = h[i]; if (l[i] < bl) bl = l[i]; }
      bc = c[i];
    }
    if (bs >= 0 && bs + 3600 <= lastT + 60) close(); }
  // trading days (to 17:00 New York): the open at 18:05 New York and every new day's high / low from that candle on
  const days: FourData["days"] = {};
  { let dk = "", hi = 0, lo = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] < base - 86400 || beforeDayOpen(t[i] * 1000)) continue;
      const d = tradingDayOf(t[i] * 1000);
      if (d !== dk) { dk = d; hi = h[i]; lo = l[i]; days[d] = { o: o[i], s: t[i], hi: [[t[i], h[i]]], lo: [[t[i], l[i]]] }; continue; }
      const x = days[d];
      if (h[i] > hi) { hi = h[i]; x.hi.push([t[i], hi]); }
      if (l[i] < lo) { lo = l[i]; x.lo.push([t[i], lo]); }
    } }
  return { base, up, dn, m5, atr, days };
}

// ---- readings at a row's entry (page side) ----
const lastAtOrBefore = (a: [number, number][], x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] <= x) lo = m + 1; else hi = m; } return lo > 0 ? a[lo - 1] : null; };
const ATR_KEYS = new WeakMap<FourData, number[]>();
const atrAt = (f: FourData, sec: number) => {
  let ks = ATR_KEYS.get(f);
  if (!ks) { ks = Object.keys(f.atr).map(Number).sort((a, b) => a - b); ATR_KEYS.set(f, ks); }
  const lim = Math.floor(sec / 3600) * 3600 - 3600;   // the last closed H1 candle (or the newest one before it, after a gap)
  let lo = 0, hi = ks.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ks[m] <= lim) lo = m + 1; else hi = m; }
  return lo > 0 ? f.atr[String(ks[lo - 1])] : null;
};
// switch 2: number of the 10 charts on the trade's side (null = not known) and the M5 reading
export function alignedAt(f: FourData | undefined, entryMs: number, side: string): { n: number | null; m5: boolean | null } {
  if (!f || !Number.isFinite(entryMs)) return { n: null, m5: null };
  const i = Math.floor(entryMs / 60000) - f.base / 60;
  if (i < 0 || i >= f.up.length) return { n: null, m5: null };
  const buy = side.toLowerCase() === "buy", ch = (buy ? f.up : f.dn)[i], s5 = f.m5[i];
  return { n: ch === "?" ? null : ch === "A" ? 10 : Number(ch), m5: s5 === "?" ? null : buy ? s5 === "+" : s5 === "-" };
}
// switch 3: the day's move in H1 ATRs (in the trade's direction, null = the day goes the other way or not known) and the minutes
// since the day's low (sell) / high (buy) was made, from the closed M1 candles before the entry minute
export function stallAt(f: FourData | undefined, entryMs: number, side: string): { move: number | null; mins: number | null; stall: boolean } {
  const none = { move: null, mins: null, stall: false };
  if (!f || !Number.isFinite(entryMs)) return none;
  const m = Math.floor(entryMs / 60000), lim = (m - 1) * 60;
  if (beforeDayOpen(m * 60000)) return none;   // before 18:05 New York: no day move yet
  const d = f.days[tradingDayOf(m * 60000)];
  if (!d || lim < d.s) return none;
  const H = lastAtOrBefore(d.hi, lim), L = lastAtOrBefore(d.lo, lim), atr = atrAt(f, m * 60);
  if (!H || !L || atr == null || !(atr > 0)) return none;
  const upMv = H[1] - d.o, dnMv = d.o - L[1], buy = side.toLowerCase() === "buy";
  const withDay = buy ? upMv > dnMv : dnMv > upMv;
  if (!withDay) return none;
  const move = (buy ? upMv : dnMv) / atr, mins = (entryMs - (buy ? H[0] : L[0]) * 1000) / 60000;
  return { move, mins, stall: move >= 4.5 && mins >= 120 };
}
// lots: 0.01 steps, rounded down
export const lotDown = (x: number) => Math.floor(x * 100 + 1e-9) / 100;
