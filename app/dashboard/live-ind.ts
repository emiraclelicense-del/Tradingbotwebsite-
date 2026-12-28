// Golden Dashboard, live chart (22 Dec, items 10 and 11): the candles of a timeframe, the M5 EMA 50 (the runner's line),
// the volume profile of the trading day so far (POC, value area 70 %, VAH, VAL) and the day before, and the ZigZag. The same sums
// as the replay (app/replay/replay-app.js: profile, zzDraw), so the two charts agree.
import { nyMinuteOfDay } from "../trading-day";
export type C1 = { m: number; o: number; h: number; l: number; c: number; v?: number };   // m = UTC minute
export type Bar = { m: number; o: number; h: number; l: number; c: number; v: number; last: number; e?: number };   // last = its last 1-minute candle's minute; e = the M5 EMA 50 there (older candles from the server)

// the candle a minute falls in: up to H1 on the clock (every timeframe divides the hour); H4 counted from the trading day's
// start (17:00 New York), as TradingView counts it from the session
const dayStart = new Map<number, number>();
export function bucket(m: number, tf: number) {
  if (tf <= 60) return Math.floor(m / tf) * tf;
  const h = Math.floor(m / 60); let s = dayStart.get(h);
  if (s == null) { s = m - ((nyMinuteOfDay(m * 60000) - 17 * 60 + 1440) % 1440); if (dayStart.size > 5000) dayStart.clear(); dayStart.set(h, s); }
  return s + Math.floor((m - s) / tf) * tf;
}
export function bars(c1: C1[], tf: number): Bar[] {
  const out: Bar[] = [];
  for (const c of c1) {
    const b = bucket(c.m, tf), l = out[out.length - 1];
    if (l && l.m === b) { if (c.h > l.h) l.h = c.h; if (c.l < l.l) l.l = c.l; l.c = c.c; l.v += c.v ?? 0; l.last = c.m; }
    else out.push({ m: b, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v ?? 0, last: c.m });
  }
  return out;
}
// the M5 EMA 50 at every 1-minute candle (the M5 candle still forming counted as it stands), as the replay draws it
// (seed = where it stands before the first of them, so its first hours are right as well)
export type EmaSeed = { prev: number | null; cur: number | null; last: number | null };
export function ema5Run(c1: C1[], seed?: EmaSeed): { at: Map<number, number>; end: EmaSeed } {
  const k = 2 / 51, at = new Map<number, number>();
  let { prev, cur, last } = seed ?? { prev: null, cur: null, last: null };
  for (const c of c1) { const q = Math.floor(c.m / 5); if (last !== null && q !== last) prev = cur; last = q; cur = prev == null ? c.c : prev + k * (c.c - prev); at.set(c.m, cur); }
  return { at, end: { prev, cur, last } };
}
export const ema5At = (c1: C1[], seed?: EmaSeed) => ema5Run(c1, seed).at;
// vu = the part of each row from up candles (close >= open), as TradingView's Up/Down profile colours it
export type Profile = { lo: number; step: number; v: Float64Array; vu: Float64Array; mx: number; p: number; up: number; dn: number; poc: number; vah: number; val: number };
// volume by price from the 1-minute candles in [a, z] (minutes): each candle's volume spread over its range, value area 70 %
export function profile(c1: C1[], a: number, z: number): Profile | null {
  const L = c1.filter((c) => c.m >= a && c.m <= z);
  if (L.length < 5) return null;
  let lo = Infinity, hi = -Infinity; for (const c of L) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
  const step = Math.max(0.25, Math.round(((hi - lo) / 90) * 4) / 4), nb = Math.floor((hi - lo) / step) + 1, v = new Float64Array(nb), vu = new Float64Array(nb);
  for (const c of L) { const a0 = Math.floor((c.l - lo) / step), a1 = Math.floor((c.h - lo) / step), w = (c.v || 1) / (a1 - a0 + 1), up = c.c >= c.o; for (let b = a0; b <= a1; b++) { v[b] += w; if (up) vu[b] += w; } }
  let p = 0, tot = 0; for (let b = 0; b < nb; b++) { tot += v[b]; if (v[b] > v[p]) p = b; }
  let up = p, dn = p, acc = v[p];
  while (acc < tot * 0.7 && (up < nb - 1 || dn > 0)) { const A = up < nb - 1 ? v[up + 1] : -1, B = dn > 0 ? v[dn - 1] : -1; if (A >= B) { up++; acc += A; } else { dn--; acc += B; } }
  return { lo, step, v, vu, mx: v[p], p, up, dn, poc: lo + (p + 0.5) * step, vah: lo + (up + 1) * step, val: lo + dn * step };
}
// the swing a ZigZag turn needs by default: about $2.50 on M1, $5.60 on M5, $20 on H1 (0.07 % of the price x the square root of
// the minutes, as the replay)
export const zzDefault = (px: number, tf: number) => Math.round(px * 0.0007 * Math.sqrt(tf) * 10) / 10;
// the turning points [bar index, price]
export function zigzag(B: Bar[], dev: number): [number, number][] {
  if (B.length < 3 || !(dev > 0)) return [];
  const P: [number, number][] = []; let tr = 0, hI = 0, lI = 0;
  for (let i = 1; i < B.length; i++) { const b = B[i];
    if (tr === 0) { if (b.h > B[hI].h) hI = i; if (b.l < B[lI].l) lI = i; if (B[hI].h - B[lI].l >= dev) { if (hI < lI) { P.push([hI, B[hI].h]); tr = -1; } else { P.push([lI, B[lI].l]); tr = 1; } } }
    else if (tr === 1) { if (b.h >= B[hI].h) hI = i; else if (B[hI].h - b.l >= dev) { P.push([hI, B[hI].h]); tr = -1; lI = i; } }
    else { if (b.l <= B[lI].l) lI = i; else if (b.h - B[lI].l >= dev) { P.push([lI, B[lI].l]); tr = 1; hI = i; } } }
  if (tr === 1) P.push([hI, B[hI].h]); else if (tr === -1) P.push([lI, B[lI].l]);
  const out: [number, number][] = []; let last = -1; for (const [i, v] of P) if (i > last) { out.push([i, v]); last = i; }
  return out;
}

// 29 Dec (user): the ATR 14 and the RSI 14 of the chart's timeframe, live, as TradingView works them out (ta.atr(14) and
// ta.rsi(close, 14)): the plain average of the first 14 values, then Wilder's smoothing (13/14 of the old + 1/14 of the new).
// One step per candle, so the candle still forming is one step from the state after the last closed one.
export const IND_N = 14, IND_WARM = 300;   // IND_WARM = the candles before the first one shown that start them (what is older weighs nothing)
export type HLC = { m: number; h: number; l: number; c: number };
export type Ind = { n: number; pc: number; tr: number; up: number; dn: number };
export const IND0: Ind = { n: 0, pc: NaN, tr: 0, up: 0, dn: 0 };
export function indStep(s: Ind, b: HLC): Ind {
  if (!s.n) return { n: 1, pc: b.c, tr: b.h - b.l, up: 0, dn: 0 };
  const t = Math.max(b.h - b.l, Math.abs(b.h - s.pc), Math.abs(b.l - s.pc)), d = b.c - s.pc, n = s.n + 1, kt = Math.min(n, IND_N), kd = Math.min(n - 1, IND_N);
  return { n, pc: b.c, tr: s.tr + (t - s.tr) / kt, up: s.up + (Math.max(d, 0) - s.up) / kd, dn: s.dn + (Math.max(-d, 0) - s.dn) / kd };
}
export const atrOf = (s: Ind) => (s.n >= IND_N ? s.tr : null);
export const rsiOf = (s: Ind) => (s.n <= IND_N ? null : s.dn === 0 ? 100 : s.up === 0 ? 0 : 100 - 100 / (1 + s.up / s.dn));
/** ATR and RSI at every candle of B, from the state s before its first one; before = the state before B's last candle, to work that one
 *  out again with the live price */
export function indOf(s: Ind, B: Bar[]): { atr: (number | null)[]; rsi: (number | null)[]; before: Ind } {
  let before = s; const atr: (number | null)[] = [], rsi: (number | null)[] = [];
  for (const b of B) { before = s; s = indStep(s, b); atr.push(atrOf(s)); rsi.push(rsiOf(s)); }
  return { atr, rsi, before };
}
/** the older candles and the page's own after them (the one both have a part of is put together) */
export function joinBars(old: Bar[], own: Bar[]): Bar[] {
  const z = old[old.length - 1], a = own[0];
  if (!z || !a || z.m !== a.m) return [...old, ...own];
  return [...old.slice(0, -1), { m: z.m, o: z.o, h: Math.max(z.h, a.h), l: Math.min(z.l, a.l), c: a.c, v: z.v + a.v, last: a.last }, ...own.slice(1)];
}
/** the last candle of B and the ones after it, with the price of every second (s = its own 1-minute candles) added after B's last minute */
export function liveTail(B: Bar[], s: C1[], tf: number): Bar[] {
  if (!B.length) return [];
  const z = B[B.length - 1], out: Bar[] = [{ ...z }];
  for (const c of s) {
    if (c.m <= z.last) continue;
    const b = bucket(c.m, tf), x = out[out.length - 1];
    if (x.m === b) { if (c.h > x.h) x.h = c.h; if (c.l < x.l) x.l = c.l; x.c = c.c; x.last = c.m; }
    else if (b > x.m) out.push({ m: b, o: c.o, h: c.h, l: c.l, c: c.c, v: 0, last: c.m });
  }
  return out;
}
