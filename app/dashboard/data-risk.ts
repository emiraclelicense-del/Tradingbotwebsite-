// Golden Dashboard, section J "Risk" (18 Dec design): the risk tiles (deepest fall with open trades, below the best closed
// balance, closed drawdown, worst day, most lots open at once, open risk now at the stops, losing days and weeks); the live demo
// account against the script (the gap split into slippage, missed trades, lot); the change-watch flags (among them "daily trend
// turned": EMA 20 / EMA 50 of the daily closes); data health; the drawdowns and the time to the next high; the longest losing runs;
// the 10 worst days and weeks with what lost. The same code for the page and the connector ("risk").
import { tradingDayOf, tradingWeekOf } from "../trading-day";
import { DEFAULT_FILTERS, SHORT, closedOf, statOf, type CT, type Filters, type Prod, type Product } from "./model";
import { resultsData } from "./data";
import { hmP, sg0, tfName } from "./ui-text";
import type { GoldenData } from "../golden-demos/engine";

type D1 = Record<string, number[]>;
const sumV = (ts: CT[]) => ts.reduce((a, t) => a + t.v, 0);

// what lost on one day / week: the play, chart, dot and hour (PKT) with the biggest loss
export type Cause = { k: string; usd: number } | null;
function worstOf(ts: CT[], key: (t: CT) => string): Cause {
  const m = new Map<string, number>(); for (const t of ts) { const k = key(t); m.set(k, (m.get(k) ?? 0) + t.v); }
  let w: Cause = null; for (const [k, usd] of m) if (k && usd < 0 && (!w || usd < w.usd)) w = { k, usd }; return w;
}
const causes = (ts: CT[]) => ({ play: worstOf(ts, (t) => SHORT[t.play]), chart: worstOf(ts, (t) => tfName(t.tf)), dot: worstOf(ts, (t) => t.r.h1s?.dot || ""), hour: worstOf(ts, (t) => `${hmP(t.t0).slice(0, 2)}:00`) });
export type Causes = ReturnType<typeof causes>;
export const causeText = (c: Causes) => [c.play, c.chart, c.dot, c.hour].filter(Boolean).map((x) => `${x!.k} ${sg0(x!.usd)}`).join(" · ");

// the daily trend watch: EMA 20 and EMA 50 of the daily closes (each seeded with the first close), the distance every day, and
// "turned" on the day EMA 20 crosses EMA 50
export type TrendDay = { d: string; close: number; e20: number; e50: number; gap: number; up: boolean; turned: boolean; warm: boolean };
export function trendWatch(d1: D1 | undefined): TrendDay[] {
  const ks = Object.keys(d1 ?? {}).sort(), out: TrendDay[] = [];
  let e20 = NaN, e50 = NaN;
  ks.forEach((d, i) => { const c = d1![d][3]; if (!(c > 0)) return;
    e20 = Number.isNaN(e20) ? c : e20 + (2 / 21) * (c - e20); e50 = Number.isNaN(e50) ? c : e50 + (2 / 51) * (c - e50);
    const up = e20 > e50, prev = out[out.length - 1];
    out.push({ d, close: c, e20, e50, gap: e20 - e50, up, turned: !!prev && prev.up !== up, warm: i >= 50 }); });
  return out;
}

// the drawdowns of the closed balance (in the order the trades closed): from a high to the next high, the depth and how long it took
export type Episode = { from: number; low: number; lowT: number; to: number | null; n: number };
function episodesOf(ts: CT[]): Episode[] {
  const out: Episode[] = []; let cum = 0, pk = 0, pkT = 0, cur: Episode | null = null;
  for (const t of [...ts].sort((a, b) => a.x - b.x)) {
    cum += t.v;
    if (cum >= pk) { if (cur) { cur.to = t.x; out.push(cur); cur = null; } pk = cum; pkT = t.x; continue; }
    if (!cur) cur = { from: pkT || t.t0, low: 0, lowT: t.x, to: null, n: 0 };
    cur.n++; if (cum - pk < cur.low) { cur.low = cum - pk; cur.lowT = t.x; }
  }
  if (cur) out.push(cur);
  return out;
}

// the longest losing run in trades (in the order they closed) and in trading days
function runsOf(ts: CT[], byDay: Map<string, number>) {
  let best = { n: 0, usd: 0, from: 0, to: 0 }, n = 0, usd = 0, from = 0;
  for (const t of [...ts].sort((a, b) => a.x - b.x)) {
    if (t.v < 0) { if (!n) { from = t.x; usd = 0; } n++; usd += t.v; if (n > best.n || (n === best.n && usd < best.usd)) best = { n, usd, from, to: t.x }; } else n = 0;
  }
  let bd = { n: 0, usd: 0, from: "", to: "" }, dn = 0, du = 0, df = "";
  for (const [d, v] of [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (v < 0) { if (!dn) { df = d; du = 0; } dn++; du += v; if (dn > bd.n || (dn === bd.n && du < bd.usd)) bd = { n: dn, usd: du, from: df, to: d }; } else dn = 0;
  }
  return { trades: best, days: bd };
}

// the change log of the frozen Golden rows (tv_trade_changes, item 3): what a Pine resend would have changed in a row older than
// the last 3 trading days (the row kept its values); null = the table is not there yet
export type RowChange = { at: string; key: string; col: string; old_v: string; new_v: string };
export async function loadRowChanges(db: { from: (t: string) => any }): Promise<{ n: number; last: RowChange[] } | null> {
  const { data, error, count } = await db.from("tv_trade_changes").select("at,key,col,old_v,new_v", { count: "exact" }).order("at", { ascending: false }).limit(50);
  return error ? null : { n: count ?? (data ?? []).length, last: (data ?? []) as RowChange[] };
}

// ---- the section ----
export function riskData(p: Prod, f: Filters, from: number, to: number, data: Pick<GoldenData, "four" | "d1">, now = Date.now()) {
  const R = resultsData(p, f, from, to, data.four), { ts, st, eq } = R;
  const eps = episodesOf(ts), deep = [...eps].sort((a, b) => a.low - b.low).slice(0, 10);
  const runs = runsOf(ts, st.byDay);
  const days = [...st.byDay.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]).slice(0, 10)
    .map(([d, usd]) => { const xs = ts.filter((t) => t.day === d); return { d, usd, n: xs.length, why: causes(xs) }; });
  const weeks = [...st.byWeek.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]).slice(0, 10)
    .map(([w, usd]) => { const xs = ts.filter((t) => tradingWeekOf(t.day) === w); return { w, usd, n: xs.length, losingDays: statOf(xs).losingDays, why: causes(xs) }; });
  const trend = trendWatch(data.d1), last = trend[trend.length - 1] ?? null;
  const lastTurn = [...trend].reverse().find((x) => x.turned) ?? null;   // warm = false: EMA 50 had under 50 daily closes then
  // data health: the newest row received, the taken trades with no exit yet (and those open more than a day), the rows with no result
  const rows = p.rows, newest = rows.reduce((a, r) => Math.max(a, Date.parse(r.t) || 0), 0);
  const open = rows.filter((r) => r.rl?.inR && r.rl.pl == null), stale = open.filter((r) => now - (Date.parse(r.rl!.t0 || r.t) || now) > 86400000);
  // the change-watch flags (leads to look at, not rules)
  const sortedDays = [...st.byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let tailLoss = 0; for (let i = sortedDays.length - 1; i >= 0 && sortedDays[i][1] < 0; i--) tailLoss++;
  const recent = sortedDays.slice(-5).map((x) => x[0]);
  const flags: { t: string; on: boolean; s: string }[] = [
    { t: "Daily trend turned", on: !!lastTurn && lastTurn.warm && trend.indexOf(lastTurn) >= trend.length - 5, s: last ? `EMA 20 ${last.e20.toFixed(2)} ${last.up ? "above" : "below"} EMA 50 ${last.e50.toFixed(2)} (${last.gap >= 0 ? "+" : ""}${last.gap.toFixed(2)})${lastTurn ? `; last turned ${lastTurn.up ? "up" : "down"} on ${lastTurn.d}${lastTurn.warm ? "" : ` (early: the daily candles start ${trend[0].d}, EMA 50 not warmed up then)`}` : ""}` : "no daily candles" },
    { t: "Losing days in a row", on: tailLoss >= 3, s: tailLoss ? `the last ${tailLoss} trading day${tailLoss > 1 ? "s" : ""} lost` : "the last trading day did not lose" },
    // 22 Dec evening, item 8: also a new low below the best closed balance (the "Below best balance" tile) in the last 5 days
    (() => { const tdOf = (iso: string) => tradingDayOf(Date.parse(iso)), inLast = (iso: string) => recent.length > 0 && tdOf(iso) >= recent[0];
      const fall = !!eq && eq.peak.usd < 0 && inLast(eq.peak.t), below = !!eq && eq.below.usd < 0 && inLast(eq.below.t);
      return { t: "A new deepest fall", on: fall || below, s: eq ? [eq.peak.usd < 0 ? `the deepest fall ${sg0(eq.peak.usd)} was on ${tdOf(eq.peak.t)}` : "no fall", eq.below.usd < 0 ? `the lowest below the best balance ${sg0(eq.below.usd)} was on ${tdOf(eq.below.t)} ${eq.below.t.slice(11, 16)} UTC` : "never below the best balance"].join("; ") : "Golden Map exit only" }; })(),
    { t: "A worst day in the last 5 days", on: !!days[0] && recent.includes(days[0].d), s: days[0] ? `the worst day ${sg0(days[0].usd)} was ${days[0].d}` : "no losing day" },
    { t: "Trades with no exit for a day", on: stale.length > 0, s: `${stale.length} taken trade${stale.length === 1 ? "" : "s"} open more than 24 hours` },
  ];
  return { R, ts, st, eq, eps, deep, runs, days, weeks, trend, last, lastTurn, flags, health: { newest, open: open.length, stale: stale.length, rows: rows.length } };
}
export type RiskData = ReturnType<typeof riskData>;
