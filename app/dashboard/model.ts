// Golden Dashboard (18 Dec design): the shared model of the page. One product at a time (Golden Grid, Golden Signals,
// Golden Harvest), each at its own lots and its own exit, from the same engine as its own page; the filters of Part 1 act on
// every product the same way.
import { BLANK, ONE_LOT, COST, gridSw, PKT, computeGolden, num, sessionOf, type BookSum, type GoldenData, type LiveBar, type OpenBook, type Row, type Rule, type Session } from "../golden-demos/engine";
import { planSources } from "../golden-signals/report";
import type { LotSaid } from "../golden-demos/lot-cards";
import { ROOM_SET } from "../golden-demos/room";
import { sizeTrades, type PTrade } from "../golden-demos/planner";
import { qAt } from "../golden-demos/quarter";
import { qzOf } from "../golden-demos/quarter-switch";
import { kpPart, type Kept } from "../golden-demos/one-more-day";
import { GRID_SPEC, HV_SPEC, SG_SPEC, gridPlan, lotPlan, openPT, sgLot, signalsAcctTrades, type AcctMode, type AcctOut, type AcctSpec } from "../golden-demos/acct-lines";
import type { LotPlan } from "../golden-demos/engine";
import { HV_ACCT, hvBoOn, hvBoRisk, hvCap, hvGolden, hvKeep, hvPicks, hvRecord, hvRoom, hvSw, type HvSw } from "../golden-harvest/harvest";
import { tradingDayEnd, tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";
import { BO_COST, BO_LEVELS, boLot, boPT, boRows, type BoRow } from "../golden-breakout/breakout";

export type Product = "grid" | "signals" | "harvest" | "breakout";
export const PRODUCTS: [Product, string, string][] = [["grid", "Golden Grid", "Grid"], ["signals", "Golden Signals", "Signals"], ["harvest", "Golden Harvest", "Harvest"], ["breakout", "Golden Breakout", "Breakout"]];
export type ExitK = "map" | "run" | "strike" | "split" | "guard";
export const EXITS: [ExitK, string][] = [["map", "Golden Map"], ["run", "Run"], ["strike", "Strike"], ["split", "Split"], ["guard", "Guard"]];
export type Which = "rules" | "traded" | "paper";
export const WHICH: [Which, string][] = [["rules", "Taken with the rules"], ["traded", "All as traded"], ["paper", "Every row, taken or not"]];
export type Part = "night" | "early" | "community" | "evening";
// the team's parts of the day (PKT hours, together the 24 hours)
export const PARTS: [Part, string, number, number][] = [["night", "Night", 0, 5], ["early", "Early", 5, 9], ["community", "Community", 9, 18], ["evening", "Evening", 18, 24]];
export const partOf = (ms: number): Part => { const h = new Date(ms + PKT).getUTCHours(); return h < 5 ? "night" : h < 9 ? "early" : h < 18 ? "community" : "evening"; };
export const DOTS = ["Bull", "Bear", "Range", "Bull→Bear", "Bull→Range", "Bear→Bull", "Bear→Range", "Range→Bull", "Range→Bear"];
// 24 Dec: Golden Breakout trades are play 4 (a product of its own, not the Break play)
export const SHORT = ["Bounce", "Break", "Rebound", "Reclaim", "Breakout"];
// one colour per play everywhere (18 Dec, Part 4); sides
export const PLAY_COL = ["#338ced", "#e76624", "#00a888", "#d28e05", "#8a63d2"];
// the side colours (21 Dec, Today design): buy blue, sell orange (never green or red)
export const BUY_COL = "var(--gd-buy)", SELL_COL = "var(--gd-sell)";

export type Filters = { product: Product; play: number; tf: string[]; side: "all" | "buy" | "sell"; session: "all" | Session | Part; dot: string; exit: ExitK; which: Which; oneLot: boolean; cost: boolean };
export const DEFAULT_FILTERS: Filters = { product: "grid", play: -1, tf: [], side: "all", session: "all", dot: "", exit: "map", which: "rules", oneLot: false, cost: true };

// the engine runs of the three products (the switches of their own pages)
const BASE = { days: "all" as const, dFrom: "", dTo: "", tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false };
// sw: the switches turned the other way on the dashboard's Switches tab (user 22 Dec; a what-if for this page only, not saved)
// qHow (28 Dec note, part 2, hold a quarter): the page's position on the whole record, or each day's own position (the demo account)
export const gridOf = (data: GoldenData, loading: boolean, sw: Record<string, boolean> = {}, lp: LotPlan | null = null, qHow: "page" | "demo" = "page") => computeGolden(data, { ...BASE, loading, ...gridSw(data, sw), lp, qz: qzOf(data, qHow) });
// 24 Dec (team, compounding option): the products at an account line's lots (Fixed / Ladder / Weekly) for the period [from, to):
// the trades of each product's account card (Golden Grid with its open trades; Golden Signals the Wide list without the tests, as
// the dashboard's Golden Signals); a trade the line does not place is skipped with its reason
// Golden Breakout (24 Dec): $50,000, the same card as Golden Signals (account stop at the higher of $45,000 and 10% under the best
// closed balance); its plan lot = $500 at the first stop at step 1
export const BO_SPEC: AcctSpec = { name: "Golden Breakout", acct: 50000, x: 1, floor: 45000, stopPct: 0.1, cap3: false };
export const BO_RISK = 500, BO_HV_RISK = 300;
const ACC_SPEC = { grid: GRID_SPEC, signals: SG_SPEC, harvest: HV_SPEC, breakout: BO_SPEC };
// 30 Dec (user): a one-day view (Today, Yesterday, the day chart) from 28 December on starts the Ladder line with the balance the product's demo
// account line had at the start of that day (data.starts), so the page takes the trades the demo account takes; longer periods start at the account
export function startOf(data: Pick<GoldenData, "starts">, product: Product, from: number, to: number) {
  const day = from > 0 ? tradingDayOf(from + 3600000) : "", one = !!day && from === tradingDayStart(day) && (to === Infinity ? day === tradingDayOf(Date.now()) : to <= tradingDayEnd(day));
  return one ? data.starts?.[product]?.[day] : undefined;
}
let planN = 0;
function withPlan(p: Prod, lp: LotPlan & { line: AcctOut }): Prod {
  // Golden Signals / Golden Harvest: the product is its list of trades - the line's placed trades, each with the card's Golden Map
  // result and exit (the trades it does not place are left out)
  if (p.rowOf) { const rows: Row[] = [], mapNet = new Map<string, number>(), mapX = new Map<string, number>();
    // 24 Dec (demo accounts): an open trade of the line (no result yet) stays open: no result, no exit
    for (const t of lp.line.T) { const r = p.rowOf.get(t.key); if (!r) continue; rows.push(r); if (r.rl?.pl == null) continue; mapNet.set(t.key, t.v1); mapX.set(t.key, t.x * 60000); }
    return { ...p, rows, mapNet, mapX, lotOf: (r) => lp.lot.get(keyOf(r)) ?? 0, plan: lp }; }
  const rows = p.rows.map((r) => { const why = r.rl?.inR ? lp.skip.get(keyOf(r)) : undefined; return why ? { ...r, rl: { ...r.rl!, marks: [...r.rl!.marks, why as Rule], inR: false, inS: false, lh: false } } : r; });
  return withKept({ ...p, rows, lotOf: (r) => lp.lot.get(keyOf(r)) ?? p.lotOf(r), plan: lp }, lp);
}
// 2 Jan 2027 (file 3): the trades of the Golden Grid's line that stay over 16:45 New York; a quarter that was taken over has left at that price and minute
function withKept(p: Prod, lp: { line: AcctOut }): Prod {
  const K = lp.line.T.filter((t) => t.kp); if (!K.length) return p;
  const m = new Map(K.map((t) => [t.key, t]));
  return { ...p, kp: new Map(K.map((t) => [t.key, t.kp!])), rows: p.rows.map((r) => { const t = r.q ? m.get(keyOf(r)) : undefined; return t?.kp?.qb ? { ...r, q: { ...r.q!, m: t.kp.from, px: t.kp.p0, why: "time", day: t.day } } : r; }) };
}
export function planProds(P: Partial<Record<Product, Prod>>, data: GoldenData, mode: AcctMode, from: number, to: number, sw: Record<string, boolean>, loading: boolean, qHow: "page" | "demo" = "page"): Partial<Record<Product, Prod>> {
  const a = from / 60000, b = to / 60000, inP = (t: PTrade) => t.s0 >= a && t.s0 < b, id = () => `${mode}|${from}|${to}|${++planN}`;
  const out: Partial<Record<Product, Prod>> = {}, sp = (k: Product) => ({ ...ACC_SPEC[k], start: startOf(data, k, from, to) });
  if (P.grid) { const g0 = P.grid.g, lp = lotPlan(gridPlan(g0, data).filter(inP), sp("grid"), mode, data.four, id());
    out.grid = withKept({ ...productOf("grid", data, gridOf(data, loading, sw, lp, qHow), loading), plan: lp }, lp); }
  // 24 Dec (demo accounts): the open trades too (acctOpen, at their plan lot, open to the minute now), as Golden Grid's
  if (P.signals?.acctNoTests) out.signals = withPlan(P.signals, lotPlan([...P.signals.acctNoTests, ...(P.signals.acctOpen ?? [])].filter(inP), sp("signals"), mode, data.four, id()));
  if (P.harvest?.acct) out.harvest = withPlan(P.harvest, lotPlan([...P.harvest.acct, ...(P.harvest.acctOpen ?? [])].filter(inP), sp("harvest"), mode, data.four, id()));
  if (P.breakout?.acct) out.breakout = withPlan(P.breakout, lotPlan(P.breakout.acct.filter(inP), sp("breakout"), mode, data.four, id()));
  return out;
}
// one product at an account line's lots for ONE trading day (28 Dec, the day chart): the line of its account card with the trades
// entered that day, as the page's period Today has it. Golden Grid without a second engine run: a trade's result does not depend on
// its lot, so the line only sets the lots and leaves out the trades it does not place (the same figures as planProds)
export function planDay(product: Product, p: Prod, data: GoldenData, mode: AcctMode, from: number, to: number): Prod {
  const P = product === "grid" ? gridPlan(p.g, data) : product === "breakout" ? p.acct ?? [] : [...(p.acctNoTests ?? p.acct ?? []), ...(p.acctOpen ?? [])];
  return withPlan(p, lotPlan(P.filter((t) => t.s0 >= from / 60000 && t.s0 < to / 60000), { ...ACC_SPEC[product], start: startOf(data, product, from, to) }, mode, data.four, `${mode}|${from}|${to}|${++planN}`));
}
export type G = ReturnType<typeof gridOf>;

// a product: its rows (every row with the rules' reading, deduplicated by trade) and the lot of each row
// (mapNet / mapX: Golden Harvest's own Golden Map result after cost at one lot and its exit minute, as the Harvest page has them)
// one = the flat lot of the "one lot" view: Golden Grid 0.1 (its base lot, 23 Dec), Signals / Harvest 1 (their own lots)
// acct / acctNoTests (24 Dec, the account cards on the dashboard): the trades of the product's Fixed / Ladder / Weekly card, as on
// its own page (Golden Signals: with and without the three tests; Golden Grid: worked out from g)
export type Prod = { rows: Row[]; lotOf: (r: Row) => number; one: number; tier: Map<string, string>; g: G; note: string; mapNet?: Map<string, number>; mapX?: Map<string, number>; acct?: PTrade[]; acctNoTests?: PTrade[]; acctOpen?: PTrade[]; plan?: LotPlan & { line: AcctOut }; rowOf?: Map<string, Row>; bo?: BoRow[]; said?: Map<string, LotSaid>; kp?: Map<string, Kept> };   // said (2 Jan 2027): what the lot cards of Golden Harvest and their guard did with a trade
const keyOf = (r: Row) => r.tk ?? r.key;
export function productOf(product: Product, data: GoldenData, grid: G, loading: boolean): Prod {
  if (product === "breakout") return breakoutProd(data, grid);
  if (product === "grid") return { rows: grid.all, lotOf: grid.lotOf, one: ONE_LOT, tier: new Map(), g: grid, note: "every Golden Grid trade at the lot used (base lot 0.1)" };
  const src = planSources(data);
  if (product === "signals") return signalsProd(src, grid);
  // Golden Harvest: the Harvest page's own record (18 Dec test, item 3): every Golden Grid trade (Harvest's switches) at 0.05 x
  // its factor, a signal or a test trade in place of the trade of the same key at its own lot, then the $50,000 plan's 3 % cut and
  // the trades it leaves out (not placed) - each trade's lot, Golden Map result and exit exactly as on the Harvest page
  return harvestProd(data, hvSw(data), loading, src);
}
// Golden Signals from its sources: every signal of the Wide list (Top and Core are inside it) at its tier lot
export function signalsProd(src: ReturnType<typeof planSources>, grid: G): Prod {
  const tier = new Map<string, string>(), lot = new Map<string, number>();
  const rows: Row[] = [];
  for (const { s, r } of src.list("Wide")) { const k = keyOf(r); if (tier.has(k)) continue; tier.set(k, s.tier); lot.set(k, s.tierLot); rows.push(r); }
  // the signals still open at their account plan lot (28 Dec rule of the account, as signalsAcctTrades; a signal the account
  // does not take is not open on it)
  const acctOpen: PTrade[] = [], seen = new Set<string>();
  for (const { s, r } of src.list("Wide")) { const k = keyOf(r); if (seen.has(k) || !r.rl || r.rl.pl != null) continue; seen.add(k); const l = sgLot(s.tier, r); if (l == null) continue; const t = openPT(r, l); if (t) acctOpen.push(t); }
  return { rows, lotOf: (r) => lot.get(keyOf(r)) ?? 0, one: 1, tier, g: grid, note: "every signal of the lists at its tier lot (Top, Core, Wide)", rowOf: new Map(rows.map((r) => [keyOf(r), r])), acct: signalsAcctTrades(src, true), acctNoTests: signalsAcctTrades(src, false), acctOpen };
}
// Golden Harvest with a set of switches (hs): the page's own (hvSw), or one of them another way for the figures on the switch cards
export function harvestProd(data: GoldenData, hs: HvSw, loading = false, src = planSources(data)): Prod {
  const tier = new Map<string, string>(), lot = new Map<string, number>();
  const hg = hvGolden(data, hs, "all", "", "", loading), rec0 = hvRecord(hg, src, hs);
  const by = new Map<string, Row>(), mapNet = new Map<string, number>(), mapX = new Map<string, number>();
  for (const r of hg.all) by.set(keyOf(r), r);
  for (const { r, tier: t } of src.wide) { by.set(keyOf(r), r); tier.set(keyOf(r), t); }
  for (const { r } of src.tests) { by.set(keyOf(r), r); tier.set(keyOf(r), "Test"); }
  // 24 Dec: the Golden Breakouts (Harvest switch hbo), at $300 or $500 at the first stop (hbo5)
  const boT = src.bo().filter((b) => b.taken && hvBoOn(hs, b));
  for (const b of boT) { by.set(b.key, boRowOf(b)); tier.set(b.key, "Breakout"); }
  // 28 Dec: the row of a trade = the row the plan picked (its lot, result and exit), also for a signal's or test's trade that the
  // plan takes as a Golden Grid trade or on the Reclaim line: the other row of the same key has another exit
  const picks = hvPicks(hg, src, hs);
  for (const [k, p] of picks) by.set(k, p.r);
  // the trades still open (not in the record yet): their plan lot (the Harvest page's lot plan, hvPicks) with the same 3 % cut; a
  // trade cut to 0 is not placed
  // 29 Dec: with its lot without the Afternoon lots for the 7% side limit (lc), as the closed trades have it (hvRecord): without it a
  // trade counted larger while it was open than once closed, and an earlier trade's place changed when others closed
  // 2 Jan 2027: the open trades are sized together with the closed ones (the guard of the lot cards counts the lots open on a side)
  let acctOpen: PTrade[] = []; const openRow = new Map<string, Row>();
  for (const [k, p] of picks) { if (!p.r.rl || p.r.rl.pl != null) continue; const t = openPT(p.r, p.lot); if (!t) continue; if (p.af != null && p.af !== 1) t.lc = p.lot / p.af; if (p.lk) t.lk = p.lk; if (p.fd) t.fd = p.fd; if (hvCap(p, t, hs)) t.bc = ROOM_SET.cap; openRow.set(k, p.r); acctOpen.push(t); }
  for (const b of boT) { if (b.x != null) continue; const t = boPT(b, hvBoRisk(hs, b)); if (t) { openRow.set(b.key, by.get(b.key)!); acctOpen.push(t); } }
  acctOpen = hvKeep(hvRoom(acctOpen, hs), src, hs);
  const rows: Row[] = [], said = new Map<string, LotSaid>(), kp = new Map<string, Kept>();   // kp (2 Jan 2027): the trades kept over 16:45 New York
  for (const t of sizeTrades([...rec0, ...acctOpen], 1, HV_ACCT, "none", true).T) {
    const o = t.run ? openRow.get(t.key) : undefined, r = o ?? by.get(t.key); if (!r) continue;
    rows.push(r); lot.set(t.key, t.lotS); if (t.ls) said.set(t.key, t.ls); if (t.kp) kp.set(t.key, t.kp); if (!o) { mapNet.set(t.key, t.v1); mapX.set(t.key, t.x * 60000); } if (!tier.has(t.key)) tier.set(t.key, "Grid");
  }
  acctOpen = acctOpen.filter((t) => lot.has(t.key));
  // the account card: the record (its closed breakouts count in the 7% side limit while they were open, as every trade)
  return { rows, lotOf: (r) => lot.get(keyOf(r)) ?? 0, one: 1, tier, g: hg as unknown as G, mapNet, mapX, acct: rec0, acctOpen, rowOf: by, said, kp, note: "the Harvest page's own trades: Golden Grid trades at 0.05 x their factor, signals and tests at their own lots, after the 3 % cut (trades it leaves out not counted)" };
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

// a row's result at one lot before the cost, for the exit chosen, and when it closed (the Golden Grid page's own functions: Split and
// Guard filled in where the script did not send them, each exit at its own exit time)
export const exitVal = (p: Prod, r: Row, e: ExitK): number | null => {
  if (!r.rl || r.rl.pl == null) return null;
  const h = e === "map" ? p.mapNet?.get(keyOf(r)) : undefined;
  return h != null ? h + COST : p.g.exVal(r, e) ?? null;
};
export const exitMs = (p: Prod, r: Row, e: ExitK): number => (e === "map" ? p.mapX?.get(keyOf(r)) : undefined) ?? p.g.exMs(r, e);

// a closed trade at the product's lot (or one lot), after the cost (or before)
// 28 Dec note, part 2 (a trade that held a quarter past its first target, Golden Map exit): one trade with its whole result, qd = the
// quarter's money when it closed on another trading day (it counts on that day); while the quarter is held: the rest alone, the
// quarter is in the open book. With byExit the two stand apart when they closed on different days (q = the quarter alone, not a trade
// of its own; whole = the lot of the whole trade when lot is only the rest's or the quarter's)
export type CT = { r: Row; play: number; tf: string; dir: number; t0: number; x: number; day: string; lot: number; v: number; won: boolean; tier: string; q?: boolean; qd?: { day: string; v: number }; whole?: number; kp?: Kept };
export function closedOf(p: Prod, f: Filters, from: number, to: number, byExit = true): CT[] {
  const out: CT[] = [], ff = p.tier.size > 0 ? { ...f, which: "paper" as const } : f;   // Signals / Harvest rows are the product's already
  for (const r of p.rows) {
    if (!rowOk(r, ff)) continue;
    // 24 Dec: a trade whose Golden Map exit still runs (mo) is open, not closed, under the Golden Map exit (booked when it leaves)
    if (f.exit === "map" && r.mo) continue;
    const v1 = exitVal(p, r, f.exit); if (v1 == null) continue;
    const x0 = exitMs(p, r, f.exit), t0 = t0Of(r), at = byExit ? x0 : t0;
    // 2 Jan 2027 (one-more-day.ts): a trade kept over 16:45 New York: its own result up to then as before; what the extra time made is booked on the
    // day it leaves (kp, with byExit a line of its own like a quarter's; nothing while it is held: that part is in the open book)
    const K = f.exit === "map" ? p.kp?.get(keyOf(r)) : undefined;
    if (K && !K.open) {
      const lot = f.oneLot ? p.one : p.lotOf(r), c = f.cost ? COST : 0, e = num(r.entry), dir = r.side.toLowerCase() === "buy" ? 1 : -1, kx = K.m * 60000, kd = tradingDayOf(kx), kv = (K.px - K.p0) * dir * 100 * lot * kpPart(K, lot); if (!(lot > 0)) continue;
      // (with a quarter taken over at 16:45: what it made up to then belongs to the trade's own result)
      const q = r.q && r.map0 != null && e != null ? qAt(r.q, e, dir, lot, c) : null, v = q ? (r.map0! - c) * lot + q.rest + (q.made ?? 0) : (v1 - c) * lot, x = q ? Math.max(x0, r.q!.m * 60000) : x0;
      const o = { r, play: r.play, tf: r.tf, dir, t0, day: tradingDayOf(t0), lot, tier: p.tier.get(keyOf(r)) ?? "" }, inP = (ms: number) => ms >= from && ms < to;
      if (byExit) { if (inP(x)) out.push({ ...o, x, v, won: v > 0 }); if (inP(kx)) out.push({ ...o, x: kx, lot: lot * kpPart(K, lot), v: kv, won: kv > 0, day: kd, q: true, whole: lot, kp: K }); }
      else if (inP(t0)) out.push({ ...o, x: kx, v: v + kv, won: v + kv > 0, qd: { day: kd, v: kv }, kp: K });
      continue;
    }
    const x = x0;
    if (f.exit === "map" && r.q && r.map0 != null) {
      const lot = f.oneLot ? p.one : p.lotOf(r), e = num(r.entry); if (!(lot > 0) || e == null) continue;
      const c = f.cost ? COST : 0, dir = r.side.toLowerCase() === "buy" ? 1 : -1, q = qAt(r.q, e, dir, lot, c), day = tradingDayOf(t0), rest = (r.map0 - c) * lot + q.rest, v = rest + (q.made ?? 0), qx = r.q.m * 60000, other = q.made != null && r.q.day !== day;
      const o = { r, play: r.play, tf: r.tf, dir, t0, day, lot, won: v > 0, tier: p.tier.get(keyOf(r)) ?? "" }, inP = (ms: number) => ms >= from && ms < to;
      if (byExit && (q.made == null || other)) {
        if (inP(x)) out.push({ ...o, x, lot: lot - q.l, v: rest, whole: lot });
        if (other && inP(qx)) out.push({ ...o, x: qx, lot: q.l, v: q.made!, day: r.q.day, q: true, whole: lot });
      } else { const xAll = q.made == null ? x : Math.max(x, qx); if (inP(byExit ? xAll : t0)) out.push({ ...o, x: xAll, v, ...(other ? { qd: { day: r.q.day, v: q.made! } } : {}) }); }
      continue;
    }
    if (!(at >= from && at < to)) continue;
    const lot = f.oneLot ? p.one : p.lotOf(r); if (!(lot > 0)) continue;
    const v = (v1 - (f.cost ? COST : 0)) * lot;
    out.push({ r, play: r.play, tf: r.tf, dir: r.side.toLowerCase() === "buy" ? 1 : -1, t0, x, day: tradingDayOf(t0), lot, v, won: v > 0, tier: p.tier.get(keyOf(r)) ?? "" });
  }
  return out.sort((a, b) => a.x - b.x);
}

// the trading day now (17:00 New York) and its start
export const todayStart = (now = Date.now()) => tradingDayStart(tradingDayOf(now));

// the open book of a product: the engine's book with the product's lot (one lot when chosen)
// (a Golden Signals / Harvest row is in the product already, so every row of it counts; a Golden Grid row when taken with the rules)
export const openOf = (p: Prod, f: Filters, live: LiveBar[]): OpenBook => {
  const ff = p.tier.size > 0 ? { ...f, which: "paper" as const } : f;
  // a closed trade leaves today's open line at the exit chosen (Golden Map: its Golden Map exit minute), as in Closed today (21 Dec)
  // 24 Dec: under the Golden Map exit a trade whose Golden Map exit still runs (mo) stays open (Infinity)
  return p.g.book(p.rows.filter((r) => rowOk(r, ff)), live, f.oneLot ? () => p.one : p.lotOf, () => true, (r) => (f.exit === "map" && r.mo ? Infinity : Math.floor(exitMs(p, r, f.exit) / 60000)), f.exit === "map", (r) => (f.exit === "map" ? p.kp?.get(keyOf(r)) : undefined));
};
export const sumOf = (b: BookSum) => b.t;
export const entryNum = (r: Row) => num(r.entry);
export const sideOf = (dir: number) => (dir === 1 ? "buy" : "sell");

// ---- Part 2: the standard stat block (the same columns in every table) ----
export type Stat = { n: number; days: number; wins: number; losses: number; winRate: number; total: number; perTrade: number; perLot: number; avgWin: number; avgLoss: number;
  pf: number | null; biggestLoss: number; dd: number; ddFrom: number; ddTo: number; worstDay: { day: string; usd: number } | null; lowDay: { day: string; usd: number } | null;
  losingDays: number; weeks: number; losingWeeks: number; share: number | null; lots: number; fees: number; t1Hit: number | null; avgMin: number; byDay: Map<string, number>; byWeek: Map<string, number> };
export function statOf(ts: CT[], grand: number | null = null, cost = true): Stat {
  const byDay = new Map<string, number>(), byWeek = new Map<string, number>();
  let total = 0, lotsN = 0, w = 0, l = 0, wSum = 0, lSum = 0, big = 0, mins = 0, t1n = 0, t1h = 0;
  for (const t of ts) {
    if (t.q) { total += t.v; lotsN += t.lot; byDay.set(t.day, (byDay.get(t.day) ?? 0) + t.v); const k = tradingWeekOf(t.day); byWeek.set(k, (byWeek.get(k) ?? 0) + t.v); continue; }
    total += t.v; lotsN += t.lot; mins += Math.max(0, t.x - t.t0) / 60000;
    if (t.v > 0) { w++; wSum += t.v; } else if (t.v < 0) { l++; lSum += t.v; if (t.v < big) big = t.v; }
    byDay.set(t.day, (byDay.get(t.day) ?? 0) + t.v - (t.qd?.v ?? 0)); if (t.qd) byDay.set(t.qd.day, (byDay.get(t.qd.day) ?? 0) + t.qd.v);
    const k = tradingWeekOf(t.day); byWeek.set(k, (byWeek.get(k) ?? 0) + t.v);
    const t1 = t.r.xp?.t1; if (t1 && t1.px != null) { t1n++; if (t1.hit) t1h++; }
  }
  // closed drawdown in the order the trades closed
  let cum = 0, pk = 0, pkT = ts[0]?.x ?? 0, dd = 0, ddFrom = 0, ddTo = 0;
  for (const t of [...ts].sort((a, b) => a.x - b.x)) { cum += t.v; if (cum > pk) { pk = cum; pkT = t.x; } if (cum - pk < dd) { dd = cum - pk; ddFrom = pkT; ddTo = t.x; } }
  const ds = [...byDay.entries()].sort((a, b) => a[1] - b[1]);
  const n = ts.reduce((a, t) => a + (t.q ? 0 : 1), 0);
  return { n, days: byDay.size, wins: w, losses: l, winRate: n ? w / n : 0, total, perTrade: n ? total / n : 0, perLot: lotsN ? total / lotsN : 0,
    avgWin: w ? wSum / w : 0, avgLoss: l ? lSum / l : 0, pf: lSum < 0 ? wSum / -lSum : null, biggestLoss: big, dd, ddFrom, ddTo,
    worstDay: ds.length && ds[0][1] < 0 ? { day: ds[0][0], usd: ds[0][1] } : null, lowDay: ds.length ? { day: ds[0][0], usd: ds[0][1] } : null,
    losingDays: ds.filter((x) => x[1] < 0).length, weeks: byWeek.size, losingWeeks: [...byWeek.values()].filter((v) => v < 0).length,
    share: grand ? total / grand : null, lots: lotsN, fees: cost ? COST * lotsN : 0, t1Hit: t1n ? t1h / t1n : null, avgMin: n ? mins / n : 0, byDay, byWeek };
}
export const FEW = 30;   // 18 Dec, Part 0.5: under 30 trades = "few trades"

// the name of the flat lot of the "one lot" view of a product (Golden Grid: 0.1 lot)
export const oneName = (product: Product) => (product === "grid" ? `${ONE_LOT} lot` : "1 lot");

// ---- Golden Breakout (24 Dec note): the breakouts of /api/day-ranges "bo" with the Golden Grid point from the taken Golden Grid
// trades (Golden Grid as it runs, all four plays). Each taken breakout is a row of the product (play 4, chart = its level), at
// $500 at the first stop (lot = 500 / (100 x distance), rounded down to 0.01, at least 0.01), its own exit under every exit choice
// (stop or 16:45); open until its exit. bo = every breakout, also the ones not taken, for the rows table.
export const gridTakenOf = (g: G): [number, number][] => g.all.filter((r) => r.rl?.inR && Number.isFinite(Date.parse(r.rl.t0))).map((r) => [Math.floor(Date.parse(r.rl!.t0) / 1000), r.side.toLowerCase() === "buy" ? 1 : -1]);
export const BO_TF = ["Day", "NY", "4H"];
export const boRowOf = (b: BoRow): Row => {
  // g = the result at one lot before the cost (as every row's map / pl), the same under every exit; times "Closed" = its exit
  const iso = new Date(b.t * 1000).toISOString(), g = b.xp == null || b.e == null ? null : (b.xp - b.e) * b.s * 100, v1 = g == null ? null : g - BO_COST;
  return { ...BLANK, key: b.key, tk: b.key, play: 4, tf: BO_TF[b.lv], side: b.s === 1 ? "Buy" : "Sell", t: iso, res: v1 == null ? "open" : v1 > 0 ? "win" : v1 < 0 ? "loss" : "be", usd: v1, map: g,
    times: b.x == null ? [] : [["Closed", new Date(b.x * 1000).toISOString()]],
    entry: b.e == null ? "" : String(b.e), stop: (b.x == null ? b.sn : b.st).toFixed(2), exit: b.x == null ? "" : b.xw === "end" ? "16:45" : "Stop", other: [], move: "", tps: [],
    tLabel: "Entry", details: [`${BO_LEVELS[b.lv]} level ${b.lo.toFixed(2)}-${b.up.toFixed(2)}`, `points ${b.pts} (marks ${b.pts - b.gp}, Golden Grid ${b.gp >= 0 ? "+" : ""}${b.gp})`],
    rl: { lh: true, inS: true, inR: true, raw: true, pl: g, marks: [], t0: iso, sk: g, sp: g, gd: g, k: null } } as Row;
};
function breakoutProd(data: GoldenData, grid: G): Prod {
  const all = data.bo?.length ? boRows(data.bo, data.gb ?? data.gt ?? gridTakenOf(grid), data.bk ?? null) : [];
  const rows: Row[] = [], lot = new Map<string, number>(), tier = new Map<string, string>(), mapNet = new Map<string, number>(), mapX = new Map<string, number>();
  for (const b of all) {
    if (!b.taken || b.dist == null) continue;
    const r = boRowOf(b); rows.push(r); lot.set(b.key, boLot(BO_RISK, b.dist)); tier.set(b.key, BO_LEVELS[b.lv]);
    if (r.map != null) { mapNet.set(b.key, r.map - BO_COST); mapX.set(b.key, b.x! * 1000); }
  }
  // every exit choice is the breakout's own exit; open trades have none yet
  const g = { ...grid, exVal: (r: Row) => { const v = mapNet.get(keyOf(r)); return v == null ? null : v + COST; }, exMs: (r: Row) => mapX.get(keyOf(r)) ?? Infinity } as unknown as G;
  const acct = all.map((b) => boPT(b, BO_RISK)).filter((t): t is PTrade => !!t);
  return { rows, lotOf: (r) => lot.get(keyOf(r)) ?? 0, one: 1, tier, g, mapNet, mapX, acct, rowOf: new Map(rows.map((r) => [keyOf(r), r])), bo: all,
    note: "every Golden Breakout taken with the rules, at $500 at the first stop (lot = 500 / (100 x distance), rounded down to 0.01), its own exit (stop or 16:45)" };
}
