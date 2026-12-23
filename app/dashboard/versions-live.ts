// Golden Dashboard, Golden Grid versions, live (20 Dec pack, step 3): the page computes Golden Shield, Golden Power and Golden
// Balance itself from its own closed trades (the trades of Golden Origin), the daily candles (/api/day-ranges d1) and the 1-minute
// prices (golden-data four). Rules (spec section B):
//   R1 trend side   = daily Supertrend (7, 3) of the last closed trading day: ATR 7 (Wilder, first = average of 7 true ranges), hl2
//                     bands, daily candles 17:00 to 17:00 New York. "With" = the trade's side equals it.
//   R2 trend switch = group: every against-trend trade; its Golden Origin result (lot used, after cost) over the previous 20 trading
//                     days below 0 -> against-trend Bounces and Reclaims are skipped today.
//   R3 S1           = group: Bounces and Reclaims on M1-M6 against the daily EMA 20 / 50 side; N = 5; skips the group.
//                     For the first 20 live trading days (26 Oct - 20 Nov) R2 and R3 take their states from the team's file.
//   R4 Fed day      = the whole FOMC trading day is out.
//   R5 weekly cap   = at a day's close: the version's own week so far (lot used) -$100,000 or worse and ATR 14 at the previous close
//                     30 or more -> the rest of the week is not traded.
//   R7 stand-aside  = Golden Shield and Golden Balance: the version's own paper line at 1 lot below its 20-day average at a day's close
//                     -> the next trading day is not traded (the paper keeps scoring).
//   Exits (Golden Power and Golden Balance): E1 every Rebound, target 4 x the stop distance, stop where it is, closed at the 4-hour mark;
//   E2 with-trend Bounce = the page's Run; E3 with-trend Reclaim = half at the first target, the rest with the stop at entry, closed
//   16:45 New York; E4 against-trend Reclaim = target 2 x the first-target distance, closed 16:45 New York. Before the first target a
//   Reclaim stops at the first 5-minute close beyond its row stop, at least $10 from the entry (the 5-minute bar the entry falls in
//   counts). First target: +$7 on M1-M6, the zone depth (entry to row stop) from M7. Break and the rest: Golden Map, as Golden Origin.
import { COST, FOMC_MS, GRID_BASE_LOT, ONE_LOT, num, type GoldenData } from "../golden-demos/engine";
import { minutePx } from "../golden-demos/four";
import { tradingDayEnd, tradingDayOf, tradingWeekOf } from "../trading-day";
import type { CT } from "./model";
import type { SwDay, VDay, VersionK } from "./versions";

export const LIVE_START = "2026-10-26";
export const FILE_STATES_END = "2026-11-20";   // the first 20 live trading days: R2 / R3 states from the team's file
// 23 Dec: the Golden Grid base lot 0.1 -> the cap / 10 (was -100,000)
const WEEK_CAP = -100000 * GRID_BASE_LOT, CAP_ATR = 30, ASIDE_N = 20;
const FED = new Set(FOMC_MS.map((f) => tradingDayOf(f)));

// ---- R1 / R5: the day states from the daily candles (a day reads the trading days closed before it) ----
export type DayState = { trend: "up" | "down" | ""; ema: "up" | "down" | ""; atr: number | null };
export function dayStatesOf(d1: GoldenData["d1"], quiet: GoldenData["quiet"], upTo: string): Map<string, DayState> {
  const out = new Map<string, DayState>();
  // 1 Sep is a partial first day (the 1-minute candles start at 00:00 UTC): the candles run from 2 Sep
  const D = Object.entries(d1 ?? {}).filter(([d]) => d > "2026-09-01").sort((a, b) => a[0].localeCompare(b[0]));
  const wilder = (n: number) => { const o: (number | null)[] = []; let pc: number | null = null, a: number | null = null, k = 0, s = 0;
    for (const [, [, h, l, c]] of D) { const tr = pc == null ? h - l : Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)); pc = c; k++;
      if (k < n) s += tr; else if (k === n) a = (s + tr) / n; else a = (a! * (n - 1) + tr) / n; o.push(a); }
    return o; };
  const A7 = wilder(7), A14 = wilder(14), dirs: (1 | -1 | null)[] = [];
  let up: number | null = null, dn: number | null = null, d0: 1 | -1 = 1;
  D.forEach(([, [, h, l, c]], i) => {
    const a = A7[i]; if (a == null) { dirs.push(null); return; }
    const hl2 = (h + l) / 2, bu = hl2 + 3 * a, bl = hl2 - 3 * a, pc = D[i - 1][1][3];
    const fu = up == null || bu < up || pc > up ? bu : up, fl = dn == null || bl > dn || pc < dn ? bl : dn;
    if (up != null && dn != null) { if (d0 === -1 && c > up) d0 = 1; else if (d0 === 1 && c < dn) d0 = -1; } else d0 = c > fl ? 1 : -1;
    up = fu; dn = fl; dirs.push(d0);
  });
  // each day after a closed candle (and the next trading day after the last one, e.g. today or Monday)
  const ema = (d: string): DayState["ema"] => { const t = quiet?.[d]?.t; return t == null ? "" : t === 1 ? "up" : "down"; };
  for (let i = 0; i < D.length; i++) {
    const next = i + 1 < D.length ? D[i + 1][0] : upTo > D[i][0] ? upTo : null; if (!next) continue;
    out.set(next, { trend: dirs[i] == null ? "" : dirs[i] === 1 ? "up" : "down", ema: ema(next), atr: A14[i] });
  }
  return out;
}

// ---- the new exits on the 1-minute prices (one-lot result in pips, before cost; null = not closed yet / no prices) ----
type Px = NonNullable<ReturnType<typeof minutePx>>;
const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").replace(/,/g, "").trim()); return m ? Number(m[0]) : null; };
const barOf = (P: Px, m: number) => { const i = m - P.pb; if (i < 0 || i >= P.c.length) return null; const c = P.c[i]; return Number.isNaN(c) ? undefined : { h: P.h[i], l: P.l[i], c }; };
const t0m = (t: CT) => Math.floor(t.t0 / 60000);
// 16:45 New York of the entry's trading day (the next one when the entry is after it)
const dayEnd = (ms: number) => { let e = tradingDayEnd(tradingDayOf(ms)) - 15 * 60000; if (e <= ms) e = tradingDayEnd(tradingDayOf(ms + 86400000)) - 15 * 60000; return Math.floor(e / 60000); };
function reclaimPips(P: Px, t: CT, kind: "e3" | "e4"): number | null {
  const r = t.r, e = num(r.entry), sp = leadNum(r.stop), dir = t.dir, s0 = t0m(t);
  if (e == null || sp == null) return null;
  const d = Math.abs(e - sp), t1d = Number(r.tf) <= 6 ? 7 : d, tg = e + dir * (kind === "e4" ? 2 * t1d : t1d), s100 = e - dir * Math.max(d, 10), end = dayEnd(t.t0);
  let half = false, banked = 0, lastC = NaN;
  for (let m = s0; m < end; m++) {
    const b = barOf(P, m); if (b === null) return null; if (b === undefined) continue;
    // the entry minute: its close only
    const adv = m === s0 ? b.c : dir === 1 ? b.l : b.h, fav = m === s0 ? b.c : dir === 1 ? b.h : b.l;
    if (!half) { if ((fav - tg) * dir >= 0) { if (kind === "e4") return (tg - e) * dir * 100; half = true; banked = 0.5 * (tg - e) * dir * 100; } }
    else if ((adv - e) * dir <= 0) return banked;
    // the 5-minute candle closing at the end of this minute: the close stop (before the first target)
    if (!half && (m + 1) % 5 === 0 && (b.c - s100) * dir <= 0) return (b.c - e) * dir * 100;
    lastC = b.c;
  }
  if (!Number.isFinite(lastC) || barOf(P, end) === null) return null;   // 16:45 New York not reached in the prices yet
  return half ? banked + 0.5 * (lastC - e) * dir * 100 : (lastC - e) * dir * 100;
}
function reboundPips(P: Px, t: CT): number | null {
  const r = t.r, e = num(r.entry), sp = leadNum(r.stop), dir = t.dir, s0 = t0m(t);
  if (e == null || sp == null) return null;
  const tg = e + dir * 4 * Math.abs(e - sp); let last = NaN;
  for (let m = s0 + 1; m < s0 + 240; m++) {
    const b = barOf(P, m); if (b === null) return null; if (b === undefined) continue;
    if (dir === 1 ? b.l <= sp : b.h >= sp) return (sp - e) * dir * 100;
    if (dir === 1 ? b.h >= tg : b.l <= tg) return (tg - e) * dir * 100;
    last = b.c;
  }
  return Number.isFinite(last) ? (last - e) * dir * 100 : null;
}

// ---- the versions ----
// now: the switch states of today's trading day (also before its first trade)
export type LiveVersionsOut = { days: Record<VersionK, VDay[]>; sw: SwDay[]; now: SwDay | null; open: number; through: string };
type Tr = { t: CT; lot: number; one: number; pLot: number | null; pOne: number | null; ag: boolean; s1g: boolean; see: boolean };
const sideOf = (t: CT) => (t.dir === 1 ? "up" : "down");

// lotT / oneT: Golden Origin's closed trades at the lot used and at 1 lot (every play, side, chart and session, from LIVE_START, by
// entry day). The switches, the weekly cap and the stand-aside read all of them; shown(t) picks the trades the day results count
// (the page's play / chart / side / session filters), so a filter never changes a switch.
export function liveVersions(lotT: CT[], oneT: CT[], data: GoldenData, fileSw: SwDay[], cost: boolean, shown: (t: CT) => boolean = () => true): LiveVersionsOut {
  const P = minutePx(data.four), today = tradingDayOf(Date.now());
  const ST = dayStatesOf(data.d1, data.quiet, today), FS = new Map(fileSw.map((s) => [s.day, s]));
  const one = new Map(oneT.map((t) => [t.r.key, t.v]));
  const c = cost ? COST : 0;
  let open = 0;
  const T: Tr[] = lotT.map((t) => {
    const see = shown(t);
    const s = ST.get(t.day), ag = !!s?.trend && sideOf(t) !== s.trend, s1g = (t.play === 0 || t.play === 3) && Number(t.tf) <= 6 && !!s?.ema && sideOf(t) !== s.ema;
    // Golden Power's one-lot pips: E1 / E2 / E3 / E4, the rest as Golden Origin
    let pips: number | null | undefined;
    if (t.play === 2) pips = P ? reboundPips(P, t) : null;
    else if (t.play === 0 && !ag) pips = t.r.rl?.pl ?? null;
    else if (t.play === 3) pips = P ? reclaimPips(P, t, ag ? "e4" : "e3") : null;
    const o1 = one.get(t.r.key) ?? t.v / (t.lot || 1);
    const pLot = pips === undefined ? t.v : pips == null ? null : (pips - c) * t.lot, pOne = pips === undefined ? o1 : pips == null ? null : (pips - c) * ONE_LOT;
    if (pips === null && see) open++;
    return { t, lot: t.v, one: o1, pLot, pOne, ag, s1g, see };
  });
  const byDay = new Map<string, Tr[]>(); for (const x of T) { const a = byDay.get(x.t.day); if (a) a.push(x); else byDay.set(x.t.day, [x]); }
  const days = [...byDay.keys()].sort();
  // R2 / R3: the group's Golden Origin result (lot used) over the previous N trading days
  const sumOf = (f: (x: Tr) => boolean) => days.map((d) => byDay.get(d)!.reduce((a, x) => a + (f(x) ? x.lot : 0), 0));
  const agS = sumOf((x) => x.ag), s1S = sumOf((x) => x.s1g);
  const win = (a: number[], i: number, n: number) => a.slice(Math.max(0, i - n), i).reduce((s, v) => s + v, 0);
  const tsC = new Map<string, boolean>(), s1C = new Map<string, boolean>();
  days.forEach((d, i) => {
    const f = d <= FILE_STATES_END ? FS.get(d) : undefined;
    tsC.set(d, f ? f.ts : win(agS, i, 20) < 0); s1C.set(d, f ? f.s1 : win(s1S, i, 5) < 0);
  });
  const swOf = (d: string, ts: boolean, s1: boolean): SwDay => { const s = ST.get(d); return { day: d, trend: s?.trend ?? "", flip: false, ts, s1, fed: FED.has(d), atr: s?.atr ?? null, cap: (s?.atr ?? 0) >= CAP_ATR, x7: false }; };
  const sw: SwDay[] = days.map((d) => swOf(d, tsC.get(d)!, s1C.get(d)!));
  const now = days.includes(today) ? sw[sw.length - 1] : days.length && today > days[days.length - 1] ? swOf(today, win(agS, days.length, 20) < 0, win(s1S, days.length, 5) < 0) : null;

  const run = (power: boolean, aside: boolean): VDay[] => {
    const out: VDay[] = [];
    let capWk = "", asideNext = false; const line: number[] = []; let paper = 0, wk = "", wkSum = 0;
    for (const d of days) {
      const w = tradingWeekOf(d); if (w !== wk) { wk = w; wkSum = 0; }
      const capped = capWk === w, standing = aside && asideNext;
      const v: VDay = { day: d, lot: 0, one: 0, n: 0, won: 0, skipped: 0, skippedV: 0, cap: capped, aside: standing, sk: { fed: 0, s1: 0, ts: 0 }, skv: { fed: 0, s1: 0, ts: 0 }, off: 0, offV: 0 };
      let dayPaper = 0, weekLot = 0;
      for (const x of byDay.get(d)!) {
        const vl = power ? x.pLot : x.lot, vo = power ? x.pOne : x.one;
        if (vl == null || vo == null) continue;   // still running under this version's exit
        // a trade in both groups counts under S1 (as the team's file)
        const why = FED.has(d) ? "fed" : s1C.get(d) && x.s1g ? "s1" : tsC.get(d) && x.ag && (x.t.play === 0 || x.t.play === 3) ? "ts" : null;
        if (why) { if (x.see) { v.sk![why]++; v.skv![why] += vl; v.skipped++; v.skippedV += vl; } continue; }
        dayPaper += vo; weekLot += vl;
        if (!x.see) continue;
        if (capped || standing) { v.off!++; v.offV! += vl; continue; }
        v.lot += vl; v.one += vo; v.n++; if (vl > 0) v.won++;
      }
      out.push(v);
      // at the day's close: the weekly cap (R5) and the stand-aside flag for the next day (R7)
      if (!capped && !standing) wkSum += weekLot;
      if (!capped && wkSum <= WEEK_CAP && (ST.get(d)?.atr ?? 0) >= CAP_ATR) capWk = w;
      paper += dayPaper; line.push(paper);
      asideNext = line.length >= ASIDE_N && paper < line.slice(-ASIDE_N).reduce((a, b) => a + b, 0) / ASIDE_N;
    }
    return out;
  };
  const origin: VDay[] = days.map((d) => { const v: VDay = { day: d, lot: 0, one: 0, n: 0, won: 0, skipped: 0, skippedV: 0, cap: false, aside: false };
    for (const x of byDay.get(d)!) if (x.see) { v.lot += x.lot; v.one += x.one; v.n++; if (x.lot > 0) v.won++; } return v; });
  return { days: { origin, shield: run(false, true), power: run(true, false), balance: run(true, true) }, sw, now, open, through: days[days.length - 1] ?? "" };
}
