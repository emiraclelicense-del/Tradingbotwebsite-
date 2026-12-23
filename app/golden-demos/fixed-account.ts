// 23 Dec (base lot note, item 5): a $100,000 account with fixed lots and no compounding - every Golden Grid trade at its lot
// (base lot 0.1), Golden Map exit, after the $17 cost a lot. For the whole period and for each trading week: profit, the deepest
// closed fall (closed trades in the order they closed), the deepest equity under the best closed balance and the equity from its
// high to its low (open trades at the worst price inside each minute, what an account stop sees), the worst day, the losing days;
// and the losing weeks. Each in dollars and in % of the $100,000. A week is worked out on its own trades (from 0 at its start).
import type { FourData } from "./four";
import type { Row } from "./engine";
import { gridEquity } from "./planner";
import { tradingDayOf, tradingWeekOf } from "../trading-day";

export const FIX_ACCT = 100000;
type DDLike = { n: number; profit: number; dd: { usd: number; peak: string; bottom: string }; worstDay: { day: string; usd: number } | null; losingDays: number; days: number };
export type FixLine = { trades: number; profit: number; closedFall: number; closedFallFrom: string; closedFallTo: string; under: number | null; underT: string; highLow: number | null; highLowFrom: string; highLowT: string;
  worstDay: { day: string; usd: number } | null; losingDays: number; days: number };
export type FixAccount = { acct: number; whole: FixLine & { weeks: number; losingWeeks: number }; weeks: (FixLine & { week: string })[] };

const taken = (r: Row) => !!r.rl?.inR && r.rl.pl != null && r.map != null;

export function fixedAccount(rows: Row[], lot: (r: Row) => number, four: FourData | null | undefined, ddStat: (rows: Row[]) => DDLike, whole?: ReturnType<typeof gridEquity>): FixAccount {
  const line = (rs: Row[], q0?: ReturnType<typeof gridEquity>): FixLine => {
    const d = ddStat(rs), q = q0 ?? gridEquity(rs, lot, four);
    return { trades: d.n, profit: d.profit, closedFall: Math.min(0, d.dd.usd), closedFallFrom: d.dd.peak, closedFallTo: d.dd.bottom,
      under: q.priced ? Math.min(0, q.belowIn.usd) : null, underT: q.priced ? q.belowIn.t : "", highLow: q.priced ? Math.min(0, q.peakIn.usd) : null, highLowFrom: q.priced ? q.peakIn.from : "", highLowT: q.priced ? q.peakIn.t : "",
      worstDay: d.worstDay, losingDays: d.losingDays, days: d.days };
  };
  const by = new Map<string, Row[]>();
  for (const r of rows) { if (!taken(r)) continue; const w = tradingWeekOf(tradingDayOf(Date.parse(r.rl!.t0))); const a = by.get(w); if (a) a.push(r); else by.set(w, [r]); }
  const weeks = [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([week, rs]) => ({ week, ...line(rs) }));
  return { acct: FIX_ACCT, whole: { ...line(rows.filter(taken), whole), weeks: weeks.length, losingWeeks: weeks.filter((w) => w.profit < 0).length }, weeks };
}

// a figure in % of the account
export const pctOf = (v: number | null, acct = FIX_ACCT) => (v == null ? null : (v / acct) * 100);
