// Small readings shared by the waiting orders (waiting.ts, on paper) and the rows the site writes itself (site-rows.ts), without the
// page's engine: the closed H1 candles with ADX / EMA trend / ATR, New York and London clocks, the charts of Golden Break.

// Golden Break charts M5, M10, M12, M15, M20, M30, H1 (an M6 alert ran by mistake)
export const BREAK_TFS = new Set(["5", "10", "12", "15", "20", "30", "60"]);
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const LON = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" });
/** minute of the New York day / hour of the London day of minute m (of the epoch) */
export const nyMin = (m: number) => { const [h, x] = NY.format(new Date(m * 60000)).split(":").map(Number); return h * 60 + x; };
export const lonHour = (m: number) => Number(LON.format(new Date(m * 60000)));

/** 1-minute candles by minute of the epoch: index = minute - pb, NaN = no candle (o = the opens, where they are known) */
export type Px = { pb: number; h: Float64Array; l: Float64Array; c: Float64Array; o?: Float64Array };
export type H1 = { s: number[]; adx: (number | null)[]; up: (number | null)[]; atr: (number | null)[]; c: number[] };
/** closed H1 candles of the 1-minute candles: Wilder ADX (14), EMA 50 against EMA 200, ATR (14) */
export function hours(px: Px): H1 {
  const s: number[] = [], h: number[] = [], l: number[] = [], c: number[] = [];
  for (let i = 0; i < px.c.length; i++) {
    if (Number.isNaN(px.c[i])) continue;
    const k = Math.floor((px.pb + i) / 60);
    if (s[s.length - 1] !== k) { s.push(k); h.push(px.h[i]); l.push(px.l[i]); c.push(px.c[i]); }
    else { const j = s.length - 1; h[j] = Math.max(h[j], px.h[i]); l[j] = Math.min(l[j], px.l[i]); c[j] = px.c[i]; }
  }
  const n = 14, adx: (number | null)[] = [], up: (number | null)[] = [], atr: (number | null)[] = [];
  let tr = 0, dp = 0, dm = 0, dx: number[] = [], a: number | null = null, f = c[0], g = c[0];
  for (let i = 0; i < s.length; i++) {
    const t = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i];
    const u = i ? h[i] - h[i - 1] : 0, d = i ? l[i - 1] - l[i] : 0, p = u > d && u > 0 ? u : 0, q = d > u && d > 0 ? d : 0;
    if (i < n) { tr += t / n; dp += p / n; dm += q / n; } else { tr += (t - tr) / n; dp += (p - dp) / n; dm += (q - dm) / n; }
    if (i >= n && tr > 0) {
      const sum = dp + dm, x = sum > 0 ? (100 * Math.abs(dp - dm)) / sum : 0;
      if (a == null) { dx.push(x); if (dx.length === n) { a = dx.reduce((y, z) => y + z, 0) / n; dx = []; } } else a += (x - a) / n;
    }
    f += (2 / 51) * (c[i] - f); g += (2 / 201) * (c[i] - g);
    adx.push(a); up.push(i > 200 ? (f > g ? 1 : -1) : null); atr.push(i >= n ? tr : null);
  }
  return { s, adx, up, atr, c };
}
/** the index of the last H1 candle closed at minute m */
export const closedAt = (H: H1, m: number) => { const k = Math.floor(m / 60) - 1; let a = 0, b = H.s.length; while (a < b) { const x = (a + b) >> 1; if (H.s[x] <= k) a = x + 1; else b = x; } return a - 1; };
/** the last closed H4 candle (from 22:00, 02:00, 06:00 ... UTC) at minute m: EMA 50 minus EMA 200 of its closes */
export function h4Gap(px: Px, m: number): number {
  const end = Math.floor((m + 120) / 240); let f = NaN, g = NaN, k0 = NaN, last = NaN;
  const put = () => { if (Number.isNaN(last)) return; if (Number.isNaN(f)) { f = last; g = last; } f += (2 / 51) * (last - f); g += (2 / 201) * (last - g); };
  for (let i = 0; i < px.c.length; i++) { if (Number.isNaN(px.c[i])) continue; const k = Math.floor((px.pb + i + 120) / 240); if (k >= end) break; if (k !== k0) { put(); k0 = k; } last = px.c[i]; }
  put(); return f - g;
}

/** Golden Pulse stops a Reclaim: H1 efficiency (12) e, the day's range in H1 ATR (14) r */
export const pulseRule = (e: number, r: number) => (e < 0.15 && (r < 2 || r >= 4)) || (e >= 0.15 && e < 0.3 && r < 2);
/** its two readings at minute m: from closed H1 candles, the day's range (from 22:00 UTC) up to the minute before m */
export function pulseAt(px: Px, H: H1, m: number): { eff: number; drr: number } | null {
  const i = closedAt(H, m); if (i < 13 || H.atr[i] == null) return null;
  let den = 0; for (let k = i - 11; k <= i; k++) den += Math.abs(H.c[k] - H.c[k - 1]);
  const day = Math.floor((m - 1320) / 1440) * 1440 + 1320; let hi = -Infinity, lo = Infinity;
  for (let k = Math.max(day, px.pb); k < m && k - px.pb < px.c.length; k++) { const v = px.h[k - px.pb]; if (Number.isNaN(v)) continue; hi = Math.max(hi, v); lo = Math.min(lo, px.l[k - px.pb]); }
  return hi > lo ? { eff: den > 0 ? Math.abs(H.c[i] - H.c[i - 12]) / den : 0, drr: (hi - lo) / H.atr[i]! } : null;
}
