// Golden Dashboard, live chart (Kaiser 22 Dec, items 10 and 11): the candles of a timeframe, the M5 EMA 50 (the runner's line),
// the volume profile of the trading day so far (POC, value area 70 %, VAH, VAL) and the day before, and the ZigZag. The same sums
// as the replay (app/replay/replay-app.js: profile, zzDraw), so the two charts agree.
export type C1 = { m: number; o: number; h: number; l: number; c: number; v?: number };   // m = UTC minute
export type Bar = { m: number; o: number; h: number; l: number; c: number; v: number; last: number };   // last = its last 1-minute candle's minute

export function bars(c1: C1[], tf: number): Bar[] {
  const out: Bar[] = [];
  for (const c of c1) {
    const b = Math.floor(c.m / tf) * tf, l = out[out.length - 1];
    if (l && l.m === b) { if (c.h > l.h) l.h = c.h; if (c.l < l.l) l.l = c.l; l.c = c.c; l.v += c.v ?? 0; l.last = c.m; }
    else out.push({ m: b, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v ?? 0, last: c.m });
  }
  return out;
}
// the M5 EMA 50 at every 1-minute candle (the M5 candle still forming counted as it stands), as the replay draws it
export function ema5At(c1: C1[]): Map<number, number> {
  const k = 2 / 51, out = new Map<number, number>();
  let prev: number | null = null, cur: number | null = null, last: number | null = null;
  for (const c of c1) { const q = Math.floor(c.m / 5); if (last !== null && q !== last) prev = cur; last = q; cur = prev == null ? c.c : prev + k * (c.c - prev); out.set(c.m, cur); }
  return out;
}
export type Profile = { lo: number; step: number; v: Float64Array; mx: number; p: number; up: number; dn: number; poc: number; vah: number; val: number };
// volume by price from the 1-minute candles in [a, z] (minutes): each candle's volume spread over its range, value area 70 %
export function profile(c1: C1[], a: number, z: number): Profile | null {
  const L = c1.filter((c) => c.m >= a && c.m <= z);
  if (L.length < 5) return null;
  let lo = Infinity, hi = -Infinity; for (const c of L) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
  const step = Math.max(0.25, Math.round(((hi - lo) / 90) * 4) / 4), nb = Math.floor((hi - lo) / step) + 1, v = new Float64Array(nb);
  for (const c of L) { const a0 = Math.floor((c.l - lo) / step), a1 = Math.floor((c.h - lo) / step), w = (c.v || 1) / (a1 - a0 + 1); for (let b = a0; b <= a1; b++) v[b] += w; }
  let p = 0, tot = 0; for (let b = 0; b < nb; b++) { tot += v[b]; if (v[b] > v[p]) p = b; }
  let up = p, dn = p, acc = v[p];
  while (acc < tot * 0.7 && (up < nb - 1 || dn > 0)) { const A = up < nb - 1 ? v[up + 1] : -1, B = dn > 0 ? v[dn - 1] : -1; if (A >= B) { up++; acc += A; } else { dn--; acc += B; } }
  return { lo, step, v, mx: v[p], p, up, dn, poc: lo + (p + 0.5) * step, vah: lo + (up + 1) * step, val: lo + dn * step };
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
