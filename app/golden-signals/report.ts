// Golden Signals report: the lists, the confirmed groups, the Wide tier lot and Golden Gate itself, with the figures of
// Kaiser's note v9 item 2, for one period. Shared by the Golden Signals page and the website connector (/api/mcp).

import { computeGolden, COST, type GoldenData, type Row } from "../golden-demos/engine";
import { buildSignals, figures, listOf, periodOf, LISTS, TIER_LOTS_DEFAULT, type ListName, type Signal } from "./signals";

// Kaiser's check period: 1 Nov 22:00 to 11 Dec 22:00 UTC (30 trading days, 6 weeks)
export const CHECK_FROM = Date.parse("2026-11-01T22:00:00Z");
export const CHECK_TO = Date.parse("2026-12-11T22:00:00Z");

const ALL_FILTERS = { days: "all" as const, dFrom: "", dTo: "", tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false, loading: false };

// every row of the four plays (no page filter), from the Golden Gate Updated engine
export function goldenRows(data: GoldenData): Row[] {
  const g = computeGolden(data, ALL_FILTERS);
  return [0, 1, 2, 3].flatMap((i) => g.rowsBy(i, () => true));
}

export function signalsReport(data: GoldenData, fromMs: number, toMs: number, lots = TIER_LOTS_DEFAULT) {
  const rows = goldenRows(data);
  const { signals } = buildSignals(rows.filter((r) => r.play === 0 || r.play === 2), lots);
  const inP = (s: { min: number }) => s.min * 60000 >= fromMs && s.min * 60000 < toMs;
  const shown = signals.filter(inP);
  const period = periodOf(fromMs, Math.min(toMs, Date.now()));
  const lists = Object.fromEntries(LISTS.map((name) => { const xs = listOf(shown, name); return [name, { signals: xs, fig: figures(xs, (i) => xs[i].net, period) }]; })) as Record<ListName, { signals: Signal[]; fig: ReturnType<typeof figures> }>;
  const wide = lists.Wide.signals;
  const wideTier = figures(wide, (i) => wide[i].tierNet, period);
  // Golden Gate itself: every trade taken with the rules (the four plays), one lot and the lot used, after the cost
  const gg = rows.filter((r) => r.rl && r.rl.inR && Number.isFinite(Date.parse(r.rl.t0))).map((r) => ({ min: Math.floor(Date.parse(r.rl!.t0) / 60000), play: "Bounce", pl: r.rl!.pl, lot: r.rl!.k?.lot ?? 1 }))
    .filter((x) => x.min * 60000 >= fromMs && x.min * 60000 < toMs);
  const ggOne = figures(gg, (i) => (gg[i].pl == null ? null : gg[i].pl! - COST), period);
  const ggLot = figures(gg, (i) => (gg[i].pl == null ? null : (gg[i].pl! - COST) * gg[i].lot), period);
  return { signals: shown, lists, wideTier, gg: { oneLot: ggOne, lotUsed: ggLot }, period, lots };
}
