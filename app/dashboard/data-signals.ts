// Golden Dashboard, section I "Golden Signals and Golden Harvest" (Kaiser 18 Dec design): the stat block for Top, Core, Wide, the
// three tests and Golden Harvest, each at its own lots; and by part of the day (Early and Community above all), by play and by dot.
// The same code for the page and the connector's golden_dashboard section "signals".
import type { GoldenData } from "../golden-demos/engine";
import { planSources } from "../golden-signals/report";
import { TESTS, TIER_LOTS_DEFAULT, testLot } from "../golden-signals/signals";
import { DOTS, PARTS, SHORT, closedOf, partOf, statOf, type CT, type Filters, type G, type Prod } from "./model";
import type { Group } from "./data-time";

// the three tests as one product: every test signal at the test lot (0.5), its Golden Map result as the Golden Signals page has it
export function testsProd(data: GoldenData, grid: G): Prod {
  const src = planSources(data), tier = new Map<string, string>(), mapNet = new Map<string, number>(), rows = [];
  for (const { r, v1, test } of src.tests) { const k = r.tk ?? r.key; if (tier.has(k)) continue; tier.set(k, test); if (v1 != null) mapNet.set(k, v1); rows.push(r); }
  // Kaiser 22 Dec item 15: Reclaim M5-M6 at the Core tier lot, the other tests at the test lot
  const lotByTest = new Map(TESTS.map((T) => [T.name as string, testLot(T)]));
  return { rows, lotOf: (r) => lotByTest.get(tier.get(r.tk ?? r.key) ?? "") ?? 0.5, tier, g: grid, mapNet, note: `the tests: Reclaim M5-M6 at the Core tier lot (${TIER_LOTS_DEFAULT.core}), the others at 0.5` };
}

export type SigSource = "signals" | "tests" | "harvest";
export function signalsData(f: Filters, from: number, to: number, sig: Prod, tests: Prod, hv: Prod) {
  const ff = { ...f, exit: "map" as const };   // the lists' own exit: the Golden Map
  const S = closedOf(sig, ff, from, to, false), T = closedOf(tests, ff, from, to, false), H = closedOf(hv, ff, from, to, false);
  const byTier = (ts: CT[], names: string[]): Group[] => names.map((n) => ({ k: n, label: n, ts: ts.filter((t) => t.tier === n) }));
  const blocks: Group[] = [...byTier(S, ["Top", "Core", "Wide"]).map((g) => ({ ...g, label: `${g.label} (tier lot)` })), { k: "signals", label: "All signals (Top + Core + Wide)", ts: S },
    ...byTier(T, TESTS.filter((x) => !x.paper).map((x) => x.name)).map((g) => ({ ...g, label: `${g.label === "Reclaim M5-M6" ? "List" : "Test"}: ${g.label} (lot ${testLot(TESTS.find((x) => x.name === g.label)!)})` })), { k: "harvest", label: "Golden Harvest (its own lots)", ts: H }];
  const cuts = (ts: CT[]) => ({
    parts: PARTS.map(([k, l, a, b]) => ({ k, label: `${l} ${String(a).padStart(2, "0")}:00-${String(b - 1).padStart(2, "0")}:59 PKT`, ts: ts.filter((t) => partOf(t.t0) === k) })),
    plays: SHORT.map((s, i) => ({ k: String(i), label: s, ts: ts.filter((t) => t.play === i) })),
    dots: [...DOTS, ""].map((d) => ({ k: d || "none", label: d || "no dot", ts: ts.filter((t) => (t.r.h1s?.dot ?? "") === d) })) });
  return { blocks, src: { signals: S, tests: T, harvest: H } as Record<SigSource, CT[]>, cuts, grand: statOf(S, null, f.cost).total };
}
