// Golden Breakout (24 Dec note): a product of its own (not the Break play). Worked out once on the server from the site's
// XAUUSD 1-minute candles (/api/day-ranges "bo"), the Golden Grid point and the "at most 4 open per side" on the page.
// All times New York (with DST); trading day 17:00 to 17:00 New York, named by the date it ends on.
//  - Day range (DR) = the average high - low of the last 20 closed trading days.
//  - Value area of a level: 0.50 bins, each bin counts the 1-minute candles that touch it; start at the bin with the most
//    candles (the lowest when tied), add the bigger neighbour (the one above when equal) until 70% of all counts; the edges =
//    the top of the highest bin and the bottom of the lowest.
//  - Levels: Day = the last trading day (used the whole day), New York = 08:00-17:00 of the last trading day (used 17:00-02:00),
//    4-hour = the last finished block (used through the next block; blocks 17-22, 22-02, 02-06, 06-10, 10-14, 14-17; the last
//    block of a Friday is used in the first block of the next trading day). At least 300 / 120 / 60 candles.
//  - Signal: the first 30-minute candle (closing on :00 / :30) inside the level's use time, closing at 18:30 or later and before
//    08:00, that closes above the upper edge (buy) or below the lower edge (sell). Once per level and side: when the trend or
//    the points say no, that side of the level is finished.
//  - Trend: the last closed H1 EMA 50 above EMA 200 for a buy, below for a sell.
//  - Points, closed candles only (UTC H1 / H4 candles): a) H1 ADX 14 < 20, b) H4 ADX 14 < 20, c) the trading day's range so far <
//    0.4 DR, d) the range of the last 24 H1 candles < 0.7 DR, e) the last H4 close on the breakout's side of its EMA 50, f) the
//    daily EMA 20 on the breakout's side of the EMA 50 (closes of the closed trading days). Golden Grid point: the taken Golden
//    Grid trades (all four plays) entered in the 6 hours before the entry minute (that minute not counted): +1 when some are on
//    the breakout's side and none against, -1 when any is against. Taken with 5 points or more.
//  - Entry at the open of the next minute; stop 0.15 DR inside the broken edge, then trailing 1.0 DR behind the best price
//    (1-minute highs / lows), never back; inside a minute the old stop is checked first. Out at the open of 16:45, on an early
//    close day 15 minutes before the end of trading. At most 4 open per side; several levels in the same minute are separate
//    trades; cost $17 a lot. R = ((exit - entry) x side x 100 - 17) / (|entry - stop| x 100).
//  EMA: the first value is its start; ADX / ATR: Wilder, the first value the average of the first 14 (as the check list).
import { nyWall, tradingDayOf, addDay, nyMinuteOfDay, tradingDayStart } from "../trading-day";
import type { PTrade } from "../golden-demos/planner";

export const BO_COST = 17, BO_BIN = 0.5, BO_FROM_DAY = "2026-10-26";
// the early closes known ahead (US holidays): used once the day is over, before the next trading day starts
export const BO_EARLY = new Set(["2026-11-26", "2026-11-27", "2026-12-24", "2027-01-18", "2027-02-15"]);
export const BO_LEVELS = ["Day", "New York", "4-hour"] as const;
export const BO_MARKS = ["H1 ADX < 20", "H4 ADX < 20", "day so far < 0.4 DR", "24 H1 range < 0.7 DR", "H4 close vs EMA 50", "daily EMA 20 vs 50"];
// one breakout signal (server): t = the signal candle's close = the entry minute (unix s), lv = level (0 day, 1 New York,
// 2 4-hour), d = trading day, s = side (1 buy, -1 sell), up / lo = the value area's edges, dr = day range, m = points a-f
// (bit 0 = a), tr = trend agrees; e = entry (open of the entry minute, null = no candle), st = first stop; x / xp / xw = exit
// minute (unix s), price and why ("stop" / "end"; x null = still open), sn / bp = the stop and best price now (open trades)
export type BoCand = { t: number; lv: 0 | 1 | 2; d: string; s: 1 | -1; up: number; lo: number; dr: number; m: number; tr: boolean; e: number | null; st: number; x: number | null; xp: number | null; xw: "stop" | "end" | ""; sn: number; bp: number };

const ema = (v: number[], n: number) => { const a = 2 / (n + 1), out: number[] = []; let e: number | null = null; for (const x of v) { e = e == null ? x : a * x + (1 - a) * e; out.push(e); } return out; };
const rma = (v: (number | null)[], n: number) => { const out: (number | null)[] = []; let s: number | null = null; const acc: number[] = [];
  for (const x of v) { if (x == null) { out.push(null); continue; } if (s == null) { acc.push(x); if (acc.length === n) s = acc.reduce((a, b) => a + b, 0) / n; out.push(s); } else { s = (s * (n - 1) + x) / n; out.push(s); } }
  return out; };
type Bar = [number, number, number, number];
function adx(b: Bar[], n = 14) {
  const tr: number[] = [], pdm: number[] = [], mdm: number[] = [];
  for (let k = 0; k < b.length; k++) {
    const [, h, l] = b[k];
    if (k === 0) { tr.push(h - l); pdm.push(0); mdm.push(0); continue; }
    const [, ph, pl, pc] = b[k - 1], up = h - ph, dn = pl - l;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc))); pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  const atr = rma(tr, n), p = rma(pdm, n), m = rma(mdm, n);
  const dx = b.map((_, k) => { const A = atr[k], P = p[k], M = m[k]; if (A == null || P == null || M == null || !A) return null; const pp = (100 * P) / A, mm = (100 * M) / A; return Math.abs(pp - mm) / (pp + mm ? pp + mm : 1); });
  return rma(dx, n).map((x) => (x == null ? null : 100 * x));
}
function bars(T: number[], O: number[], H: number[], L: number[], C: number[], sec: number) {
  const keys: number[] = [], out: Bar[] = [];
  for (let i = 0; i < T.length; i++) {
    const k = T[i] - (T[i] % sec);
    if (keys.length && keys[keys.length - 1] === k) { const b = out[out.length - 1]; if (H[i] > b[1]) b[1] = H[i]; if (L[i] < b[2]) b[2] = L[i]; b[3] = C[i]; }
    else { keys.push(k); out.push([O[i], H[i], L[i], C[i]]); }
  }
  return { keys, out };
}
// first index with T[i] >= t
const lb = (T: number[], t: number) => { let a = 0, b = T.length; while (a < b) { const m = (a + b) >> 1; if (T[m] < t) a = m + 1; else b = m; } return a; };
const lastClosed = (keys: number[], sec: number, t: number) => { let a = 0, b = keys.length; while (a < b) { const m = (a + b) >> 1; if (keys[m] + sec <= t) a = m + 1; else b = m; } return a - 1; };
const nyTs = (day: string, h: number) => Math.floor(nyWall(day, h) / 1000);
const dayStartS = (d: string) => Math.floor(tradingDayStart(d) / 1000);
const BLOCKS: [number, number][] = [[17, 22], [22, 2], [2, 6], [6, 10], [10, 14], [14, 17]];
const blockSpan = (d: string, k: number): [number, number] => { const [a, b] = BLOCKS[k]; return [nyTs(a >= 17 || a === 22 ? addDay(d, -1) : d, a), nyTs(b === 22 ? addDay(d, -1) : d, b)]; };

function valueArea(H: number[], L: number[], a: number, b: number): [number, number] {
  const cnt = new Map<number, number>();
  for (let i = a; i < b; i++) for (let k = Math.floor(L[i] / BO_BIN), e = Math.floor(H[i] / BO_BIN); k <= e; k++) cnt.set(k, (cnt.get(k) ?? 0) + 1);
  let tot = 0, best = -1, poc = 0, kmin = Infinity, kmax = -Infinity;
  for (const [k, v] of cnt) { tot += v; if (v > best || (v === best && k < poc)) { best = v; poc = k; } if (k < kmin) kmin = k; if (k > kmax) kmax = k; }
  let lo = poc, hi = poc, s = cnt.get(poc)!;
  while (s < 0.7 * tot) {
    const up = hi < kmax ? cnt.get(hi + 1) ?? 0 : -1, dn = lo > kmin ? cnt.get(lo - 1) ?? 0 : -1;
    if (up >= dn) { hi++; s += Math.max(up, 0); } else { lo--; s += Math.max(dn, 0); }
  }
  return [(hi + 1) * BO_BIN, lo * BO_BIN];
}

// T = candle start (unix s, ascending) with o h l c; nowMs = now (a trading day counts as an early close only once it is over)
export function buildBreakouts(T: number[], O: number[], H: number[], L: number[], C: number[], nowMs = Date.now()): BoCand[] {
  const N = T.length; if (!N) return [];
  // trading days and their candles [first, last + 1)
  const DAYS: string[] = [], span = new Map<string, [number, number]>();
  for (let i = 0; i < N; i++) { const d = tradingDayOf(T[i] * 1000), s = span.get(d); if (s) s[1] = i + 1; else { span.set(d, [i, i + 1]); DAYS.push(d); } }
  const dix = new Map(DAYS.map((d, k) => [d, k]));
  // closed trading day -> end of trading (unix s) when its last candle ends before 16:30: only once a later trading day has candles
  // (a gap in the feed is not an early close), or for a known early close once the day is over (the holidays before Monday)
  const early = new Map<string, number>();
  DAYS.forEach((d, k) => { const last = T[span.get(d)![1] - 1] + 60; if (last < nyTs(d, 16.5) && (k + 1 < DAYS.length || (BO_EARLY.has(d) && nowMs >= tradingDayStart(addDay(d, 1))))) early.set(d, last); });
  const rangeOf = (a: number, b: number) => { let h = -Infinity, l = Infinity; for (let i = a; i < b; i++) { if (H[i] > h) h = H[i]; if (L[i] < l) l = L[i]; } return h - l; };
  const dr = new Map<string, number>();
  DAYS.forEach((d, k) => { if (k < 20) return; let s = 0; for (let j = k - 20; j < k; j++) { const [a, b] = span.get(DAYS[j])!; s += rangeOf(a, b); } dr.set(d, s / 20); });
  const h1 = bars(T, O, H, L, C, 3600), h4 = bars(T, O, H, L, C, 14400);
  const h1c = h1.out.map((b) => b[3]), h1e50 = ema(h1c, 50), h1e200 = ema(h1c, 200), h1adx = adx(h1.out), h4adx = adx(h4.out), h4e50 = ema(h4.out.map((b) => b[3]), 50);
  const dclose = DAYS.map((d) => C[span.get(d)![1] - 1]), de20 = ema(dclose, 20), de50 = ema(dclose, 50);
  const from = dayStartS(BO_FROM_DAY);
  // levels: [level, day, upper, lower, use from, use to]
  const lv: [0 | 1 | 2, string, number, number, number, number][] = [];
  for (let k = 1; k < DAYS.length; k++) {
    const d = DAYS[k], [pa, pb] = span.get(DAYS[k - 1])!;
    const nx = k + 1 < DAYS.length ? DAYS[k + 1] : addDay(d, 1);
    if (pb - pa >= 300) { const [u, l] = valueArea(H, L, pa, pb); lv.push([0, d, u, l, dayStartS(d), dayStartS(addDay(d, 1))]); }
    { const a = lb(T, nyTs(DAYS[k - 1], 8)), b = lb(T, nyTs(DAYS[k - 1], 17)); if (b - a >= 120) { const [u, l] = valueArea(H, L, a, b); lv.push([1, d, u, l, dayStartS(d), nyTs(d, 2)]); } }
    for (let q = 0; q < 6; q++) {
      const [a0, b0] = blockSpan(d, q), a = lb(T, a0), b = lb(T, b0); if (b - a < 60) continue;
      const [u0, u1] = q + 1 < 6 ? blockSpan(d, q + 1) : blockSpan(nx, 0), [u, l] = valueArea(H, L, a, b);
      lv.push([2, tradingDayOf(u0 * 1000), u, l, u0, u1]);
    }
  }
  const closeAt = (t: number) => { const a = lb(T, t - 1800), b = lb(T, t); return b > a ? C[b - 1] : null; };
  const sig: [number, 0 | 1 | 2, 1 | -1, number, number][] = [];
  for (const [l, d, up, lo, u0, u1] of lv) {
    if (u1 <= from || !dr.has(d)) continue;
    for (const s of [1, -1] as const) for (let t = (Math.floor(u0 / 1800) + 1) * 1800; t <= u1; t += 1800) {
      const hm = nyMinuteOfDay(t * 1000); if (!(t - 1800 >= u0 && (hm >= 18 * 60 + 30 || hm < 8 * 60))) continue;
      const c = closeAt(t); if (c != null && (s === 1 ? c > up : c < lo)) { sig.push([t, l, s, up, lo]); break; }
    }
  }
  // the order of the check list: time, then level (4-hour, New York, Day), then sell before buy
  const LO = [2, 1, 0];
  sig.sort((a, b) => a[0] - b[0] || LO[a[1]] - LO[b[1]] || a[2] - b[2]);
  const out: BoCand[] = [];
  for (const [t, l, s, up, lo] of sig) {
    const d = tradingDayOf((t - 1) * 1000), R = dr.get(d); if (R == null) continue;
    const i1 = lastClosed(h1.keys, 3600, t), i4 = lastClosed(h4.keys, 14400, t), kd = (dix.get(d) ?? 0) - 1;
    const a1 = h1adx[i1], a4 = h4adx[i4];
    let hs = -Infinity, ls = Infinity; for (let j = Math.max(0, i1 - 23); j <= i1; j++) { if (h1.out[j][1] > hs) hs = h1.out[j][1]; if (h1.out[j][2] < ls) ls = h1.out[j][2]; }
    const mk = [a1 != null && a1 < 20, a4 != null && a4 < 20, rangeOf(lb(T, dayStartS(d)), lb(T, t)) < 0.4 * R, hs - ls < 0.7 * R, (h4.out[i4][3] - h4e50[i4]) * s > 0, kd >= 0 && (de20[kd] - de50[kd]) * s > 0];
    const m = mk.reduce((a, x, j) => a | (x ? 1 << j : 0), 0), tr = (h1e50[i1] - h1e200[i1]) * s > 0;
    const ei = lb(T, t), e = ei < N && T[ei] < t + 600 ? O[ei] : null, st = s === 1 ? up - 0.15 * R : lo + 0.15 * R;
    const c: BoCand = { t, lv: l, d, s, up, lo, dr: R, m, tr, e, st, x: null, xp: null, xw: "", sn: st, bp: e ?? 0 };
    if (e != null) {
      const end = early.get(d), xt = end != null ? end - 900 : nyTs(d, 16.75);
      let best = e, sp = st;
      for (let i = ei; i < N && T[i] < xt + 60; i++) {
        if (T[i] >= xt) { c.x = T[i]; c.xp = O[i]; c.xw = "end"; break; }
        if (s === 1 ? L[i] <= sp : H[i] >= sp) { c.x = T[i]; c.xp = sp; c.xw = "stop"; break; }
        best = s === 1 ? Math.max(best, H[i]) : Math.min(best, L[i]);
        sp = s === 1 ? Math.max(sp, best - R) : Math.min(sp, best + R);
      }
      c.sn = sp; c.bp = best;
    }
    out.push(c);
  }
  return out;
}

// ---- the page: the Golden Grid point, the points, taken or not, and the result
// grid = the taken Golden Grid trades (all four plays): [entry (unix s), side]
export type BoRow = BoCand & { gp: number; pts: number; taken: boolean; why: string; R: number | null; dist: number | null; key: string };
export const boKey = (c: BoCand) => `GBO|${c.t}|${c.lv}|${c.s}`;
// 24 Dec (team, message 2, point 3): the Golden Grid point and taken / not taken of each signal, stored at the minute of the signal
// (the server keeps them, C:\sites\data\bo-points.json): key -> [the point, 1 taken / 0 not]; a stored signal is not worked out again
export type BoKeep = Record<string, [number, number]>;
// a signal is stored once its entry candle is there (or its entry window is over)
export const boKeepable = (c: BoCand, nowMs = Date.now()) => c.t * 1000 <= nowMs && (c.e != null || nowMs >= (c.t + 600) * 1000);
export function boRows(cands: BoCand[], grid: [number, number][], keep: BoKeep | null = null): BoRow[] {
  const G = [...grid].sort((a, b) => a[0] - b[0]), gt = G.map((g) => g[0]);
  const out: BoRow[] = [];
  let open: [number, number][] = [];   // [exit (unix s, Infinity = open), side]
  for (const c of cands) {
    const a = lb(gt, c.t - 6 * 3600), b = lb(gt, c.t);
    let on = false, against = false; for (let j = a; j < b; j++) { if (G[j][1] === c.s) on = true; else against = true; }
    const kept = keep?.[boKey(c)], gp = kept ? kept[0] : against ? -1 : on ? 1 : 0, nm = [0, 1, 2, 3, 4, 5].filter((j) => c.m & (1 << j)).length, pts = nm + gp;
    const r: BoRow = { ...c, gp, pts, taken: false, why: "", R: null, dist: c.e == null ? null : Math.abs(c.e - c.st), key: boKey(c) };
    if (!c.tr) r.why = "trend";
    else if (pts < 5) r.why = "points";
    else if (c.e == null) r.why = "no candle";
    else {
      open = open.filter((o) => o[0] > c.t);
      if (open.filter((o) => o[1] === c.s).length >= 4) r.why = "4 open on the side";
      else { r.taken = true; open.push([c.x ?? Infinity, c.s]); if (c.xp != null) r.R = ((c.xp - c.e) * c.s * 100 - BO_COST) / (r.dist! * 100); }
    }
    // a stored signal keeps its taken / not taken as it was at its minute
    if (kept && !!kept[1] !== r.taken) {
      if (kept[1] && c.e != null) { r.taken = true; r.why = ""; open.push([c.x ?? Infinity, c.s]); if (c.xp != null) r.R = ((c.xp - c.e) * c.s * 100 - BO_COST) / (r.dist! * 100); }
      else if (!kept[1] && r.taken) { r.taken = false; r.R = null; r.why = "stored not taken"; open = open.filter((o) => !(o[0] === (c.x ?? Infinity) && o[1] === c.s)); }
    }
    out.push(r);
  }
  return out;
}
// the taken Golden Grid trades for the Golden Grid point: [entry (unix s), side] of the rows taken with the rules
export const gridTaken = (rows: { side: string; rl?: { inR: boolean; t0: string } | null }[]): [number, number][] =>
  rows.filter((r) => r.rl?.inR && Number.isFinite(Date.parse(r.rl.t0))).map((r) => [Math.floor(Date.parse(r.rl!.t0) / 1000), r.side.toLowerCase() === "buy" ? 1 : -1]);
// a taken breakout for the account lines at a risk: plan lot = risk / (100 x distance) (the line rounds it down), its result at
// one lot after the cost; an open breakout runs to the minute now with no result yet
export function boPT(b: BoRow, risk: number, nowMin = Math.floor(Date.now() / 60000)): PTrade | null {
  if (!b.taken || b.e == null || !b.dist) return null;
  const s0 = Math.floor(b.t / 60), open = b.x == null || b.xp == null;
  return { key: b.key, play: 4, s0, x: open ? Math.max(s0 + 1, nowMin) : Math.max(s0, Math.floor(b.x! / 60)), e: b.e, dir: b.s, lot: risk / (100 * b.dist), v1: open ? 0 : (b.xp! - b.e) * b.s * 100 - BO_COST,
    stopD: b.dist, day: tradingDayOf(b.t * 1000), rs: b.dist, tr: b.dr, ...(open ? { run: true } : {}) };
}
export const boMarks = (m: number) => [0, 1, 2, 3, 4, 5].map((j) => !!(m & (1 << j)));
export const boNMarks = (m: number) => boMarks(m).filter(Boolean).length;
// the lot at a risk (dollars at the first stop): risk / (100 x distance), rounded down to 0.01, at least 0.01
export const boLot = (risk: number, dist: number) => Math.max(0.01, Math.floor((risk / (100 * dist)) * 100 + 1e-9) / 100);
// the R statistics above the rows: total R, share won, the longest losing run, the deepest fall in R (in the order they closed)
export function boStats(rows: BoRow[]) {
  const T = rows.filter((r) => r.taken && r.R != null).sort((a, b) => (a.x! - b.x!) || a.t - b.t);
  let tot = 0, won = 0, run = 0, worst = 0, pk = 0, dd = 0;
  for (const r of T) { tot += r.R!; if (r.R! > 0) { won++; run = 0; } else { run++; worst = Math.max(worst, run); } pk = Math.max(pk, tot); dd = Math.min(dd, tot - pk); }
  return { n: T.length, total: tot, won: T.length ? won / T.length : 0, losingRun: worst, fall: dd };
}
