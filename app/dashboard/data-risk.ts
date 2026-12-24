// Golden Dashboard, section J "Risk" (18 Dec design): the risk tiles (deepest fall with open trades, below the best closed
// balance, closed drawdown, worst day, most lots open at once, open risk now at the stops, losing days and weeks); the live demo
// account against the script (the gap split into slippage, missed trades, lot); the change-watch flags (among them "daily trend
// turned": EMA 20 / EMA 50 of the daily closes); data health; the drawdowns and the time to the next high; the longest losing runs;
// the 10 worst days and weeks with what lost. The same code for the page and the connector ("risk").
import { tradingDayOf, tradingWeekOf } from "../trading-day";
import { ACCOUNTS, PLAY_N, dayOf, parseDemo, tfMin, type DemoTrade, type EntryRow } from "../demo-accounts/demo";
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

// ---- the live demo account against the script ----
// the account of each product: Golden Grid = account 5 (all four plays, base 0.2 x the lot used), Golden Signals = account 6 (Top 0.4,
// Core 0.2, Wide 0.1, a test 0.1), Golden Harvest = account 7 (the product's own lots); a script trade at the account's lot =
// its result a lot x that lot. The gap (demo - script) = slippage and fills (the same trades at the demo's own lots) + lot (the demo's
// lots against the account's lots) - missed (script trades the demo has not) + extra (demo trades the script has not).
// Golden Breakout: no demo account yet (24 Dec)
const ACCT_OF: Partial<Record<Product, number>> = { grid: 5, signals: 6, harvest: 7 };
const SIG_LOT: Record<string, number> = { Top: 0.4, Core: 0.2, Wide: 0.1, Test: 0.1 };
const sKey = (r: CT["r"]) => { const p = (r.tk ?? r.key).split("|"); return p.length >= 4 ? `${r.play}|${p[2]}|${p[3]}` : ""; };
export type GapRow = { k: string; demo: number; script: number; slip: number; lot: number; missed: number; extra: number; dn: number; sn: number; missedN: number; extraN: number };
export function demoGap(product: Product, p: Prod, rows: EntryRow[], from: number, to: number) {
  const acct = ACCOUNTS.find((a) => a.n === ACCT_OF[product]);
  if (!acct) return null;
  const all = rows.map(parseDemo).filter((t): t is DemoTrade => !!t && t.acct === acct.n);
  const script = closedOf(p, { ...DEFAULT_FILTERS, product }, from, to, false);
  const accLot = (t: CT) => (product === "grid" ? 0.2 * t.lot : product === "signals" ? (SIG_LOT[t.tier] ?? 0.1) * (t.r.play === 3 ? t.r.zl?.lot ?? 1 : 1) : t.lot);
  const per = (t: CT) => (t.lot > 0 ? t.v / t.lot : 0);
  const byKey = new Map<string, CT>(); for (const t of script) { const k = sKey(t.r); if (k) byKey.set(k, t); }
  const day = new Map<string, GapRow>(), row = (k: string) => { let r = day.get(k); if (!r) day.set(k, (r = { k, demo: 0, script: 0, slip: 0, lot: 0, missed: 0, extra: 0, dn: 0, sn: 0, missedN: 0, extraN: 0 })); return r; };
  const t0 = from / 1000, t1 = to / 1000, seen = new Set<string>();
  const closed = all.filter((t) => !t.open && t.net != null && t.entry != null && t.entry >= t0 && t.entry < t1);
  for (const t of closed) {
    const s = byKey.get(`${PLAY_N[t.play]}|${tfMin(t.tf)}|${t.zone}`);
    if (!s) { const r = row(dayOf(t.entry!)); r.demo += t.net!; r.dn++; r.extra += t.net!; r.extraN++; continue; }
    seen.add(sKey(s.r));
    const r = row(s.day), atDemo = per(s) * t.lots; r.demo += t.net!; r.dn++; r.slip += t.net! - atDemo; r.lot += atDemo - per(s) * accLot(s);
  }
  for (const s of script) { const r = row(s.day), v = per(s) * accLot(s); r.script += v; r.sn++; if (!seen.has(sKey(s.r))) { r.missed -= v; r.missedN++; } }
  const days = [...day.values()].sort((a, b) => b.k.localeCompare(a.k));
  const wk = new Map<string, GapRow>();
  for (const d of days) { const w = tradingWeekOf(d.k), r = wk.get(w) ?? { k: w, demo: 0, script: 0, slip: 0, lot: 0, missed: 0, extra: 0, dn: 0, sn: 0, missedN: 0, extraN: 0 };
    (Object.keys(d) as (keyof GapRow)[]).forEach((f) => { if (f !== "k") (r[f] as number) += d[f] as number; }); wk.set(w, r); }
  // open risk now at the stops and the distance to the account stop (equity: the highest closed balance - the equity stop)
  let bal = acct.balance, hi = acct.balance;
  for (const t of all.filter((x) => !x.open && x.net != null).sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))) { bal += t.net!; hi = Math.max(hi, bal); }
  const open = all.filter((t) => t.open), risk = open.reduce((a, t) => a + (t.entryPx != null && t.stop != null ? Math.abs(t.entryPx - t.stop) * t.lots * 100 : 0), 0);
  const line = hi - acct.equity;
  return { acct, n: all.length, days, weeks: [...wk.values()].sort((a, b) => b.k.localeCompare(a.k)), open: open.length, risk, bal, line, toStop: bal - risk - line, riskPct: bal > 0 ? risk / bal : 0 };
}
export type DemoGap = ReturnType<typeof demoGap>;
export async function loadDemoRows(db: { from: (t: string) => any }): Promise<EntryRow[] | null> {
  const out: EntryRow[] = [];
  for (let k = 0; k < 20; k++) {
    const { data, error } = await db.from("trade_entries").select("ea_key,side,demo_info").not("demo_info", "is", null).range(k * 1000, k * 1000 + 999);
    if (error) return out.length ? out : null;
    out.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  return out;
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
