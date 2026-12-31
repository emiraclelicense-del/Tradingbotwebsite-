// Golden Compass (31 Dec, team note): the zones of the four strategies, what was really traded and the account on the way, worked out from
// the site's own products (the engine's rows, the Golden Signals sources, Golden Harvest's lot plan, the breakouts). Run by the server
// program scripts/compass-snap.ts, outside the website's process; nothing here changes a trade, a rule or a switch.
//   zones        every day with the switches of now, as the pages; on Golden Grid the Side stop counts as off on every day
//   really traded  each trade with the switches of its own minute (asBooked)
import { COST, reasonOf, tfLabel, type GoldenData, type Row } from "../golden-demos/engine";
import { equityOf, ptOf, sizeTrades, type PTrade } from "../golden-demos/planner";
import { hvPicks, hvSw, type HvG } from "../golden-harvest/harvest";
import { m15On, planSources } from "../golden-signals/report";
import { m15Held } from "../golden-signals/signals";
import { BO_RISK, gridOf, harvestProd, productOf, signalsProd, type G, type Prod } from "../dashboard/model";
import { BO_COST, boLot, type BoRow } from "../golden-breakout/breakout";
import { tradingDayOf } from "../trading-day";
import { spanOf } from "./period";
import { CHARTS, FIRST, PLAYS, type Booked, type CP, type Falls, type ZRow, type Zones } from "./shape";

type SwL = NonNullable<GoldenData["swl"]>;
const keyOf = (r: Row) => r.tk ?? r.key;
const r2 = (v: number) => Math.round(v * 100) / 100, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** the data without the Side stop's own changes: with ss = false on top the switch is off on every day, booked or not */
export const noSideStop = (d: GoldenData): GoldenData => ({ ...d, swl: ((d.swl ?? []) as SwL).filter((c) => c.k !== "ss") });

export class ZoneList {
  z: Zones; private at = new Map<string, number>();
  constructor(p: CP, private from = FIRST) { this.z = { p, reasons: [], days: {} }; }
  private reason(t: string) { let i = this.at.get(t); if (i == null) { i = this.z.reasons.length; this.z.reasons.push(t); this.at.set(t, i); } return i; }
  put(ms: number, play: number, dir: number, chart: number, st: 0 | 1 | 2, usd: number | null, lot: number, why: string, part = -1, real = false) {
    const day = tradingDayOf(ms); if (day < this.from || !Number.isFinite(ms)) return;
    const row: ZRow = [Math.floor(ms / 60000), play, dir, chart, st, usd == null ? null : r4(usd), r2(lot), st === 1 ? -1 : this.reason(why), part]; if (real) row.push(1);
    (this.z.days[day] ??= []).push(row);
  }
  done() { for (const l of Object.values(this.z.days)) l.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[3] - b[3] || a[2] - b[2]); return this.z; }
}
const chartOf = (r: Row) => CHARTS.indexOf(tfLabel(r.tf)), dirOf = (r: Row) => (r.side.toLowerCase() === "buy" ? 1 : -1), t0Of = (r: Row) => Date.parse(r.rl?.t0 ?? "");
/** the result per lot of a row before the cost: its Golden Map, else the selected exit */
const valueOf = (r: Row) => r.map ?? r.sel ?? null;
/** the same of a taken trade: none while it runs, also when the script has closed it and the Golden Map exit has not (as the page counts open trades) */
const takenOf = (r: Row) => (r.mo || r.rl?.pl == null ? null : valueOf(r));

/** Golden Grid: one row = one zone; taken = with the rules, skipped = every other row */
export function gridZones(g: G, from = FIRST): Zones {
  const L = new ZoneList("grid", from);
  for (const r of g.shown) {
    if (!r.rl) continue; const v = r.rl.inR ? takenOf(r) : valueOf(r), lot = g.lotOf(r), st = r.rl.inR ? 1 : r.res === "notraded" ? 0 : 2;
    L.put(t0Of(r), r.play, dirOf(r), chartOf(r), st, v == null ? null : (v - COST) * lot, lot, st === 1 ? "" : reasonOf(r) ?? "");
  }
  return L.done();
}
/** a product's own trades: the result at one lot after the cost */
const netOf = (p: Prod, r: Row) => p.mapNet?.get(keyOf(r)) ?? (r.map == null ? null : r.map - COST);
/** Golden Signals: taken = sent, at its tier lot; skipped = held back (the M15 filter, or Wait for the retracement), with its own exit */
export function signalZones(data: GoldenData, p: Prod, from = FIRST): Zones {
  const L = new ZoneList("signals", from), T: Record<string, number> = { Top: 1, Core: 2, Wide: 3 }, sent = new Set<string>();
  for (const r of p.rows) { const k = keyOf(r), v = netOf(p, r), lot = p.lotOf(r); sent.add(k); L.put(t0Of(r), r.play, dirOf(r), chartOf(r), 1, v == null ? null : v * lot, lot, "", T[p.tier.get(k) ?? ""] ?? 3); }
  // (every signal before the two filters, src.wide; the M15 filter comes first)
  for (const { s, r } of planSources(data).wide) { const k = keyOf(r); if (sent.has(k)) continue; sent.add(k); L.put(t0Of(r), r.play, dirOf(r), chartOf(r), 2, s.mapTierNet ?? null, s.tierLot, m15Held(s) && m15On(data, s.min) ? "M15 against" : "Wait for the retracement", T[s.tier] ?? 3); }
  return L.done();
}
const HP: Record<string, number> = { Grid: 0, Top: 1, Core: 2, Wide: 3, Test: 4, Breakout: 5 };
/** Golden Harvest: taken = every trade of its page at its own lot; skipped = the other Golden Grid zones, at the lot its plan would have
 *  given them, with its own exit and reason (its run of the same rows) */
export function harvestZones(data: GoldenData, p: Prod, from = FIRST): Zones {
  const L = new ZoneList("harvest", from), done = new Set<string>(), g = p.g as unknown as HvG, sw = hvSw(data);
  for (const r of p.rows) {
    const k = keyOf(r), v = netOf(p, r), lot = p.lotOf(r), bo = r.play === 4; done.add(k);
    L.put(t0Of(r), bo ? PLAYS.indexOf("Breakout") : r.play, dirOf(r), bo ? CHARTS.indexOf("Breakout") : chartOf(r), 1, v == null ? null : v * lot, lot, "", HP[p.tier.get(k) ?? "Grid"] ?? 0);
  }
  const rest = g.all.filter((r) => r.rl && !done.has(keyOf(r)));
  // the plan's own lot for each of them: the plan run as if they were taken (the signals and tests that it leaves out are not put in their place)
  const src = planSources(data), as = rest.map((r) => ({ ...r, rl: { ...r.rl!, inR: true } }) as Row), picks = hvPicks({ ...g, recRows: () => as } as HvG, { ...src, wide: [], tests: [] }, sw);
  for (const r of rest) {
    const v = valueOf(r), lot = Math.max(0.01, Math.floor((picks.get(keyOf(r))?.lot ?? 0) * 100 + 1e-9) / 100), st = r.res === "notraded" && !r.rl!.inR ? 0 : 2;
    L.put(t0Of(r), r.play, dirOf(r), chartOf(r), st, v == null ? null : (v - COST) * lot, lot, r.rl!.inR ? "Harvest" : reasonOf(r) ?? "");
  }
  return L.done();
}
/** Golden Breakout: every breakout; the lot for $500 at the stop, its own exit; its points in place of the chart */
export function breakoutZones(rows: BoRow[], from = FIRST): Zones {
  const L = new ZoneList("breakout", from);
  for (const b of rows) { const lot = b.dist ? boLot(BO_RISK, b.dist) : 0, v = b.xp == null || b.e == null ? null : ((b.xp - b.e) * b.s * 100 - BO_COST) * lot; L.put(b.t * 1000, 4 + b.lv, b.s, b.pts, b.taken ? 1 : 2, v, lot, b.why); }
  return L.done();
}

type Traded = { booked: Booked; T: PTrade[] };
/** the closed and open trades of a product as booked: per trading day of the entry, and as trades for the equity */
function tradedOf(rows: Row[], lotOf: (r: Row) => number, net: (r: Row) => number | null, from = FIRST): Traded {
  const booked: Booked = {}, T: PTrade[] = [];
  for (const r of rows) {
    const ms = t0Of(r), day = Number.isFinite(ms) ? tradingDayOf(ms) : ""; if (!day || day < from) continue;
    const o = (booked[day] ??= [0, 0, 0, 0]), v = net(r), lot = lotOf(r); o[0]++; if (v == null) continue;
    const u = v * lot; o[u > 0 ? 1 : 2]++; o[3] += u;
    if (r.rl?.pl != null) { const t = ptOf(r, lot, r.map0 != null && r.q ? r.map0 - COST : v); if (t) T.push(t); }
  }
  for (const o of Object.values(booked)) o[3] = r4(o[3]);
  return { booked, T };
}
/** the two figures of the Golden Grid page for a period: the deepest point under the best closed balance and the fall from the highest to the lowest
 *  point, open trades at the worst price inside each minute */
export function fallsOf(T: PTrade[], four: GoldenData["four"], keys: string[]): Falls {
  const out: Falls = {};
  for (const k of keys) {
    const [a, b] = spanOf(k), X = T.filter((t) => t.day >= a && t.day <= b), q = X.length ? equityOf(sizeTrades(X, 1, 0, "none").T, four) : null, m = (t: string) => (t ? Math.floor(Date.parse(t) / 60000) : 0);
    out[k] = !q ? [0, 0, 0, 0] : !q.priced ? [null, 0, null, 0] : [r2(Math.min(0, q.belowIn.usd)), m(q.belowIn.t), r2(Math.min(0, q.peakIn.usd)), m(q.peakIn.t)];
  }
  return out;
}

export type Built = { zones: Zones; booked: Booked; T: PTrade[] };
/** one strategy from the rows given: its zones since `from`, and what was really traded since then. B = the same data as booked (one object for
 *  all four, so that the signals are worked out once) */
export const asBookedData = (data: GoldenData): GoldenData => ({ ...data, asBooked: true });
export function buildOne(p: CP, data: GoldenData, B: GoldenData, from = FIRST, clear: () => void = () => {}): Built {
  if (p === "grid") {
    const z = gridZones(gridOf(noSideStop(data), false, { ss: false }), from); clear();
    const g = gridOf(B, false, {}), t = tradedOf(g.shown.filter((r) => r.rl?.inR), g.lotOf, (r) => { const v = takenOf(r); return v == null ? null : v - COST; }, from); clear();
    return { zones: z, ...t };
  }
  if (p === "breakout") {
    const P = productOf("breakout", data, null as unknown as G, false);
    return { zones: breakoutZones(P.bo ?? [], from), ...tradedOf(P.rows, P.lotOf, (r) => netOf(P, r), from) };
  }
  const make = (d: GoldenData) => (p === "signals" ? signalsProd(planSources(d), null as unknown as G) : harvestProd(d, hvSw(d)));
  const P = make(data), z = p === "signals" ? signalZones(data, P, from) : harvestZones(data, P, from); clear();
  const Q = make(B), t = tradedOf(Q.rows, Q.lotOf, (r) => netOf(Q, r), from); clear();
  return { zones: z, ...t };
}
