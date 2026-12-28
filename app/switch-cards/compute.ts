// 23 Dec note 6 (switch cards): one product worked out with its switches as they are and with one switch the other way,
// kept small, and the five figures of a period from it. Golden Map after the $17 cost, at the lot used:
// - Golden Grid: every trade taken with the rules at the Golden Grid lot; drawdown = with the open trades, minute by minute
//   (24 Dec, team Part 3 C: the deepest equity fall, open trades counted; it was the closed trades in the order they closed)
// - Golden Harvest: the Harvest record at its lot plan (3 % cut); drawdown = with the open trades, minute by minute
// - Golden Signals: the Wide list (Top and Core are inside it) at the tier lot, the M15 filter as on the page; drawdown = closed
//   results in entry order (the figures of the Golden Signals page)
// One run with every day; a period is then a cut of that run (the same as the page's own period, checked 23 Dec).
import { computeGolden, COST, rowMapExitMs, type GoldenData, type GoldenFilters } from "../golden-demos/engine";
import { planStats, ptOf, sizeTrades, type PTrade } from "../golden-demos/planner";
import { acctLine, GRID_SPEC, HV_SPEC, SG_LOTS, SG_SPEC } from "../golden-demos/acct-lines";
import type { LotsMode } from "../golden-demos/lots-bar";
import { HV_ACCT, hvGolden, hvRecord, hvTier, type HvSw } from "../golden-harvest/harvest";
import { goldenRows, planSources } from "../golden-signals/report";
import { buildSignals, figures, listOf, m15Held, M15_DEFAULT } from "../golden-signals/signals";
import { tradingDayOf } from "../trading-day";
import { qzOf } from "../golden-demos/quarter-switch";
import { qAt } from "../golden-demos/quarter";
import type { CardProduct } from "./list";

export type Fig = { total: number; n: number; dd: number; worst: { day: string; usd: number } | null; losing: number; days: number };
export type Did = { skipped: number; taken: number; changed: number };
// grid / signals: [key, period minute (entry), close order minute, value at the lot after cost, trading day]; grid: q = the trade
// for the equity minute by minute (entry, exit, price, lot, the part out at the first target)
// dq = the money of its quarter when that closed on another trading day (28 Dec note, part 2: it counts on that day)
type T = { k: string; m: number; e: number; v: number | null; d: string; q?: PTrade; dq?: [string, number] };
// the account of the Golden Grid equity line (its fall in $ does not depend on it)
const GRID_ACCT = 10000;
export type Run = { p: "grid" | "signals"; t: T[] } | { p: "harvest"; t: PTrade[] };

const DAYS_ALL = { days: "all" as const, dFrom: "", dTo: "" };
// the page filters a product's switches leave out (every chart, session and side; the dashboard's Golden Grid run)
const BASE = { tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false, loading: false };
// the signals' sources (Harvest's signals and tests) do not change with a switch: worked out once per data set
const SRC = new WeakMap<GoldenData, { src: ReturnType<typeof planSources>; tier: Map<string, number> }>();
const srcOf = (data: GoldenData) => { let s = SRC.get(data); if (!s) { const src = planSources(data); s = { src, tier: hvTier(src) }; SRC.set(data, s); } return s; };

export function runOf(p: CardProduct, data: GoldenData, f: Record<string, unknown>): Run {
  if (p === "harvest") {
    const { src } = srcOf(data), sw = f as unknown as HvSw;
    const g = hvGolden(data, sw, "all", "2026-10-26", "", false);
    return { p, t: hvRecord(g, src, sw) };
  }
  if (p === "signals") {
    const rows = goldenRows(data, { ...(f as unknown as GoldenFilters), ...DAYS_ALL });
    const sig = buildSignals(rows.filter((r) => r.play === 0 || r.play === 2)).signals.filter((s) => !(M15_DEFAULT.wide && m15Held(s)));
    // q = the signal at its account-card lot (a quarter of the page lot), for Lots = Fixed / Ladder / Weekly
    const by = new Map(rows.map((r) => [r.tk ?? r.key, r])), TL = { Top: SG_LOTS.top, Core: SG_LOTS.core, Wide: SG_LOTS.wide };
    return { p, t: listOf(sig, "Wide").map((s) => { const r = by.get(s.key), q = r ? ptOf(r, TL[s.tier], s.mapNet) : null;
      return { k: `${s.key}|${s.min}`, m: s.min, e: s.min, v: s.mapTierNet, d: tradingDayOf(s.min * 60000), ...(q ? { q } : {}) }; }) };
  }
  const g = computeGolden(data, { ...BASE, qz: qzOf(data), ...(f as unknown as GoldenFilters), ...DAYS_ALL });
  const t: T[] = [];
  for (const r of g.shown) {
    if (!r.rl?.inR || r.rl.pl == null || r.map == null) continue;
    const m = Math.floor(Date.parse(r.t) / 60000);
    if (!Number.isFinite(m)) continue;
    const lot = g.lotOf(r), q = ptOf(r, lot), d = tradingDayOf(Date.parse(r.rl.t0)), made = r.q && r.q.day !== d ? qAt(r.q, Number(r.entry), r.side.toLowerCase() === "buy" ? 1 : -1, lot).made : null;
    t.push({ k: `${r.tk ?? r.key}|${r.rl.t0}`, m, e: rowMapExitMs(r), v: (r.map - COST) * lot, d, ...(q ? { q } : {}), ...(made != null ? { dq: [r.q!.day, made] as [string, number] } : {}) });
  }
  t.sort((a, b) => a.e - b.e);
  return { p: "grid", t };
}

const ZERO: Fig = { total: 0, n: 0, dd: 0, worst: null, losing: 0, days: 0 };
// the five figures of one period [from, to) (ms); kept per run and period (the board's own run is in every flip's pair, and the
// equity with the open trades takes some time)
const FIG = new WeakMap<Run, Map<string, Fig>>();
// 24 Dec (compounding option): lots = Fixed / Ladder / Weekly - the period's trades on that line of the product's account card
// (its account from the start of the period, the 7% side limit and the account stop; drawdown = equity with the open trades)
const SPEC = { grid: GRID_SPEC, harvest: HV_SPEC, signals: SG_SPEC };
export function figOf(run: Run, data: GoldenData, from: number, to: number, lots: LotsMode = "page"): Fig {
  let m = FIG.get(run); if (!m) { m = new Map(); FIG.set(run, m); }
  const key = `${from}|${to}|${lots}`, hit = m.get(key); if (hit) return hit;
  const f = lots === "page" ? figOfRun(run, data, from, to) : figOfLine(run, data, from, to, lots); m.set(key, f); return f;
}
function figOfLine(run: Run, data: GoldenData, from: number, to: number, lots: Exclude<LotsMode, "page">): Fig {
  const a = from / 60000, b = to / 60000;
  const P = run.p === "harvest" ? run.t.filter((x) => x.s0 >= a && x.s0 < b) : run.t.flatMap((x) => (x.m >= a && x.m < b && x.q ? [x.q] : []));
  if (!P.length) return ZERO;
  const L = acctLine(P, SPEC[run.p], lots, data.four);
  return { total: L.profit, n: L.n, dd: L.eq.peak.usd, worst: L.worstDay, losing: L.losingDays, days: L.days };
}
function figOfRun(run: Run, data: GoldenData, from: number, to: number): Fig {
  const a = from / 60000, b = to / 60000;
  if (run.p === "harvest") {
    const per = run.t.filter((x) => x.s0 >= a && x.s0 < b);
    if (!per.length) return ZERO;
    const st = planStats(sizeTrades(per, 1, HV_ACCT, "none", true), data.four, HV_ACCT);
    return { total: st.profit, n: st.n, dd: st.eq.peak.usd, worst: st.worstDay, losing: st.losingDays, days: st.days };
  }
  const xs = run.t.filter((x) => x.m >= a && x.m < b);
  if (run.p === "signals") {
    const F = figures(xs.map((x) => ({ min: x.m, play: "" })), (i) => xs[i].v, { tradingDays: 0, weeks: 0 });
    return { total: F.total, n: F.n, dd: F.drop.amount, worst: F.days.worst && F.days.worst[1] < 0 ? { day: F.days.worst[0], usd: F.days.worst[1] } : null, losing: F.days.losing, days: F.days.withSignal };
  }
  // Golden Grid: the equity with the open trades, minute by minute (minute closes; the closed trades in the order they closed
  // when no trade has a price)
  let cum = 0, pk = 0, dd = 0, total = 0;
  const day = new Map<string, number>();
  for (const x of xs) { const v = x.v ?? 0; total += v; cum += v; if (cum > pk) pk = cum; if (cum - pk < dd) dd = cum - pk; day.set(x.d, (day.get(x.d) ?? 0) + v - (x.dq?.[1] ?? 0)); if (x.dq) day.set(x.dq[0], (day.get(x.dq[0]) ?? 0) + x.dq[1]); }
  const qs = xs.flatMap((x) => (x.q ? [x.q] : []));
  if (qs.length) dd = planStats(sizeTrades(qs, 1, GRID_ACCT, "none", false), data.four, GRID_ACCT).eq.peak.usd;
  const ds = [...day.entries()].sort((p, q) => p[1] - q[1]);
  return { total, n: xs.length, dd, worst: ds.length && ds[0][1] < 0 ? { day: ds[0][0], usd: ds[0][1] } : null, losing: ds.filter((x) => x[1] < 0).length, days: ds.length };
}

// what the switch did in the period: trades only with it on (taken), only with it off (skipped), in both with another result (changed)
export function didOf(on: Run, off: Run, from: number, to: number): Did {
  const a = from / 60000, b = to / 60000;
  const pick = (r: Run) => { const m = new Map<string, number | null>(); if (r.p === "harvest") { for (const x of r.t) if (x.s0 >= a && x.s0 < b) m.set(x.key, x.v1 * x.lot); } else for (const x of r.t) if (x.m >= a && x.m < b) m.set(x.k, x.v); return m; };
  const A = pick(on), B = pick(off);
  let skipped = 0, taken = 0, changed = 0;
  for (const [k, v] of A) { if (!B.has(k)) taken++; else if (Math.abs((v ?? 0) - (B.get(k) ?? 0)) >= 0.5) changed++; }
  for (const k of B.keys()) if (!A.has(k)) skipped++;
  return { skipped, taken, changed };
}
