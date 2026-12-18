// Golden Dashboard (Kaiser 18 Dec design): the shared model of the page. One product at a time (Golden Grid, Golden Signals,
// Golden Harvest), each at its own lots and its own exit, from the same engine as its own page; the filters of Part 1 act on
// every product the same way.
import { COST, GRID_SW, PKT, computeGolden, num, rowMapExitMs, sessionOf, type BookSum, type GoldenData, type LiveBar, type OpenBook, type Row, type Session } from "../golden-demos/engine";
import { planSources } from "../golden-signals/report";
import { HV_LOTS } from "../golden-demos/planner";
import { HV_SW, hvGolden, hvMul } from "../golden-harvest/harvest";
import { tradingDayOf, tradingDayStart } from "../trading-day";

export type Product = "grid" | "signals" | "harvest";
export const PRODUCTS: [Product, string, string][] = [["grid", "Golden Grid", "Grid"], ["signals", "Golden Signals", "Signals"], ["harvest", "Golden Harvest", "Harvest"]];
export type ExitK = "map" | "run" | "strike" | "split" | "guard";
export const EXITS: [ExitK, string][] = [["map", "Golden Map"], ["run", "Run"], ["strike", "Strike"], ["split", "Split"], ["guard", "Guard"]];
export type Which = "rules" | "traded" | "paper";
export const WHICH: [Which, string][] = [["rules", "Taken with the rules"], ["traded", "All as traded"], ["paper", "Paper (every row)"]];
export type Part = "night" | "early" | "community" | "evening";
// Kaiser's parts of the day (PKT hours, together the 24 hours)
export const PARTS: [Part, string, number, number][] = [["night", "Night", 0, 5], ["early", "Early", 5, 9], ["community", "Community", 9, 18], ["evening", "Evening", 18, 24]];
export const partOf = (ms: number): Part => { const h = new Date(ms + PKT).getUTCHours(); return h < 5 ? "night" : h < 9 ? "early" : h < 18 ? "community" : "evening"; };
export const DOTS = ["Bull", "Bear", "Range", "Bull→Bear", "Bull→Range", "Bear→Bull", "Bear→Range", "Range→Bull", "Range→Bear"];
export const SHORT = ["Bounce", "Break", "Rebound", "Reclaim"];
// one colour per play everywhere (Kaiser 18 Dec, Part 4); sides
export const PLAY_COL = ["#338ced", "#e76624", "#00a888", "#d28e05"];
export const BUY_COL = "#9887ef", SELL_COL = "#e24d8b";

export type Filters = { product: Product; play: number; tf: string[]; side: "all" | "buy" | "sell"; session: "all" | Session | Part; dot: string; exit: ExitK; which: Which; oneLot: boolean; cost: boolean };
export const DEFAULT_FILTERS: Filters = { product: "grid", play: -1, tf: [], side: "all", session: "all", dot: "", exit: "map", which: "rules", oneLot: false, cost: true };

// the engine runs of the three products (the switches of their own pages)
const BASE = { days: "all" as const, dFrom: "", dTo: "", tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false };
export const gridOf = (data: GoldenData, loading: boolean) => computeGolden(data, { ...BASE, loading, ...GRID_SW });
export type G = ReturnType<typeof gridOf>;

// a product: its rows (every row with the rules' reading, deduplicated by trade) and the lot of each row
export type Prod = { rows: Row[]; lotOf: (r: Row) => number; tier: Map<string, string>; g: G; note: string };
const keyOf = (r: Row) => r.tk ?? r.key;
export function productOf(product: Product, data: GoldenData, grid: G, loading: boolean): Prod {
  if (product === "grid") return { rows: grid.all, lotOf: grid.lotOf, tier: new Map(), g: grid, note: "every Golden Grid trade at the lot used" };
  const src = planSources(data), tier = new Map<string, string>(), lot = new Map<string, number>();
  if (product === "signals") {
    // Golden Signals: every signal of the Wide list (Top and Core are inside it) at its tier lot
    const rows: Row[] = [];
    for (const { s, r } of src.list("Wide")) { const k = keyOf(r); if (tier.has(k)) continue; tier.set(k, s.tier); lot.set(k, s.tierLot); rows.push(r); }
    return { rows, lotOf: (r) => lot.get(keyOf(r)) ?? 0, tier, g: grid, note: "every signal of the lists at its tier lot (Top, Core, Wide)" };
  }
  // Golden Harvest: every Golden Grid trade (Harvest's switches) at 0.05 x its factor; a signal or a test trade replaces the trade
  // of the same key at its own lot (as harvestTrades does)
  const hg = hvGolden(data, HV_SW, "all", "", "", loading), mul = hvMul(HV_SW), by = new Map<string, Row>();
  for (const r of hg.all) if (r.rl?.inR) { by.set(keyOf(r), r); lot.set(keyOf(r), HV_LOTS.gate * mul(r)); tier.set(keyOf(r), "Grid"); }
  for (const { r, tier: t } of src.wide) { by.set(keyOf(r), r); lot.set(keyOf(r), t === "Top" ? HV_LOTS.top : t === "Core" ? HV_LOTS.core : HV_LOTS.wide); tier.set(keyOf(r), t); }
  for (const { r } of src.tests) { by.set(keyOf(r), r); lot.set(keyOf(r), HV_LOTS.test); tier.set(keyOf(r), "Test"); }
  return { rows: [...by.values()], lotOf: (r) => lot.get(keyOf(r)) ?? 0, tier, g: hg as unknown as G, note: "Golden Grid trades at 0.05 x their factor, signals and tests at their own lots" };
}

// the filters of Part 1 on one row (product rows only; the period is applied by each section)
export const t0Of = (r: Row) => Date.parse(r.rl?.t0 ?? r.t);
export function rowOk(r: Row, f: Filters) {
  if (!r.rl) return false;
  if (f.which === "rules" ? !r.rl.inR : f.which === "traded" ? !r.rl.raw : false) return false;
  if (f.play >= 0 && r.play !== f.play) return false;
  if (f.tf.length && !f.tf.includes(r.tf)) return false;
  if (f.side !== "all" && r.side.toLowerCase() !== f.side) return false;
  const t = t0Of(r);
  if (f.session !== "all") { if (["asian", "london", "newyork"].includes(f.session)) { if (sessionOf(r.rl.t0) !== f.session) return false; } else if (partOf(t) !== f.session) return false; }
  if (f.dot && (r.h1s?.dot ?? "") !== f.dot) return false;
  return true;
}

// a row's result at one lot before the cost, for the exit chosen, and when it closed
export const exitVal = (r: Row, e: ExitK): number | null => (!r.rl || r.rl.pl == null ? null : e === "map" ? r.map ?? null : e === "run" ? r.rl.pl : e === "strike" ? r.rl.sk : e === "split" ? r.rl.sp : r.rl.gd);
export const exitMs = (r: Row, e: ExitK): number => {
  const t = e === "strike" ? r.xp?.strike?.t : e === "guard" ? r.xp?.guard?.t : e === "run" || e === "split" ? r.xp?.run?.t : undefined;
  const m = Date.parse(t ?? ""); return Number.isFinite(m) ? m : rowMapExitMs(r);
};

// a closed trade at the product's lot (or one lot), after the cost (or before)
export type CT = { r: Row; play: number; tf: string; dir: number; t0: number; x: number; lot: number; v: number; won: boolean; tier: string };
export function closedOf(p: Prod, f: Filters, from: number, to: number, byExit = true): CT[] {
  const out: CT[] = [], ff = p.tier.size > 0 ? { ...f, which: "paper" as const } : f;   // Signals / Harvest rows are the product's already
  for (const r of p.rows) {
    if (!rowOk(r, ff)) continue;
    const v1 = exitVal(r, f.exit); if (v1 == null) continue;
    const x = exitMs(r, f.exit), t0 = t0Of(r), at = byExit ? x : t0;
    if (!(at >= from && at < to)) continue;
    const lot = f.oneLot ? 1 : p.lotOf(r); if (!(lot > 0)) continue;
    const v = (v1 - (f.cost ? COST : 0)) * lot;
    out.push({ r, play: r.play, tf: r.tf, dir: r.side.toLowerCase() === "buy" ? 1 : -1, t0, x, lot, v, won: v > 0, tier: p.tier.get(keyOf(r)) ?? "" });
  }
  return out.sort((a, b) => a.x - b.x);
}

// the trading day now (17:00 New York) and its start
export const todayStart = (now = Date.now()) => tradingDayStart(tradingDayOf(now));

// the open book of a product: the engine's book with the product's lot (one lot when chosen)
// (a Golden Signals / Harvest row is in the product already, so every row of it counts; a Golden Grid row when taken with the rules)
export const openOf = (p: Prod, f: Filters, live: LiveBar[]): OpenBook => {
  const ff = p.tier.size > 0 ? { ...f, which: "paper" as const } : f;
  return p.g.book(p.rows.filter((r) => rowOk(r, ff)), live, f.oneLot ? () => 1 : p.lotOf, () => true);
};
export const sumOf = (b: BookSum) => b.t;
export const entryNum = (r: Row) => num(r.entry);
export const sideOf = (dir: number) => (dir === 1 ? "buy" : "sell");
