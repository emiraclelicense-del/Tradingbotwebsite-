// Golden Dashboard, section L "Day view" (Kaiser 18 Dec design): one trading day alone (our "Golden Report"): the day's figures
// (total, trades, lots, cost, the day's drawdown with the open trades), the trades taken and the rows skipped by rule, the four plays,
// the exits compared, the dot through the day and the day's trades. The same code for the page and the connector ("day").
import { tradingDayStart } from "../trading-day";
import { SHORT, rowOk, t0Of, type Filters, type Prod } from "./model";
import { resultsData } from "./data";
import type { GoldenData } from "../golden-demos/engine";

export function dayData(p: Prod, f: Filters, day: string, data: Pick<GoldenData, "four">) {
  const from = tradingDayStart(day), to = from + 86400000;
  const R = resultsData(p, f, from, to, data.four);
  // the rows of the day (by the trading day of their entry, the page's filters except "taken"): taken with the rules, skipped by
  // a rule (each rule that acted on it counted), and not traded by the script
  const rows = p.rows.filter((r) => { const t = t0Of(r); return t >= from && t < to && rowOk(r, { ...f, which: "paper" }); });
  const taken = rows.filter((r) => r.rl!.inR), skipped = rows.filter((r) => r.rl!.raw && !r.rl!.inR), notTraded = rows.filter((r) => !r.rl!.raw && !r.rl!.inR);   // a row released by a switch (taken, not traded by the script) counts as taken
  const byRule = new Map<string, number>(); for (const r of skipped) { const ms = r.rl!.marks.length ? r.rl!.marks : ["no rule named"]; for (const m of ms) byRule.set(m, (byRule.get(m) ?? 0) + 1); }
  const playRows = [0, 1, 2, 3].map((k) => ({ k, taken: taken.filter((r) => r.play === k).length, skipped: skipped.filter((r) => r.play === k).length, notTraded: notTraded.filter((r) => r.play === k).length }));
  const dots = p.g.h1Dots(from, to);
  return { day, from, to, R, rows: rows.length, taken: taken.length, skipped: skipped.length, notTraded: notTraded.length, byRule: [...byRule.entries()].sort((a, b) => b[1] - a[1]), playRows, dots,
    plays: SHORT.map((_, k) => R.plays[k]) };
}
export type DayData = ReturnType<typeof dayData>;
