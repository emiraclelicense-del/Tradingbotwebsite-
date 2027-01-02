// 30 Dec (team note, point 3): the figures written on every card, part and switch of the short board. "If on" / "if off" = the product with only
// this one card or part another way, worked out from the start of the period both times, at the lots of its account card (the Ladder line,
// with the 7% side limit and the account stop): a trade skipped changes the lots, the Side stop, the locks and the limit of the later ones.
// Worked out on the server outside the website's process (scripts/switch-snap.ts, every few minutes); the pages and the connector read
// what it wrote (/api/switch-stats). Two periods: today and since 26 October; the years before come from a file (past.ts).
import { computeGolden, GRID_SW, type GoldenData } from "../golden-demos/engine";
import { acctLine, GRID_SPEC, gridPlan, HV_SPEC, SG_SPEC } from "../golden-demos/acct-lines";
import { dayMoney, boOpens, Q_FORMS, quarterRun, withQ } from "../golden-demos/quarter";
import { sizeTrades, type PTrade } from "../golden-demos/planner";
import { qOnNow, qzOf } from "../golden-demos/quarter-switch";
import { planSourcesWith, rwsOn } from "../golden-signals/report";
import { hvSw } from "../golden-harvest/harvest";
import { harvestProd, signalsProd, startOf, type G } from "../dashboard/model";
import { recentRows } from "../dashboard/demo-feed";
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { nowSw, type SwProduct } from "../golden-demos/switch-log";
import { shortBoard, setText, type CardNow, type PartNow, type Set1 } from "./short";
import type { Side, StatDay, StatPer, StatTrade } from "./stat-file";

export const STAT_FROM = "2026-10-26";
const ALL = { days: "all" as const, dFrom: "", dTo: "", tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false, loading: false, lp: null };
const SPEC = { grid: GRID_SPEC, harvest: HV_SPEC, signals: SG_SPEC };

/** the trades of a product at the lots of its plan (closed, and the open ones without a result), its switches as they are now for every trade, `ov` another way */
const gridRun = (data: GoldenData, { quarter, ...sw }: Set1) => computeGolden(data, { ...ALL, ...nowSw("grid", data.swl, GRID_SW), ...sw, qz: quarter ?? qOnNow(data) ? qzOf(data, "const") : null } as Parameters<typeof computeGolden>[1]);
/** the highest day result of every closed trading day with the switches of now (the Day guard's usual top on the pages' copies of the last days) */
export const dayTopsNow = (data: GoldenData) => gridRun(data, {}).quarter?.tops;
export function planTrades(p: SwProduct, data: GoldenData, ov: Set1): PTrade[] {
  const { quarter, ...sw } = ov;
  if (p === "grid") { const g = gridRun(data, ov); return gridPlan(g, data); }
  // (Wait for the retracement as it is now for every signal, also those of the days before it came)
  if (p === "signals") { const x = signalsProd(planSourcesWith(data, { rws: rwsOn(data, Infinity), ...sw }), null as unknown as G); return [...(x.acctNoTests ?? []), ...(x.acctOpen ?? [])]; }
  const x = harvestProd(data, { ...hvSw(data, sw), tl: null }), P = x.acct ?? [];
  const Q = quarter === true ? withQ(P, quarterRun(sizeTrades(P, 1, HV_SPEC.acct, "none", true).T, data.four, data.d1, boOpens(data), Q_FORMS[0], (t) => (x.tier.get(t.key) ?? "Grid") === "Grid")) : P;
  return [...Q, ...(x.acctOpen ?? [])];
}

// f (2 Jan 2027) = what the lot cards and the Room rule made of the lot in the plan (lot-cards.ts, room.ts)
export type Line = { T: Map<string, { v: number; lot: number; run: boolean; f: number }>; P: Map<string, PTrade>; day: Map<string, number>; side: Side };
const idOf = (t: PTrade) => `${t.key}|${t.s0}`;
export function lineOf(p: SwProduct, P: PTrade[], data: GoldenData, from: number, to: number): Line {
  const X = P.filter((t) => t.s0 * 60000 >= from && t.s0 * 60000 < to), day = new Map<string, number>(), T: Line["T"] = new Map();
  if (!X.length) return { T, P: new Map(), day, side: { usd: 0, losing: 0, fall: 0, n: 0 } };
  const L = acctLine(X, { ...SPEC[p], start: startOf(data, p, from, to) }, "ladder", data.four);
  for (const t of L.T) { T.set(idOf(t), { v: t.v, lot: t.lotS, run: !!t.run, f: (t.ls?.all ?? 1) * (t.rmS ? t.rmS.f * (t.rm?.sz ?? 1) : 1) * (t.bc != null && t.lot > t.bc ? t.bc / t.lot : 1) }); if (!t.run) for (const [d, v] of dayMoney(t)) day.set(d, (day.get(d) ?? 0) + v); }
  return { T, P: new Map(X.map((t) => [idOf(t), t])), day, side: { usd: L.profit, losing: L.losingDays, fall: L.eq.peak.usd, n: [...T.values()].filter((t) => !t.run).length } };
}
const r2 = (v: number) => Math.round(v * 100) / 100;
/** a = the line with it on, b = with it off. A trade counts when the switch itself touched it: it stands on one side only, or its lot in the plan or its result differs.
 *  (a lot that only moved with the account's Ladder step does not count; that money is `rest`) */
export function compare(a: Line, b: Line): StatPer {
  const D = new Map<string, StatTrade[]>(), put = (t: PTrade, x: StatTrade) => { const l = D.get(t.day); if (l) l.push(x); else D.set(t.day, [x]); };
  const of = (t: PTrade, what: StatTrade["what"], k: string): StatTrade => { const x = a.T.get(k), y = b.T.get(k); return { t: t.s0, play: t.play, tf: t.key.split("|")[2] ?? "", dir: t.dir, what, on: x && !x.run ? r2(x.v) : null, off: y && !y.run ? r2(y.v) : null, lotOn: x?.lot ?? 0, lotOff: y?.lot ?? 0 }; };
  for (const [k, t] of a.P) { const o = b.P.get(k), x = a.T.has(k), y = b.T.has(k);
    if (!x && !y) continue;
    if (!o || (x && !y)) put(t, of(t, "taken", k));
    else if (!x && y) put(t, of(t, "skipped", k));
    else if (Math.abs(o.lot * (b.T.get(k)?.f ?? 1) - t.lot * (a.T.get(k)?.f ?? 1)) > 1e-9 || Math.abs(o.v1 - t.v1) >= 0.5 || (o.qo?.px ?? 0) !== (t.qo?.px ?? 0) || (o.kp?.m ?? 0) !== (t.kp?.m ?? 0)) put(t, of(t, "changed", k)); }
  for (const [k, t] of b.P) if (!a.P.has(k) && b.T.has(k)) put(t, of(t, "skipped", k));
  let helped = 0, hurt = 0, skipped = 0, taken = 0, changed = 0, won = 0, sum = 0;
  const days = [...D].sort((x, y) => y[0].localeCompare(x[0])).map(([day, trades]): StatDay => {
    const on = a.day.get(day) ?? 0, off = b.day.get(day) ?? 0; sum += on - off; if (on - off > 0.5) helped++; else if (on - off < -0.5) hurt++;
    for (const t of trades) { if (t.what === "skipped") skipped++; else if (t.what === "taken") taken++; else changed++; if (((t.what === "taken" ? t.on : t.off) ?? 0) > 0) won++; }
    return { day, on: r2(on), off: r2(off), trades: trades.sort((x, y) => x.t - y.t) };
  });
  const S = (s: Side): Side => ({ usd: r2(s.usd), losing: s.losing, fall: r2(s.fall), n: s.n });
  return { row: { on: S(a.side), off: S(b.side), days: days.length, helped, hurt, skipped, taken, changed, won, rest: r2(a.side.usd - b.side.usd - sum) }, days };
}

/** every card, part and switched-off switch of a product with the set that turns it the other way (card = all its parts together) */
export type Item = { k: string; now: boolean; set: Set1; id: string };
export function itemsOf(b: { cards: CardNow[]; off: PartNow[] }): Item[] {
  const it = (k: string, now: boolean, set: Set1): Item => ({ k, now, set, id: setText(set) }), out: Item[] = [];
  const part = (x: PartNow) => it(`p:${x.k}`, x.now, x.now ? x.off : x.on);
  for (const c of b.cards) { out.push(it(`c:${c.k}`, c.now, Object.assign({}, ...c.parts.filter((x) => !c.now || x.now).map((x) => (c.now ? x.off : x.on))))); if (c.parts.length > 1) out.push(...c.parts.map(part)); }
  return [...out, ...b.off.map(part)];
}
export const boardOf = (p: SwProduct, data: Pick<GoldenData, "swl" | "qsw">) => shortBoard(p, data.swl, data.qsw);
/** the rows of the last days, the older trades of a run kept from before: day = the first trading day worked out again */
export const recentTrades = (p: SwProduct, data: GoldenData, set: Set1, day: string) => planTrades(p, recentRows(data, day), set).filter((t) => t.s0 * 60000 >= tradingDayStart(day));
export const todayOf = (now = Date.now()) => tradingDayOf(now);
