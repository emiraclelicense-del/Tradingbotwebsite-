// 24 Dec (account option note): three lines on each account card - Fixed, Ladder and Weekly - for Golden Grid, Golden Harvest
// and Golden Signals. plan = the trade's lot in the product's plan (Golden Grid: its lot at base lot 0.1; Golden Harvest: the
// Harvest plan; Golden Signals: a quarter of the page lots); x = the account's factor on it (Golden Harvest 1.25, else 1):
//   Fixed  = the account's lots, plan x x.
//   Ladder = plan x the day's step; at each trading-day start step = closed balance / (1.2 x the start balance), rounded
//            down to 0.25, at least 0.75, at most 2.0.
//   Weekly = at each trading-week start (Sunday 17:00 New York) Fixed x closed balance / start balance, at most 2 x plan.
// Then the 3% cap where the account has it (3% of the balance used for the lots at the stop distance of the trade), rounded
// down to 0.01, at least 0.01. Account stop on equity (worst price inside the minute): the higher of the floor and pct under the
// highest closed balance; 24 Dec (compounding option): once it is reached the line places no more trades in the period (the
// trades entered from that minute on are "Account stop").
// 24 Dec (new Harvest lot plan, item 6): the limit of every account card - the money at the stops of one side at most 7% of the
// closed balance at the start of the trading day. Before each new trade: lot x (|entry - stop| x 100 + $17) summed over the same
// side's open trades not yet at their first target, plus the new trade; the stop is the one of the Open now card's Risk at stops;
// trades of the same minute are checked in order. A trade over the limit is not placed; a trade with no stop is never placed.
import { qMoney, splitQ } from "./quarter";
import { COST, type GoldenData, type LotPlan, type Row } from "./engine";
import { lotDown, minutePx, type FourData } from "./four";
import { keepRun, kpMoney, openTo } from "./one-more-day";
import { GOLD_CLOSED } from "./quarter-switch";
import { heldLots, LOT_KEYS, lotSaid, type LotCards, type LotKey } from "./lot-cards";
import { equityOf, ptOf, type PTrade, type STrade } from "./planner";
import { RoomBook, roomLot, ROOM_GRID, roomSet, roomWord, type RoomSaid } from "./room";
import { seenMs } from "./seen";
import { addDay, tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";

export type AcctMode = "fixed" | "ladder" | "weekly";
export const ACCT_MODES: [AcctMode, string][] = [["fixed", "Fixed"], ["ladder", "Ladder"], ["weekly", "Weekly"]];
export type AcctSpec = { name: string; acct: number; x: number; floor: number; stopPct: number; cap3: boolean; start?: { b: number; h: number } };   // start (30 Dec): the Ladder line begins with this balance (b; h = the best before it), not with acct
export const LADDER = { div: 1.2, step: 0.25, min: 0.75, max: 2 }, WEEKLY_MAX = 2, SIDE_LIMIT = 0.07;

export type AcctWeek = { week: string; start: number; f: number; fLo: number; fHi: number; n: number; lots: number; usd: number; worst: number; worstDay: string };
export type AcctOut = ReturnType<typeof acctLine>;

const minOf = (day: string) => Math.floor(tradingDayStart(day) / 60000);
const ladderStep = (bal: number, acct: number) => Math.min(LADDER.max, Math.max(LADDER.min, Math.floor((bal / (LADDER.div * acct)) / LADDER.step + 1e-9) * LADDER.step));

// limit: the side limit in parts of the balance (0.07; null = no limit)
export function acctLine(P0: PTrade[], spec: AcctSpec, mode: AcctMode, four: FourData | null | undefined, limit: number | null = SIDE_LIMIT) {
  // 2 Jan 2027 (file 3): on Golden Grid the lot cards, One more day and the Room rule belong to the Ladder line only
  const P = mode === "ladder" || !P0.some((t) => t.lad) ? P0 : P0.map((t): PTrade => (t.lad ? { ...t, lk: undefined, rm: undefined, bc: undefined, kp: undefined, ...(t.qo0 ? { qo: t.qo0, qo0: undefined } : {}) } : t));
  // 28 Dec: in the order the trades arrived (seen.ts; before that date and without an arrival time = the entry minute, as before)
  const ts = P.map((t) => ({ t, k: seenMs(t.key, t.s0) })).sort((a, b) => a.k - b.k).map((x) => x.t), T: STrade[] = [], A = spec.acct, S0 = mode === "ladder" ? spec.start : undefined, B = S0?.b ?? A, eqStop = { floor: spec.floor, pct: spec.stopPct, hi: S0?.h, at: [] as [number, number][] };
  // 2 Jan 2027 (team note): the Room rule, on the Ladder line only, for the trades that carry its mark: it takes the place of the side limit, and
  // the account stop stands 12% under the highest closed balance from the first of them on
  const RB = mode === "ladder" && P.some((t) => t.rm) ? new RoomBook(B, S0?.h, four, splitQ) : null; let pctNow = spec.stopPct;
  const refused: { t: PTrade; lot: number; atStops: number; line: number; why?: string; rm?: RoomSaid }[] = [], noStop: PTrade[] = [];
  const steps = new Map<number, number>();   // factor -> trading days (Ladder) / weeks (Weekly)
  // the closed balance at a minute: the account + the trades placed so far that closed before it
  const balAt = (m: number) => { let b = B; for (const o of T) { const qm = o.qo ? qMoney(o, o.lotS).made : 0; const km = kpMoney(o, o.lotS); if (o.x < m) b += o.v - qm - km; if (o.qo && o.qo.m < m) b += qm; if (km && o.kp!.m < m) b += km; } return b; };
  let curDay = "", dayBal = B, curKey = "", keyBal = B, f = 1, capped = 0, cut = 0, open: STrade[] = [], held: STrade[] = []; const guard = ts.some((t) => t.lk);
  for (const t of ts) {
    if (t.day !== curDay) { curDay = t.day; dayBal = balAt(minOf(t.day)); }
    const key = mode === "weekly" ? tradingWeekOf(t.day) : t.day;
    if (key !== curKey) {
      curKey = key;
      keyBal = mode === "weekly" ? balAt(minOf(key)) : dayBal;
      f = mode === "ladder" ? ladderStep(keyBal, A) : mode === "weekly" ? Math.max(0, keyBal / A) : 1;
      if (mode !== "fixed") steps.set(Math.round(f * 1e4) / 1e4, (steps.get(Math.round(f * 1e4) / 1e4) ?? 0) + 1);
    }
    // 2 Jan 2027: the lot cards of Golden Harvest with their guard: the balance of the Ladder step and the lots open on that side now
    const at = Math.floor(seenMs(t.key, t.s0) / 60000); if (guard) held = held.filter((o) => openTo(o) > at);
    const RM = RB ? t.rm : undefined; if (RB) { const p = RM ? roomSet(RM).pct : spec.stopPct; if (p !== pctNow) { pctNow = p; eqStop.at.push([at, p]); } }
    const fd = t.fd ?? 1, ls = t.lk ? lotSaid(t.lk, t.dir, dayBal, heldLots(held, t.dir, at)) : undefined, lf = ls?.all ?? 1, pl0 = mode === "ladder" && t.bc != null ? Math.min(t.lot, t.bc) : t.lot, plan = pl0 * lf * fd, pC = ls ? (t.lc ?? t.lot) : t.lc ?? null, planC = pC == null ? null : pC * fd; let l = mode === "ladder" ? plan * f : plan * spec.x * f, cp = false, ct = false;
    if (mode === "weekly" && l > WEEKLY_MAX * plan) { l = WEEKLY_MAX * plan; cp = true; }
    if (spec.cap3 && t.stopD != null && t.stopD > 0) { const mx = 0.03 * (mode === "fixed" ? A : keyBal) / (t.stopD * 100); if (l > mx) { l = mx; ct = true; } }
    if (RB && RM) {
      // every factor, the Ladder step and the size once, the room factor; rounded down once; the 3% limit; then the limit on all open trades
      if (t.rs == null) { noStop.push(t); continue; }
      RB.to(at - 1); const S = roomSet(RM), R = RB.read(at - 1, S), idle = S.idle && T.length ? idleDays(T[T.length - 1].day, t.day) : 0, raw = plan * f * RM.sz, mx = spec.cap3 && t.stopD != null && t.stopD > 0 ? 0.03 * keyBal / (t.stopD * 100) : Infinity, { lot, cut: c3, idle: one } = roomLot(raw, mx, t.play, R, S, idle), was = Math.max(0.01, lotDown(Math.min(raw, mx)));
      const open$ = RB.atStops(at - 1), own = (lot ?? 0) * (t.rs * 100 + COST), limit$ = Math.max(0, ((R.room - S.keep) / 100) * R.hi), rmS: RoomSaid = { ...R, ...(one ? { idle: true } : {}), was, lot: lot ?? 0, open: open$, own, limit: limit$, raw, cap: mx };
      const why = lot == null ? "Room: lot under 0.01" as const : open$ + own > limit$ + 1e-9 ? "Room: limit" as const : null;
      if (why) { refused.push({ t, lot: lot ?? 0, atStops: open$ + own, line: limit$, why, rm: { ...rmS, why } }); continue; }
      if (c3) cut++;
      const st: STrade = { ...t, lotS: lot!, v: t.v1 * lot! + qMoney(t, lot!).add + kpMoney(t, lot!), capped: false, cut: c3, rmS, ...(ls ? { ls } : {}), ...(fd !== 1 ? { fdWas: Math.max(0.01, lotDown(Math.min((raw / fd) * R.f, mx))) } : {}) };
      T.push(st); RB.add(st); if (st.x > st.s0) { open.push(st); if (guard) held.push(st); } continue;
    }
    l = Math.max(0.01, lotDown(l));
    // 28 Dec setup: the side limit reads the lot without the Afternoon lots (lc), at the same step. 2 Jan 2027: also without the four lot cards
    // (they change only the lot: no trade is left out or added because of them)
    let lC = l;
    const lotAt = (q: number) => { let c = mode === "ladder" ? q * f : q * spec.x * f; if (mode === "weekly" && c > WEEKLY_MAX * q) c = WEEKLY_MAX * q;
      if (spec.cap3 && t.stopD != null && t.stopD > 0) c = Math.min(c, 0.03 * (mode === "fixed" ? A : keyBal) / (t.stopD * 100)); return Math.max(0.01, lotDown(c)); };
    if (planC != null && planC !== plan) lC = lotAt(planC);
    if (limit != null) {
      if (t.rs == null) { noStop.push(t); continue; }
      const m = Math.floor(seenMs(t.key, t.s0) / 60000), line = limit * dayBal;
      let sum = lC * (t.rs * 100 + COST);
      // (a trade still open now counts too when t was entered in the minute now: its x is that minute)
      open = open.filter((o) => o.run || o.x > m);
      for (const o of open) if (o.dir === t.dir && o.s0 <= m && !(o.t1m != null && o.t1m <= m) && o.rs != null) sum += (o.lotC ?? o.lotS) * (o.rs * 100 + COST);
      if (sum > line + 1e-9) { refused.push({ t, lot: l, atStops: sum, line }); continue; }
    }
    if (cp) capped++; if (ct) cut++;
    const st: STrade = { ...t, lotS: l, v: t.v1 * l + qMoney(t, l).add + kpMoney(t, l), capped: cp, cut: ct, ...(lC !== l ? { lotC: lC } : {}), ...(ls ? { ls } : {}), ...(fd !== 1 ? { fdWas: lotAt(plan / fd) } : {}) };
    T.push(st); RB?.add(st); if (st.x > st.s0) { open.push(st); if (guard) held.push(st); }
  }
  // the room now: for a trade entered in the minute after the newest candle
  const room = (() => { const S = RB ? roomSet(P.find((t) => t.rm)!.rm!) : null; if (!RB || !S || pctNow !== S.pct) return null; const X = minutePx(four), m = X ? X.pb + X.c.length - 1 : Math.floor(Date.now() / 60000); RB.to(m); const R = RB.read(m, S); return { ...R, open: RB.atStops(m), S, word: roomWord(R.f, S, R.room, 0.1 * f) }; })();
  // 24 Dec (compounding option): the account stop - no trade entered from the minute it is reached
  const stopped: STrade[] = [];
  { const e0 = equityOf(splitQ(T), four, B, eqStop);
    if (e0.stopHit) { const sm = Math.floor(Date.parse(e0.stopHit) / 60000); for (let i = T.length - 1; i >= 0; i--) if (T[i].s0 >= sm) stopped.unshift(...T.splice(i, 1)); } }
  const eq = equityOf(splitQ(T), four, B, eqStop);
  // the weeks: balance at the start, the factor(s) used, trades, lots, profit (and in % of the start balance), worst day
  const wk = new Map<string, AcctWeek & { dm: Map<string, number> }>();
  for (const t of T) {
    const k = tradingWeekOf(t.day); let w = wk.get(k);
    if (!w) { w = { week: k, start: 0, f: 0, fLo: Infinity, fHi: -Infinity, n: 0, lots: 0, usd: 0, worst: 0, worstDay: "", dm: new Map() }; wk.set(k, w); }
    w.n++; w.lots += t.lotS; w.usd += t.v; w.dm.set(t.day, (w.dm.get(t.day) ?? 0) + t.v);
  }
  const weeks: AcctWeek[] = [...wk.values()].sort((a, b) => a.week.localeCompare(b.week)).map((w) => {
    const start = balAt(minOf(w.week)), wd = [...w.dm].sort((a, b) => a[1] - b[1])[0];
    const fl = mode === "ladder" ? [...new Set([...w.dm.keys()].map((d) => ladderStep(balAt(minOf(d)), A)))] : [mode === "weekly" ? start / A : 1];
    return { week: w.week, start, f: fl[fl.length - 1], fLo: Math.min(...fl), fHi: Math.max(...fl), n: w.n, lots: w.lots, usd: w.usd, worst: wd ? Math.min(0, wd[1]) : 0, worstDay: wd && wd[1] < 0 ? wd[0] : "" };
  });
  const day = new Map<string, number>(); for (const t of T) { const qm = t.qo ? qMoney(t, t.lotS).made : 0, km = kpMoney(t, t.lotS); day.set(t.day, (day.get(t.day) ?? 0) + t.v - qm - km); if (t.qo) { const d = tradingDayOf(t.qo.m * 60000); day.set(d, (day.get(d) ?? 0) + qm); } if (km) { const d = tradingDayOf(t.kp!.m * 60000); day.set(d, (day.get(d) ?? 0) + km); } }
  const wd = [...day].sort((a, b) => a[1] - b[1])[0];
  const profit = T.reduce((a, t) => a + t.v, 0), lots = T.reduce((a, t) => a + t.lotS, 0);
  // the factor for a trade now (the next day / week, from the closed balance at the end)
  const end = B + profit, fNow = mode === "ladder" ? ladderStep(end, A) : mode === "weekly" ? end / A : 1;
  return { mode, spec, T, stopped, n: T.length, lots, profit, end, fNow, steps: [...steps].sort((a, b) => a[0] - b[0]), weeks, capped, cut, refused, noStop,
    worstDay: wd && wd[1] < 0 ? { day: wd[0], usd: wd[1] } : null, losingDays: [...day.values()].filter((v) => v < 0).length, days: day.size,
    losingWeeks: weeks.filter((w) => w.usd < 0).length, eq, room, stopLine: Math.max(spec.floor, (1 - pctNow) * Math.max(B + eq.cHi, S0?.h ?? 0)) };
}
// 24 Dec (compounding option): the lots of one line for the whole page - the line's lot of every placed trade, and the trades it
// does not place with their reason. P = the page's trades at the plan lot (closed, and the open ones with x = now and no result)
export function lotPlan(P: PTrade[], spec: AcctSpec, mode: AcctMode, four: FourData | null | undefined, id: string, vals = false): LotPlan & { line: AcctOut } {
  const L = acctLine(P, spec, mode, four), lot = new Map<string, number>(), skip = new Map<string, string>();
  for (const t of L.T) lot.set(t.key, t.lotS);
  for (const x of L.refused) skip.set(x.t.key, x.why ?? "7% side limit");
  for (const t of L.noStop) skip.set(t.key, "7% side limit");
  for (const t of L.stopped) skip.set(t.key, "Account stop");
  const V = vals ? L.T.filter((t) => t.kp && !t.kp.open && t.lotS > 0).map((t): [string, number] => [t.key, t.v / t.lotS]) : [];
  return { id, mode, acct: spec.acct, lot, skip, line: L, ...(V.length ? { vals: new Map(V) } : {}) };
}
// an open trade for the plan: its lot and stop now, open until the minute now, no result yet
export function openPT(r: Row, lot: number, nowMin = Math.floor(Date.now() / 60000)): PTrade | null {
  if (!r.rl) return null;
  const t = ptOf({ ...r, rl: { ...r.rl, pl: 0 } } as Row, lot, 0);
  return t ? { ...t, x: Math.max(t.s0 + 1, nowMin), p: undefined, qo: undefined, run: true } : null;
}
// the Golden Grid page's trades for the plan: the closed ones (as the account card) and the open ones
export function gridPlanTrades(rows: Row[], lot: (r: Row) => number, lc?: (r: Row) => number, fd?: (r: Row) => number, mk?: Mark) {
  const T = gridAcctTrades(rows, lot, lc, fd, mk);
  for (const r of rows) if (r.rl?.inR && r.rl.pl == null) { const t = openPT(r, lot(r)); if (t) { if (lc) { const c = lc(r); if (c !== t.lot) t.lc = c; } addFd(t, r, fd); mk?.(t, r); T.push(t); } }
  return T;
}
type Mark = (t: PTrade, r: Row) => void;
/** a run of the Golden Grid as its account card needs it (computeGolden) */
export type GridRun = { shown: Row[]; lotPre: (r: Row) => number; lotLc: (r: Row) => number; fdF: (r: Row) => number; lotRead: (r: Row) => Omit<LotCards, "b2"> | null; boF: (r: Row) => number; acctOn: (k: GridAcctSw, ms: number) => boolean };
export type GridAcctSw = LotKey | "omd" | "room" | "bsz";
// 2 Jan 2027 (team note, files 3 and 5): what the cards of the $100,000 account read for a trade: the four lot cards with their guard, the Room rule, the
// limit for Bounces with its size (the size only while the Room rule is on)
const gridMark = (g: GridRun): Mark => (t, r) => {
  const ms = t.s0 * 60000, K = LOT_KEYS.filter((k) => g.acctOn(k, ms)), b = g.acctOn("bsz", ms);
  if (K.length) { const q = g.lotRead(r); if (q) t.lk = { ...q, b2: g.boF(r), grid: true, ...Object.fromEntries(K.map((k) => [k, true])) }; }
  if (b && t.play === 0) t.bc = ROOM_GRID.cap;
  if (g.acctOn("room", ms)) t.rm = { sz: b ? ROOM_GRID.sizeB : ROOM_GRID.size, a: "grid" };
  t.lad = true;
};
const gridKeep = (T: PTrade[], g: GridRun, data: Pick<GoldenData, "four" | "d1">) => keepRun(T, data.four, data.d1, (ms) => g.acctOn("omd", ms));
/** the trades of the Golden Grid's account card (closed ones), and those of its plan (the open ones too), with what its cards read */
export const gridAcct = (g: GridRun, data: Pick<GoldenData, "four" | "d1">) => gridKeep(gridAcctTrades(g.shown, g.lotPre, g.lotLc, g.fdF, gridMark(g)), g, data);
export const gridPlan = (g: GridRun, data: Pick<GoldenData, "four" | "d1">) => gridKeep(gridPlanTrades(g.shown, g.lotPre, g.lotLc, g.fdF, gridMark(g)), g, data);
// the finished trading days between two trading days (Monday to Friday, without the days gold does not trade)
export function idleDays(last: string, day: string): number { let n = 0; for (let d = addDay(last, 1); d < day && n < 99; d = addDay(d, 1)) { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w >= 1 && w <= 5 && !GOLD_CLOSED.has(d)) n++; } return n; }
// the connector's lots choice (24 Dec): page (null) / fixed / ladder / weekly
export const lotsArg = (v: unknown): AcctMode | null => { const s = String(v ?? "").trim().toLowerCase(); return s === "fixed" || s === "ladder" || s === "weekly" ? s : null; };
export const LOTS_ARG_DESC = "24 Dec compounding option: page (default) = the lots as the page shows them; fixed, ladder or weekly = every figure at that line of the product's account card (Golden Grid $100,000, Golden Harvest and Golden Signals $50,000; the Ladder step, the Weekly factor with its 2 x cap, the rounding, the 7% side limit and the account stop; the account starts at the start of the period; the dashboard's single days from 28 December 2026 on start the Ladder line with the demo account line's balance of that morning). A trade the line does not place is skipped with its reason (7% side limit / Account stop); lots_line gives the line's total in dollars and in % of the account";
// the connector's summary of a plan: the line, its account, the line's total and the trades it did not place
export function lotsJson(lp: (LotPlan & { line: AcctOut }) | null | undefined) {
  if (!lp) return "page";
  const m2 = (v: number) => Math.round(v * 100) / 100, L = lp.line, A = lp.acct, pc = (v: number) => Math.round((v / A) * 10000) / 100;
  const np = (t: PTrade, why: string) => ({ key: t.key, entry_utc: new Date(t.s0 * 60000).toISOString(), side: t.dir === 1 ? "buy" : "sell", reason: why });
  return { line: lp.mode, account: A, trades: L.n, lots: m2(L.lots), total_usd: m2(L.profit), total_pct_of_account: pc(L.profit), end_balance: m2(L.end),
    deepest_fall_with_open_trades: L.eq.peak.usd < 0 ? { usd: m2(L.eq.peak.usd), pct_of_account: pc(L.eq.peak.usd), utc: L.eq.peak.t } : null,
    worst_day: L.worstDay ? { day: L.worstDay.day, usd: m2(L.worstDay.usd), pct_of_account: pc(L.worstDay.usd) } : null, account_stop_reached_utc: L.eq.stopHit || null,
    not_placed: [...L.refused.map((x) => np(x.t, x.why ?? "7% side limit")), ...L.noStop.map((t) => np(t, "7% side limit (no stop)")), ...L.stopped.map((t) => np(t, "Account stop"))],
    note: "every figure of this answer is at the line's lots; dollar figures / account = their part of the account" };
}
// a short id of a plan's inputs (for the engine's cache)
export const planId = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };
export const acctLines = (P: PTrade[], spec: AcctSpec, four: FourData | null | undefined, limit: number | null = SIDE_LIMIT) =>
  ACCT_MODES.map(([m]) => acctLine(P, spec, m, four, limit));

// the three accounts (24 Dec account option note)
export const GRID_SPEC: AcctSpec = { name: "Golden Grid", acct: 100000, x: 1, floor: 85000, stopPct: 0.15, cap3: false };
export const HV_SPEC: AcctSpec = { name: "Golden Harvest", acct: 50000, x: 1.25, floor: 45000, stopPct: 0.1, cap3: true };
export const SG_SPEC: AcctSpec = { name: "Golden Signals", acct: 50000, x: 1, floor: 45000, stopPct: 0.1, cap3: false };
// Golden Signals at a quarter of the page lots (Top 2, Core 1, Wide 0.5; Reclaim M5-M6 at the Core lot, the other tests 0.5)
export const SG_LOTS = { top: 0.5, core: 0.25, wide: 0.12, rm56: 0.25, test: 0.12 };

// Golden Grid: every trade taken with the rules that has a Golden Map result, at its lot (base lot 0.1)
// lc (28 Dec setup): the lot the 7% side limit reads (Golden Grid: without the Afternoon lots)
// fd (2 Jan 2027): the factor of the lot card "Fourth day", multiplied by the line that sizes the trades
const addFd = (t: PTrade, r: Row, fd?: (r: Row) => number) => { const x = fd?.(r) ?? 1; if (x !== 1) t.fd = x; };
export function gridAcctTrades(rows: Row[], lot: (r: Row) => number, lc?: (r: Row) => number, fd?: (r: Row) => number, mk?: Mark) {
  const T: PTrade[] = [];
  for (const r of rows) if (r.rl?.inR && r.rl.pl != null && r.map != null) { const t = ptOf(r, lot(r)); if (t) { if (lc) { const c = lc(r); if (c !== t.lot) t.lc = c; } addFd(t, r, fd); mk?.(t, r); T.push(t); } }
  return T;
}
// Golden Signals: the Wide list (Top / Core / Wide, each signal once at its tier lot) and, with tests, the three test lists
// (Reclaim M5-M6, Reclaim New York, Break M5); a trade once (a test that is also a signal at its test lot)
type Src = { list: (n: "Top" | "Core" | "Wide") => { s: { tier: "Top" | "Core" | "Wide"; mapNet: number | null }; r: Row }[]; tests: { r: Row; v1: number | null; test: string }[] };
// 28 Dec setup (team, point 5, the account only; the page lists and what is sent to the community do not change): Top at 0.66
// when the row's H1 ADX (h1_adx_dot) is 20 or more at the entry, under 20 not taken; Core only when entered 05:00-08:59 PKT, Wide
// only outside it; lots otherwise as before. Paper (point 7): Top 0.5 for every Top signal, and Top 0.5 from ADX 20
export type SgRule = { top: number; adx: number | null; cw: boolean };
export const SG_RULE: SgRule = { top: 0.66, adx: 20, cw: true };
export const SG_PAPER: { k: string; label: string; rule: SgRule }[] = [
  { k: "top05", label: "Top 0.5 for every Top signal", rule: { top: 0.5, adx: null, cw: true } },
  { k: "top05adx", label: "Top 0.5 from H1 ADX 20", rule: { top: 0.5, adx: 20, cw: true } },
  { k: "before", label: "As before 28 Dec (Top 0.5 for every Top signal, Core and Wide at every hour)", rule: { top: 0.5, adx: null, cw: false } }];
const pktHour = (r: Row) => new Date(Date.parse(r.rl?.t0 ?? "") + 5 * 3600000).getUTCHours();
// the account's lot of a signal under a rule, or null when the account does not take it
export function sgLot(tier: "Top" | "Core" | "Wide", r: Row, rule: SgRule = SG_RULE): number | null {
  const early = pktHour(r) >= 5 && pktHour(r) < 9;
  if (tier === "Top") return rule.adx != null && !((r.h1s?.adx ?? -1) >= rule.adx) ? null : rule.top;
  if (rule.cw && (tier === "Core" ? !early : early)) return null;
  return tier === "Core" ? SG_LOTS.core : SG_LOTS.wide;
}
export function signalsAcctTrades(src: Src, withTests: boolean, rule: SgRule = SG_RULE) {
  const m = new Map<string, PTrade>();
  for (const { s, r } of src.list("Wide")) { const l = sgLot(s.tier, r, rule); if (l == null) continue; const t = ptOf(r, l, s.mapNet); if (t) m.set(t.key, t); }
  if (withTests) for (const s of src.tests) { const t = ptOf(s.r, s.test === "Reclaim M5-M6" ? SG_LOTS.rm56 : SG_LOTS.test, s.v1); if (t) m.set(t.key, t); }
  return [...m.values()];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** the room now, for the connector */
export const roomJson = (R: NonNullable<AcctOut["room"]>) => ({ stop_line: r3(R.line), room_pct: r3(R.room), room_usd: r3(R.usd), lot_factor: r3(R.f), state: R.word, closed_balance: r3(R.bal), equity: r3(R.eq), highest_closed_balance: r3(R.hi), at_the_stops_usd: r3(R.open), limit_usd: r3(Math.max(0, ((R.room - R.S.keep) / 100) * R.hi)) });
// the connector's figures of the three lines (the same as the card)
export function acctLinesJson(P: PTrade[], spec: AcctSpec, four: FourData | null | undefined, limit: number | null = SIDE_LIMIT) {
  const m2 = (v: number) => Math.round(v * 100) / 100, pc = (v: number, b: number) => (b > 0 ? Math.round((v / b) * 10000) / 100 : null);
  const fall = (x: { usd: number; t: string; hi: number }, base: number) => (x.usd < 0 ? { usd: m2(x.usd), pct_of_balance_at_high: pc(x.usd, base), utc: x.t } : null);
  return { account: spec.acct, account_factor_on_plan: spec.x, side_limit_pct: limit == null ? null : limit * 100, cap_3pct: spec.cap3,
    basis: `plan = each trade's lot in the product's plan; Fixed = plan x ${spec.x}; Ladder = plan x the day's step (closed balance at the trading-day start / (${LADDER.div} x ${spec.acct}), rounded down to ${LADDER.step}, ${LADDER.min}-${LADDER.max}); Weekly = Fixed x closed balance at the week start (Sunday 17:00 New York) / ${spec.acct}, at most ${WEEKLY_MAX} x plan; lots rounded down to 0.01, at least 0.01${spec.cap3 ? ", 3% of the balance at most at the stop" : ""}; side limit: lot x (|entry - stop| x 100 + 17) of the same side's open trades not yet at their first target plus the new trade at most the limit x the closed balance at the trading-day start, else not placed; no stop = never placed; account stop on equity (worst price inside the minute) at the higher of ${spec.floor} and ${spec.stopPct * 100}% under the highest closed balance (a check, the figures run on); Golden Map exit after the $17 cost a lot`,
    lines: acctLines(P, spec, four, limit).map((a) => ({ line: a.mode, trades: a.n, lots: m2(a.lots), profit_usd: m2(a.profit), profit_pct: pc(a.profit, spec.acct), end_balance: m2(a.end), factor_now: Math.round(a.fNow * 1e4) / 1e4,
      steps: a.mode === "fixed" ? null : a.steps.map(([f, n]) => ({ factor: f, [a.mode === "ladder" ? "days" : "weeks"]: n })),
      closest_to_stop: Number.isFinite(a.eq.stopNear.usd) ? { usd_above: m2(a.eq.stopNear.usd), line: m2(a.eq.stopNear.line), utc: a.eq.stopNear.t } : null, stop_reached_utc: a.eq.stopHit || null, stop_line_now: m2(a.stopLine),
      closed_fall: fall(a.eq.closed, spec.acct + a.eq.closed.hi), equity_under_best_closed_balance_inside_minute: a.eq.priced ? fall(a.eq.belowInPct, a.eq.belowInPct.hi) : null, equity_high_to_low_inside_minute: a.eq.priced ? fall(a.eq.peakIn, spec.acct + a.eq.peakIn.hi) : null,
      worst_day: a.worstDay ? { day: a.worstDay.day, usd: m2(a.worstDay.usd) } : null, losing_days: a.losingDays, trading_days: a.days, losing_weeks: a.losingWeeks,
      not_placed_side_limit: a.refused.map((x) => ({ entry_utc: new Date(x.t.s0 * 60000).toISOString(), side: x.t.dir === 1 ? "buy" : "sell", lot: x.lot, at_stops_usd: m2(x.atStops), limit_usd: m2(x.line), ...(x.why ? { reason: x.why } : {}), would_have_made: m2(x.t.v1 * x.lot) })),
      room_now: a.room ? roomJson(a.room) : undefined,
      not_placed_no_stop: a.noStop.map((t) => ({ entry_utc: new Date(t.s0 * 60000).toISOString(), side: t.dir === 1 ? "buy" : "sell" })), cut_to_3pct: a.cut, held_at_2x_plan: a.capped,
      weeks: a.weeks.map((w) => ({ week_of: w.week, balance_at_start: m2(w.start), factor: w.fLo === w.fHi ? Math.round(w.f * 1e4) / 1e4 : `${w.fLo}-${w.fHi}`, trades: w.n, lots: m2(w.lots), profit_usd: m2(w.usd), profit_pct_of_start: pc(w.usd, w.start), worst_day: w.worstDay ? { day: w.worstDay, usd: m2(w.worst) } : null })) })) };
}
