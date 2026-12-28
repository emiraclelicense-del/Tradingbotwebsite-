// 12 Dec Part K readings at the entry of a script row, from closed 1-minute candles (the same sums as the scratchpad
// kread.py that built kmove.json up to 11 Dec 22:00 UTC; later rows are read live on the website from m1_candles).
// K1 a) M15 EMA50 vs EMA200 with the trade, b) H4 Supertrend (10 Wilder, 3) on 4-hour candles from 22:00 UTC with the trade,
//    c) range position of the last 1,440 closed 1-minute candles. K2 EMA 50 cell (Bounce: M15; Rebound: M5 or M15): last 1-minute
//    close within 0.3 ATR14 of the EMA50 and the EMA50 slope (now vs 5 candles earlier) with the trade. K3 clear 15-minute trend:
//    ADX14 / ER20 / CHOP14 score, +DI / -DI.
// A reading = [M15 trend with 1/0, H4 Supertrend with 1/0, range position, EMA 50 cell 1/0 ('' = not used), clear 1/0, direction 1 / -1]

export type M1 = { t: number; o: number; h: number; l: number; c: number }; // t = open time, unix seconds
export type KReading = (number | string)[];
type Bar = [number, number, number, number, number]; // start, open, high, low, close

const ema = (v: number[], n: number) => { const a = 2 / (n + 1); let e: number | null = null; return v.map((x) => (e = e === null ? x : e + a * (x - e))); };
function wilder(v: number[], n: number) {
  const out: (number | null)[] = new Array(v.length).fill(null); let s: number | null = null;
  for (let i = 0; i < v.length; i++) {
    if (i < n - 1) continue;
    if (s === null) { let sum = 0; for (let k = i - n + 1; k <= i; k++) sum += v[k]; s = sum / n; } else s = (s * (n - 1) + v[i]) / n;
    out[i] = s;
  }
  return out;
}
const trs = (c: Bar[]) => c.map((x, i) => (i === 0 ? x[2] - x[3] : Math.max(x[2] - x[3], Math.abs(x[2] - c[i - 1][4]), Math.abs(x[3] - c[i - 1][4]))));
function agg(m: M1[], sec: number, anchor = 0) {
  const out: Bar[] = [];
  for (const x of m) {
    const s = x.t - (((x.t - anchor) % sec) + sec) % sec, last = out[out.length - 1];
    if (last && last[0] === s) { last[2] = Math.max(last[2], x.h); last[3] = Math.min(last[3], x.l); last[4] = x.c; } else out.push([s, x.o, x.h, x.l, x.c]);
  }
  return out;
}
// index of the last value <= x (bisect_right - 1) / first index with value >= x (bisect_left)
function bisectRight(a: number[], x: number) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= x) lo = mid + 1; else hi = mid; } return lo; }
function bisectLeft(a: number[], x: number) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < x) lo = mid + 1; else hi = mid; } return lo; }

// m: 1-minute candles sorted by time (one per minute). Returns read(entry unix s, side 1 buy / -1 sell, play 0 Bounce / 1 Break / 2 Rebound / 3 Reclaim).
export function kReader(m: M1[]) {
  const T = m.map((x) => x.t), C1 = m.map((x) => x.c), H1 = m.map((x) => x.h), L1 = m.map((x) => x.l);
  if (!T.length) return () => null;
  const LAST = T[T.length - 1] + 60;
  const frame = (c: Bar[], sec: number) => { const cl = c.map((x) => x[4]); return { S: c.map((x) => x[0]), sec, c, cl, e50: ema(cl, 50), atr: wilder(trs(c), 14), e200: ema(cl, 200) }; };
  const M15 = agg(m, 900), M5 = agg(m, 300), H4 = agg(m, 14400, 22 * 3600);
  const F15 = frame(M15, 900), F5 = frame(M5, 300);
  // M15 ADX / DI (Wilder 14)
  const c = M15, n = c.length;
  const pdm = c.map((x, i) => (i === 0 ? 0 : x[2] - c[i - 1][2] > c[i - 1][3] - x[3] ? Math.max(x[2] - c[i - 1][2], 0) : 0));
  const mdm = c.map((x, i) => (i === 0 ? 0 : c[i - 1][3] - x[3] > x[2] - c[i - 1][2] ? Math.max(c[i - 1][3] - x[3], 0) : 0));
  const tr15 = trs(c), sTR = wilder(tr15, 14), sP = wilder(pdm, 14), sM = wilder(mdm, 14);
  const pdi = sTR.map((t, i) => (t === null || t === 0 ? null : (100 * sP[i]!) / t));
  const mdi = sTR.map((t, i) => (t === null || t === 0 ? null : (100 * sM[i]!) / t));
  const dx = pdi.map((p, i) => (p === null || p + mdi[i]! === 0 ? null : (100 * Math.abs(p - mdi[i]!)) / (p + mdi[i]!)));
  const adx: (number | null)[] = new Array(n).fill(null);
  { let s: number | null = null, cnt = 0; const k0 = dx.findIndex((x) => x !== null);
    for (let i = Math.max(k0, 0); k0 >= 0 && i < n; i++) {
      if (dx[i] === null) continue;
      cnt++; if (cnt < 14) continue;
      if (s === null) { let sum = 0; for (let k = i - 13; k <= i; k++) sum += dx[k] ?? 0; s = sum / 14; } else s = (s * 13 + dx[i]!) / 14;
      adx[i] = s;
    } }
  // H4 Supertrend (10 Wilder, 3)
  const atr4 = wilder(trs(H4), 10), st: (number | null)[] = new Array(H4.length).fill(null);
  { let up: number | null = null, dn: number | null = null, dirn = 1;
    for (let i = 0; i < H4.length; i++) {
      const a = atr4[i]; if (a === null) continue;
      const x = H4[i], hl2 = (x[2] + x[3]) / 2, pc = H4[i - 1][4];
      let u = hl2 - 3 * a, d = hl2 + 3 * a;
      if (up !== null) u = pc > up ? Math.max(u, up) : u;
      if (dn !== null) d = pc < dn ? Math.min(d, dn) : d;
      if (up !== null) dirn = dirn === -1 && x[4] > dn! ? 1 : dirn === 1 && x[4] < up ? -1 : dirn;
      up = u; dn = d; st[i] = dirn;
    } }
  const S4 = H4.map((x) => x[0]);
  const lastClosed = (S: number[], sec: number, tm: number) => bisectRight(S, tm - sec) - 1;
  const cell = (F: ReturnType<typeof frame>, tm: number, dr: number, c1: number) => {
    const i = lastClosed(F.S, F.sec, tm), a = F.atr[i];
    if (i < 205 || a === null) return null;
    return Math.abs(c1 - F.e50[i]) <= 0.3 * a && (F.e50[i] - F.e50[i - 5]) * dr > 0 ? 1 : 0;
  };
  return (tm: number, dr: number, play: number): KReading | null => {
    if (tm > LAST || tm < T[0] + 30 * 86400) return null;   // (28 Dec: every reading ends at the candle before the entry minute)
    const b = bisectLeft(T, tm);
    if (b < 1440 || T[b - 1] < tm - 3 * 86400) return null;
    const i15 = lastClosed(F15.S, 900, tm), i4 = lastClosed(S4, 14400, tm);
    if (i15 < 1000 || i4 < 20 || st[i4] === null || adx[i15] === null) return null;
    const t15 = (F15.e50[i15] - F15.e200[i15]) * dr > 0 ? 1 : 0, s4 = st[i4] === dr ? 1 : 0;
    let hh = -Infinity, ll = Infinity; for (let k = b - 1440; k < b; k++) { if (H1[k] > hh) hh = H1[k]; if (L1[k] < ll) ll = L1[k]; }
    const c1 = C1[b - 1], pos = hh > ll ? (c1 - ll) / (hh - ll) : 0.5;
    const cl = F15.cl; let den = 0; for (let k = i15 - 19; k <= i15; k++) den += Math.abs(cl[k] - cl[k - 1]);
    const er = Math.abs(cl[i15] - cl[i15 - 20]) / den;
    let rh = -Infinity, rl = Infinity, trSum = 0; for (let k = i15 - 13; k <= i15; k++) { rh = Math.max(rh, M15[k][2]); rl = Math.min(rl, M15[k][3]); trSum += tr15[k]; }
    const rng = rh - rl, chop = rng > 0 ? (100 * Math.log10(trSum / rng)) / Math.log10(14) : 100, a = adx[i15]!;
    const sc = (a > 25 ? 1 : a < 20 ? -1 : 0) + (er > 0.5 ? 1 : er < 0.3 ? -1 : 0) + (chop < 38.2 ? 1 : chop > 61.8 ? -1 : 0);
    const clear = sc >= 2 ? 1 : 0, kdir = pdi[i15]! > mdi[i15]! ? 1 : -1;
    const ce = play === 0 ? cell(F15, tm, dr, c1) : play === 2 ? Math.max(cell(F5, tm, dr, c1) ?? 0, cell(F15, tm, dr, c1) ?? 0) : null;
    return [t15, s4, Math.round(pos * 1000) / 1000, ce ?? "", clear, kdir]; // range position at 3 decimals, as kmove.json
  };
}

// the entry minute of a tv_trades row as kread.py takes it: Bounce / Break = opened_at (else closed_at), Rebound / Reclaim = closed_at
export function kEntry(r: { key: string; opened_at?: string | null; closed_at: string }) {
  const rr = r.key.startsWith("GRB|") || r.key.startsWith("GRC|");
  const s = Math.floor(Date.parse(rr ? r.closed_at : r.opened_at || r.closed_at) / 1000);
  return Number.isFinite(s) ? s - (s % 60) : null;
}
export const kPlay = (key: string) => (key.startsWith("BGXI|") ? 0 : key.startsWith("GBRK|") ? 1 : key.startsWith("GRB|") ? 2 : key.startsWith("GRC|") ? 3 : -1);
