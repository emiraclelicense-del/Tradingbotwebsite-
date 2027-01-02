"use client";
// 24 Dec (user): the Fixed / Ladder / Weekly account cards of the three products on the dashboard too (Results, under the product
// cards), the same cards and trades as on each product's own page, for the period of the dashboard; closed at first (user 24 Dec)
import { useMemo, useState } from "react";
import AcctLinesCard from "../golden-demos/acct-lines-card";
import { GRID_SPEC, HV_SPEC, SG_LOTS, SG_RULE, SG_SPEC, gridAcct } from "../golden-demos/acct-lines";
import type { FourData } from "../golden-demos/four";
import type { PTrade } from "../golden-demos/planner";
import { BO_SPEC, startOf, type Prod, type Product } from "./model";
import type { GoldenData } from "../golden-demos/engine";

// tests0: the Golden Signals card with the three tests at first (the dashboard: without, as its Golden Signals product)
export default function AcctCards({ prods, four, d1, from, to, label, loading, starts, tests0 = false }: { starts?: GoldenData["starts"]; prods: Partial<Record<Product, Prod>>; four: FourData | null | undefined; d1: GoldenData["d1"]; from: number; to: number; label: string; loading: boolean; tests0?: boolean }) {
  const [tests, setTests] = useState(tests0);
  const a = from / 60000, b = to / 60000, inP = (t: PTrade) => t.s0 >= a && t.s0 < b;
  const S = useMemo(() => { const w = (k: Product, x: typeof GRID_SPEC) => ({ ...x, start: startOf({ starts }, k, from, to) }); return { grid: w("grid", GRID_SPEC), signals: w("signals", SG_SPEC), harvest: w("harvest", HV_SPEC), breakout: w("breakout", BO_SPEC) }; }, [starts, from, to]);
  const g = prods.grid, s = prods.signals, h = prods.harvest;
  const gridT = useMemo(() => (g && !loading ? gridAcct(g.g, { four: four ?? undefined, d1 }).filter(inP) : []), [g, loading, a, b]);
  const sigT = useMemo(() => ((tests ? s?.acct : s?.acctNoTests) ?? []).filter(inP), [s, tests, a, b]);
  const hvT = useMemo(() => (h?.acct ?? []).filter(inP), [h, a, b]);
  const bo = prods.breakout, boT = useMemo(() => (bo?.acct ?? []).filter(inP), [bo, a, b]);
  return <>
    <AcctLinesCard open0={false} spec={S.grid} trades={gridT} four={four} period={label} loading={loading || !g} planTxt="Plan = each Golden Grid trade at its lot (base lot 0.1)." />
    <AcctLinesCard open0={false} spec={S.signals} trades={sigT} four={four} period={label} loading={loading || !s}
      planTxt={`Plan = the Wide list once a signal at its account lot (28 Dec: Top ${SG_RULE.top} when the H1 ADX is ${SG_RULE.adx} or more at the entry, under it not taken; Core ${SG_LOTS.core} only 05:00-08:59 PKT; Wide ${SG_LOTS.wide} only outside it)${tests ? `, and the tests: Reclaim M5-M6 ${SG_LOTS.rm56}, Reclaim New York and Break M5 ${SG_LOTS.test} (a trade once)` : ", without the tests"}.`}
      extra={<>Tests: <button type="button" className={`gm-link${tests ? " positive" : ""}`} aria-pressed={tests} onClick={() => setTests(!tests)}>{tests ? "with the three tests" : "without the tests"}</button></>} />
    <AcctLinesCard open0={false} spec={S.harvest} trades={hvT} four={four} period={label} loading={loading || !h} planTxt="Plan = each trade at its Harvest lot plan (1 x); Fixed = 1.25 x the plan." />
    <AcctLinesCard open0={false} spec={S.breakout} trades={boT} four={four} period={label} loading={loading || !bo} planTxt="Plan = each Golden Breakout at $500 at its first stop (lot = 500 / (100 x distance)); the line rounds it down to 0.01, at least 0.01." />
  </>;
}
