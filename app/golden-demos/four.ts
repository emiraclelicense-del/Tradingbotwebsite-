// 17 Dec "four new switches" (page and connector first): the candle readings, worked out once on the server from the
// XAUUSD 1-minute candles (m1_candles, /api/day-ranges) and read by the page at each row's entry minute. Every reading uses the
// last CLOSED candle of its timeframe at the entry minute (a candle of the minute that is still open never counts).
//  - Switch 2 (aligned): charts M1 M2 M3 M4 M5 M6 M10 M15 M30 H1 built from M1 on the UTC clock; EMA 50 of the closes (first
//    close as its start, from 1 Sep 2026); per entry minute: how many of the 10 charts closed above / below their EMA 50.
//    up / dn = one character a minute from `base` (0-9, A = 10, ? = no reading), m5 = M5 close against its EMA 50 (+, -, 0, ?).
//  - Switch 3 (pause after a big move has stalled), 17 Dec version 2: the day's open = the OPEN of the 1-minute candle at
//    18:05 New York (23:05 UTC in winter, 22:05 UTC in summer; the first candle at or after it); the day's high / low from that
//    candle on; the trading day = to 17:00 New York (tradingDayOf); before 18:05 New York there is no day move; hi / lo = every M1 candle that made a new day's high / low: [candle start (unix s), price]; atr = ATR(14, Wilder:
//    first = the average of the first 14 true ranges) of the closed H1 candles, by candle start (unix s).
//  - Switch 6 (tide), 17 Dec version 2: h1 / m15 = the last closed H1 / M15 candle against its EMA 50, one character a
//    minute like m5 (+, -, 0, ?); the day's run uses the same day open, high / low and H1 ATR as switch 3.
export type FourData = { rw?: RetraceData; mc?: [number, number][]; hb0?: number; hb?: string; pb?: number; px?: string; base: number; up: string; dn: string; m5: string; h1?: string; m15?: string; atr: Record<string, number>; days: Record<string, { o: number; s: number; hi: [number, number][]; lo: [number, number][] }> };
import { beforeDayOpen, tradingDayOf } from "../trading-day";
import type { RetraceData } from "./retrace";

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
  let up = "", dn = "", m5 = "", h1 = "", m15 = "";
  const sgn = (k: number) => (ptr[k] < 0 ? "?" : ev[k][ptr[k]][1] > 0 ? "+" : ev[k][ptr[k]][1] < 0 ? "-" : "0");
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
    m15 += sgn(7); h1 += sgn(9);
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
  // 17 Dec (Golden Guard on every trade): the 1-minute candles from 25 Oct, compact: one item per minute from pb (unix
  // minute), "" = no candle, else high, low, close in cents minus the previous close (cents), separated by ";"
  const pb = Math.floor(PX_FROM / 60), px: string[] = [];
  { let prev = 0, m = pb;
    for (let i = 0; i < t.length; i++) {
      const tm = Math.floor(t[i] / 60); if (tm < pb) continue;
      while (m < tm) { px.push(""); m++; }
      const H = Math.round(h[i] * 100), L = Math.round(l[i] * 100), C = Math.round(c[i] * 100);
      px.push(`${H - prev},${L - prev},${C - prev}`); prev = C; m = tm + 1;
    } }
  // 18 Dec v2 (the dot of every H1 candle): the closed H1 candles (UTC hours) from 1 Oct, one item per hour from hb0 (unix
  // hour), "" = no candle, else high, low, close in cents minus the previous close (cents), separated by ";"
  const hb0 = Math.floor(HB_FROM / 3600), hb: string[] = [];
  { let prev = 0, k = hb0, bs = -1, bh = 0, bl = 0, bc = 0;
    const put = () => { while (k < bs) { hb.push(""); k++; } const H = Math.round(bh * 100), L = Math.round(bl * 100), C = Math.round(bc * 100); hb.push(`${H - prev},${L - prev},${C - prev}`); prev = C; k = bs + 1; };
    for (let i = 0; i < t.length; i++) {
      const s = Math.floor(t[i] / 3600); if (s < hb0) continue;
      if (s !== bs) { if (bs >= 0) put(); bs = s; bh = h[i]; bl = l[i]; } else { if (h[i] > bh) bh = h[i]; if (l[i] < bl) bl = l[i]; }
      bc = c[i];
    }
    if (bs >= 0 && (bs + 1) * 3600 <= lastT + 60) put(); }
  return { base, up, dn, m5, h1, m15, atr, days, pb, px: px.join(";"), hb0, hb: hb.join(";") };
}
const HB_FROM = Date.parse("2026-10-01T00:00:00Z") / 1000;
// the decoded closed H1 candles from 1 Oct: start (unix minute), high, low, close
const hbCache = new WeakMap<FourData, { t: number; h: number; l: number; c: number }[]>();
export function hourBars(f: FourData | null | undefined) {
  if (!f?.hb || f.hb0 == null) return null;
  const hit = hbCache.get(f); if (hit) return hit;
  const out: { t: number; h: number; l: number; c: number }[] = []; let prev = 0;
  f.hb.split(";").forEach((s, i) => { if (!s) return; const [a, b, d] = s.split(",").map(Number); const h = (a + prev) / 100, l = (b + prev) / 100; prev += d; out.push({ t: (f.hb0! + i) * 60, h, l, c: prev / 100 }); });
  hbCache.set(f, out); return out;
}
// 23 Dec (state of the day, TG): EMA 20 and EMA 50 of the closed H4 candles on the UTC clock (00:00, 04:00 ... 20:00; close =
// the close of the last H1 candle in it), from the first H4 close of 1 Oct as the start of both; h4EmaAt = the reading of the last
// H4 candle closed at or before ms (unix ms): [e20, e50], or null before the first
const h4Cache = new WeakMap<FourData, [number, number, number][]>();
export function h4EmaAt(f: FourData | null | undefined, ms: number): [number, number] | null {
  if (!f) return null;
  let pts = h4Cache.get(f);
  if (!pts) {
    const hb = hourBars(f) ?? [], cl = new Map<number, number>();
    for (const b of hb) cl.set(Math.floor((b.t * 60) / 14400) * 14400, b.c);
    let e20 = NaN, e50 = NaN; pts = [];
    for (const s0 of [...cl.keys()].sort((a, b) => a - b)) { const c = cl.get(s0)!; if (Number.isNaN(e20)) { e20 = c; e50 = c; } else { e20 = (2 / 21) * c + (19 / 21) * e20; e50 = (2 / 51) * c + (49 / 51) * e50; } pts.push([(s0 + 14400) * 1000, e20, e50]); }
    h4Cache.set(f, pts);
  }
  let lo = 0, hi = pts.length - 1, at = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= ms) { at = m; lo = m + 1; } else hi = m - 1; }
  return at < 0 ? null : [pts[at][1], pts[at][2]];
}
// from 21 Oct: the 24-hour position (18 Dec v4) reads the 1,440 1-minute candles before an entry, back over the weekend
const PX_FROM = Date.parse("2026-10-21T00:00:00Z") / 1000;
// the decoded 1-minute candles (high, low, close by minute from pb; NaN = no candle), worked out once per FourData
const pxCache = new WeakMap<FourData, { pb: number; h: Float64Array; l: Float64Array; c: Float64Array }>();
export function minutePx(f: FourData | null | undefined) {
  if (!f?.px || f.pb == null) return null;
  const hit = pxCache.get(f); if (hit) return hit;
  const it = f.px.split(";"), n = it.length, h = new Float64Array(n).fill(NaN), l = new Float64Array(n).fill(NaN), c = new Float64Array(n).fill(NaN);
  let prev = 0;
  for (let i = 0; i < n; i++) { if (!it[i]) continue; const [a, b, d] = it[i].split(",").map(Number); h[i] = (a + prev) / 100; l[i] = (b + prev) / 100; prev += d; c[i] = prev / 100; }
  const out = { pb: f.pb, h, l, c }; pxCache.set(f, out); return out;
}

// 22 Dec evening, item 7: the first minute from the entry minute s0 (to minute end) at which price reached the first target t1
// BEFORE the stop: the stop on touch (stop = the stop price), and with m5 (the M5-close stop) also an M5 close $10 or more against;
// a minute that touches both = the stop first; the entry minute on its close. null = the stop came first or no target in time
export function t1BeforeStop(px: NonNullable<ReturnType<typeof minutePx>>, s0: number, end: number, dir: number, entry: number, t1: number, stop: number | null, m5: boolean): number | null {
  if (s0 < px.pb) return null;
  for (let m = s0; m <= end && m - px.pb < px.c.length; m++) {
    const i = m - px.pb, c = px.c[i]; if (Number.isNaN(c)) continue;
    const H = m === s0 ? c : px.h[i], L = m === s0 ? c : px.l[i];
    if (stop != null && (dir === 1 ? L <= stop : H >= stop)) return null;
    if ((dir === 1 ? H : L) * dir >= t1 * dir) return m;
    if (m5 && (m + 1) % 5 === 0 && (entry - c) * dir >= 10) return null;
  }
  return null;
}

// ---- readings at a row's entry (page side) ----
const lastAtOrBefore = (a: [number, number][], x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] <= x) lo = m + 1; else hi = m; } return lo > 0 ? a[lo - 1] : null; };
const ATR_KEYS = new WeakMap<FourData, number[]>();
export const atrAt = (f: FourData, sec: number) => {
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
// switch 6 (tide): the four signs at the entry (true = on the trade's side, false = not, null = no reading) and the day's run in
// H1 ATRs (the larger of high - open and open - low, + = up, - = down; null before 18:05 New York or with no reading)
// m15c = the raw sign of the last closed M15 candle against its EMA 50 ("+", "-", "0" = on it; null = no reading): 23 Dec
// Signals M15 filter (a close exactly on the EMA 50 does not hold a signal back)
export function tideAt(f: FourData | undefined, entryMs: number, side: string): { h1: boolean | null; m15: boolean | null; m15c: string | null; run: number | null; dayRun: boolean | null } {
  const none = { h1: null, m15: null, m15c: null, run: null, dayRun: null };
  if (!f || !Number.isFinite(entryMs)) return none;
  const buy = side.toLowerCase() === "buy", m = Math.floor(entryMs / 60000), i = m - f.base / 60;
  const at = (s?: string) => { const c = s && i >= 0 && i < s.length ? s[i] : "?"; return c === "?" ? null : buy ? c === "+" : c === "-"; };
  const c15 = f.m15 && i >= 0 && i < f.m15.length ? f.m15[i] : "?";
  const out = { h1: at(f.h1), m15: at(f.m15), m15c: c15 === "?" ? null : c15, run: null as number | null, dayRun: null as boolean | null };
  if (beforeDayOpen(m * 60000)) return { ...out, dayRun: false };   // before 18:05 New York: no day run yet (does not count)
  const d = f.days[tradingDayOf(m * 60000)], lim = (m - 1) * 60;
  if (!d || lim < d.s) return { ...out, dayRun: false };
  const H = lastAtOrBefore(d.hi, lim), L = lastAtOrBefore(d.lo, lim), atr = atrAt(f, m * 60);
  if (!H || !L || atr == null || !(atr > 0)) return out;
  const upMv = H[1] - d.o, dnMv = d.o - L[1], run = upMv >= dnMv ? upMv / atr : -dnMv / atr;
  return { ...out, run, dayRun: (buy ? run > 0 : run < 0) && Math.abs(run) >= 1 };
}
// lots: 0.01 steps, rounded down
export const lotDown = (x: number) => Math.floor(x * 100 + 1e-9) / 100;
