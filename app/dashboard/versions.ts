// Golden Dashboard, Golden Grid versions (20 Dec pack, spec sections A and C): Golden Origin (the page as it runs today),
// Golden Shield, Golden Power and Golden Balance. Step 1: the version row, the Back-test view from the team's files and the
// "Versions side by side" card. Golden Origin's live figures are the page's own; the other three live versions come from the team's
// own calculation of the live days (versions_daily_live.csv) until the page computes their rules itself (step 3).
import { tradingDayOf, tradingWeekOf } from "../trading-day";
import type { CT } from "./model";

export type VersionK = "origin" | "shield" | "power" | "balance";
export const VERSIONS: { k: VersionK; name: string; sub: string; col: string; dash?: boolean }[] = [
  { k: "origin", name: "Golden Origin", sub: "Today's page", col: "#7a7a7a", dash: true },
  { k: "shield", name: "Golden Shield", sub: "Safe", col: "#2f6fd6" },
  { k: "power", name: "Golden Power", sub: "Max", col: "#e0662a" },
  { k: "balance", name: "Golden Balance", sub: "Worked out only", col: "#b8901c" },
];
export const vName = (k: VersionK) => VERSIONS.find((v) => v.k === k)!.name;
const BY_NAME = new Map(VERSIONS.map((v) => [v.name, v.k]));
export type DataSrc = "live" | "bt";
export const BT_YEARS = ["2021", "2022", "2023", "2024", "2025", "2026"];

// one trading day of one version (the daily files; a page row becomes one too)
export type VDay = { day: string; lot: number; one: number; n: number; won: number; skipped: number; skippedV: number; cap: boolean; aside: boolean;
  sk?: { fed: number; s1: number; ts: number }; skv?: { fed: number; s1: number; ts: number }; off?: number; offV?: number };
type Csv = { head: string[]; rows: string[][] } | null;
export type VersionsFile = { liveDaily: Csv; liveSummary: Csv; liveSwitches: Csv; btDaily: Csv; btSummary: Csv; btSwitches: Csv; account: Csv };

const col = (c: Csv, name: string) => (c ? c.head.indexOf(name) : -1);
const nm = (s: string | undefined) => { const v = Number(s); return Number.isFinite(v) ? v : 0; };
const yes = (s: string | undefined) => s === "True" || s === "true" || s === "1";
// the daily file of one kind -> per version, oldest day first
export function dailyOf(c: Csv): Record<VersionK, VDay[]> {
  const out: Record<VersionK, VDay[]> = { origin: [], shield: [], power: [], balance: [] };
  if (!c) return out;
  const i = (n: string) => col(c, n);
  const [iD, iV, iL, i1, iN, iW, iC, iA] = [i("trading_day"), i("version"), i("result_lot_used"), i("result_1_lot"), i("trades_taken"), i("trades_won"), i("weekly_cap_stopped"), i("stand_aside")];
  const sk = ["skipped_fed", "skipped_s1", "skipped_trend_switch"].map(i), skv = ["skipped_value_fed", "skipped_value_s1", "skipped_value_trend_switch"].map(i);
  const [iO, iOV] = [i("off_day_trades"), i("off_day_value")], g = (r: string[], j: number) => (j >= 0 ? nm(r[j]) : 0);
  for (const r of c.rows) {
    const k = BY_NAME.get(r[iV]); if (!k) continue;
    out[k].push({ day: r[iD], lot: nm(r[iL]), one: nm(r[i1]), n: nm(r[iN]), won: nm(r[iW]), skipped: sk.reduce((a, j) => a + g(r, j), 0),
      skippedV: skv.reduce((a, j) => a + g(r, j), 0), cap: yes(r[iC]), aside: yes(r[iA]),
      sk: { fed: g(r, sk[0]), s1: g(r, sk[1]), ts: g(r, sk[2]) }, skv: { fed: g(r, skv[0]), s1: g(r, skv[1]), ts: g(r, skv[2]) }, off: g(r, iO), offV: g(r, iOV) });
  }
  for (const k of Object.keys(out) as VersionK[]) out[k].sort((a, b) => a.day.localeCompare(b.day));
  return out;
}
// the page's own closed trades (by the trading day of the entry, as the Results section) -> days
export function daysOfTrades(lotUsed: CT[], oneLot: CT[]): VDay[] {
  const m = new Map<string, VDay>();
  const get = (d: string) => { let x = m.get(d); if (!x) { x = { day: d, lot: 0, one: 0, n: 0, won: 0, skipped: 0, skippedV: 0, cap: false, aside: false }; m.set(d, x); } return x; };
  for (const t of lotUsed) { const x = get(t.day); x.lot += t.v; x.n++; if (t.won) x.won++; }
  for (const t of oneLot) get(t.day).one += t.v;
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}

// the figures of a run of days (spec A: trades, won, lost, win rate, losing days, worst day, weakest week, fall · day closes)
export type VStat = { total: number; n: number; won: number; lost: number; winRate: number; days: number; losingDays: number; worstDay: { day: string; usd: number } | null;
  weakestWeek: { wk: string; usd: number } | null; fall: number; weeks: Map<string, number>; years: Map<string, number>; run: { day: string; cum: number }[]; first: string; last: string };
export function vStat(ds: VDay[], oneLot: boolean): VStat {
  const v = (d: VDay) => (oneLot ? d.one : d.lot);
  const weeks = new Map<string, number>(), years = new Map<string, number>(), run: VStat["run"] = [];
  let total = 0, n = 0, won = 0, losing = 0, worst: VStat["worstDay"] = null, peak = 0, fall = 0;
  for (const d of ds) {
    const x = v(d);
    total += x; n += d.n; won += d.won;
    if (x < 0) losing++;
    if (!worst || x < worst.usd) worst = { day: d.day, usd: x };
    const w = tradingWeekOf(d.day); weeks.set(w, (weeks.get(w) ?? 0) + x);
    const y = d.day.slice(0, 4); years.set(y, (years.get(y) ?? 0) + x);
    run.push({ day: d.day, cum: total });
    if (total > peak) peak = total; if (total - peak < fall) fall = total - peak;
  }
  // the weakest week of the full weeks (the week still running is left out)
  const nowWk = tradingWeekOf(tradingDayOf(Date.now()));
  let weak: VStat["weakestWeek"] = null;
  for (const [wk, usd] of weeks) if (wk !== nowWk && (!weak || usd < weak.usd)) weak = { wk, usd };
  return { total, n, won, lost: n - won, winRate: n ? won / n : 0, days: ds.length, losingDays: losing, worstDay: worst, weakestWeek: weak, fall, weeks, years, run,
    first: ds[0]?.day ?? "", last: ds[ds.length - 1]?.day ?? "" };
}

// the summary file of the back-test: per version and period label
export type VSum = { period: string; days: number; lot: number; one: number; trades: number; winRate: number; losingDays: number; losingWeeks: number; weeks: number;
  losingMonths: number; months: number; worstDay: number; worstWeek: number; fall: number; fall1: number };
export function summaryOf(c: Csv): Record<VersionK, VSum[]> {
  const out: Record<VersionK, VSum[]> = { origin: [], shield: [], power: [], balance: [] };
  if (!c) return out;
  const g = (r: string[], n: string) => nm(r[col(c, n)]);
  for (const r of c.rows) {
    const k = BY_NAME.get(r[col(c, "version")]); if (!k) continue;
    out[k].push({ period: r[col(c, "period")], days: g(r, "days"), lot: g(r, "result_lot_used"), one: g(r, "result_1_lot"), trades: g(r, "trades"), winRate: g(r, "win_rate_pct"),
      losingDays: g(r, "losing_days"), losingWeeks: g(r, "losing_weeks"), weeks: g(r, "weeks"), losingMonths: g(r, "losing_months"), months: g(r, "months"),
      worstDay: g(r, "worst_day"), worstWeek: g(r, "worst_week"), fall: g(r, "deepest_drop_lot_used"), fall1: g(r, "deepest_drop_1_lot") });
  }
  return out;
}
// the $100,000 account card
export type VAcct = { start: string; end: number; lowest: number; fallPct: number; worstDayPct: number; worstWeekPct: number; losingWeeks: number };
export function accountOf(c: Csv): Record<VersionK, VAcct[]> {
  const out: Record<VersionK, VAcct[]> = { origin: [], shield: [], power: [], balance: [] };
  if (!c) return out;
  const g = (r: string[], n: string) => nm(r[col(c, n)]);
  for (const r of c.rows) {
    const k = BY_NAME.get(r[col(c, "version")]); if (!k) continue;
    out[k].push({ start: r[col(c, "start")], end: g(r, "end"), lowest: g(r, "lowest"), fallPct: g(r, "deepest_drop_pct"), worstDayPct: g(r, "worst_day_pct"), worstWeekPct: g(r, "worst_week_pct"), losingWeeks: g(r, "losing_weeks") });
  }
  for (const k of Object.keys(out) as VersionK[]) out[k].sort((a, b) => b.start.localeCompare(a.start));
  return out;
}

// the switch states of each trading day (spec B: trend side R1, trend switch R2, S1 R3, Fed day R4, ATR 14 and the weekly cap R5, X7 asleep)
export type SwDay = { day: string; trend: "up" | "down" | ""; flip: boolean; ts: boolean; s1: boolean; fed: boolean; atr: number | null; cap: boolean; x7: boolean };
export function switchesOf(c: Csv): SwDay[] {
  if (!c) return [];
  const i = (n: string) => col(c, n);
  const [iD, iT, iF, iTs, iS1, iFed, iAtr, iCap, iX7] = [i("trading_day"), i("trend_side"), i("turn_flip"), i("trend_switch_closed"), i("s1_closed"), i("fed_day"), i("atr14_prev_close"), i("weekly_cap_active"), i("x7_transition_day_sleeping")];
  return c.rows.map((r) => ({ day: r[iD], trend: (r[iT] === "up" || r[iT] === "down" ? r[iT] : "") as SwDay["trend"], flip: yes(r[iF]), ts: yes(r[iTs]), s1: yes(r[iS1]), fed: yes(r[iFed]),
    atr: iAtr >= 0 && r[iAtr] !== "" ? nm(r[iAtr]) : null, cap: yes(r[iCap]), x7: yes(r[iX7]) })).sort((a, b) => a.day.localeCompare(b.day));
}
