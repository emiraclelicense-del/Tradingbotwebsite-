// 23 Dec paper lines T2 / RM / TG (the team's note): worked out and shown every day, no trade changes. The engine marks each
// taken trade (Row.pp) and reads the state of each trading day (PpDay); this file adds up the figures for any set of trades and
// lots (Golden Grid: the lot used; Golden Harvest: its own trades at its lots).
import { tradingDayOf, tradingDayStart } from "../trading-day";
import type { DayState, PpDay } from "./engine";

export const PP_KEYS = ["t2", "rm", "tg", "all"] as const;
export type PpKey = (typeof PP_KEYS)[number];
export const PP_NAME: Record<PpKey, string> = {
  t2: "T2 · Reclaim against the daily trend at tide 2", rm: "RM · Rising market", tg: "TG · Turn guard", all: "All three together (a trade once)",
};
export const PP_WHAT: Record<PpKey, string> = {
  t2: "every taken Reclaim against the daily label at tide 2, buys and sells alike",
  rm: "while the daily label is up, every taken Bounce or Reclaim sell at tide 0, 1 or 2 (nothing while the label is down)",
  tg: "a light for the trading day, read at its start: the label down, the H4 EMA 20 over the H4 EMA 50, and under 60% of the taken trades of the last 3 trading days reached the first target; without = no new trade that day (all plays), open trades not touched",
  all: "a trade marked by any of the three, counted once",
};
export const STATE_WHAT: Record<DayState, string> = { BULL: "label up, H4 EMA 20 over EMA 50", CORRECTION: "label up, H4 under", BEAR: "label down, H4 under", REBOUND: "label down, H4 over" };
export const STATES: DayState[] = ["BULL", "CORRECTION", "BEAR", "REBOUND"];

export type PpTrade = { key: string; t: number; play: number; tf: string; side: string; v: number; pp?: { t2: boolean; rm: boolean; tg: boolean } };
export type PpAgg = { n: number; won: number; lost: number; usd: number };
export type PpLine = { total: PpAgg; days: Map<string, PpAgg>; states: Map<string, PpAgg>; trades: (PpTrade & { day: string; state: DayState | null })[] };
const z = (): PpAgg => ({ n: 0, won: 0, lost: 0, usd: 0 });
const add = (a: PpAgg, v: number) => { a.n++; a.usd += v; if (v > 0) a.won++; else a.lost++; };

// trades = every trade of the record in the period (taken, or left out only by a paper line turned on as a what-if), v = its
// Golden Map result at its lot after cost; from / to = the period (ms) for the days list
export function ppFigures(trades: PpTrade[], days: Record<string, PpDay>, from: number, to: number) {
  const total = { usd: 0, n: 0 }, dayTotal = new Map<string, number>(), dayN = new Map<string, number>(), stateTotal = new Map<string, PpAgg>();
  const lines = Object.fromEntries(PP_KEYS.map((k): [PpKey, PpLine] => [k, { total: z(), days: new Map(), states: new Map(), trades: [] }])) as unknown as Record<PpKey, PpLine>;
  for (const x of trades) {
    const d = tradingDayOf(x.t), st = days[d]?.state ?? null;
    total.usd += x.v; total.n++; dayTotal.set(d, (dayTotal.get(d) ?? 0) + x.v); dayN.set(d, (dayN.get(d) ?? 0) + 1);
    const so = stateTotal.get(st ?? "not known") ?? z(); add(so, x.v); stateTotal.set(st ?? "not known", so);
    if (!x.pp) continue;
    for (const k of PP_KEYS) {
      if (k !== "all" && !x.pp[k]) continue;
      if (k === "all" && !(x.pp.t2 || x.pp.rm || x.pp.tg)) continue;
      const L = lines[k]; add(L.total, x.v);
      const o = L.days.get(d) ?? z(); add(o, x.v); L.days.set(d, o);
      const s = L.states.get(st ?? "not known") ?? z(); add(s, x.v); L.states.set(st ?? "not known", s);
      L.trades.push({ ...x, day: d, state: st });
    }
  }
  const now = tradingDayOf(Date.now());
  const list = Object.keys(days).filter((d) => { const t = tradingDayStart(d); return dayTotal.has(d) || (t >= from && t < to && d <= now); }).sort().reverse()
    .map((d) => ({ day: d, ...days[d], total: dayTotal.get(d) ?? 0, n: dayN.get(d) ?? 0 }));
  return { total, dayTotal, stateTotal, days: list, lines };
}
export type PpFigures = ReturnType<typeof ppFigures>;
