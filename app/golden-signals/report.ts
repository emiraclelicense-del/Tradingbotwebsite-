// Golden Signals report: the lists, the confirmed groups, the Wide tier lot and Golden Gate itself, with the figures of
// the team's note v9 item 2, for one period. Shared by the Golden Signals page and the website connector (/api/mcp).

import { computeGolden, COST, GRID_SW, gridSw, type GoldenData, type GoldenFilters, type Row } from "../golden-demos/engine";
import { swOf, tlAt, withSw, type SwData } from "../golden-demos/switch-log";
import { retraceAt } from "../golden-demos/retrace";
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { boRows, gridTaken, type BoRow } from "../golden-breakout/breakout";
import { buildReclaimLine, buildSignals, buildTests, concurrency, dayOf, figures, listOf, m15Held, periodOf, LISTS, M15_DEFAULT, M15_TESTS, SECTIONS, TESTS, TIER_LOTS_DEFAULT, type M15Set, type ListName, type Section, type Signal, type TestName, type Trade } from "./signals";

// the team's check period: 1 Nov 22:00 to 11 Dec 22:00 UTC (30 trading days, 6 weeks)
export const CHECK_FROM = Date.parse("2026-11-01T22:00:00Z");
export const CHECK_TO = Date.parse("2026-12-11T22:00:00Z");

export const ALL_FILTERS = { days: "all" as const, dFrom: "", dTo: "", tf: [], session: "all" as const, side: "all" as const, res: "all" as const, strat: -1, demo: false, loading: false,
  // 17 Dec: the four switches reach Golden Signals only in step 2 (21 Dec, after the 18 Dec test) - off here until then
  s1: false, s2: false, s3: false, s4: false, s5a: false, s5b: false, s6a: false, s6b: false,
  // 18 Dec v4 item 9: the new switches (Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound 3-zone target),
  // the Give-back lock and the Bounce 24-hour lot do not act on the signals (they are on by default in the engine, so off here)
  dtp: false, bba: false, nyr: false, a1s: false, gbl: false, b24: false, t4r: false, v1s: false, n1: false, q1: false,
  // 22 Dec evening, item 3: the wider second close (item 1) reaches the signals only on paper for now (the old scope stays)
  scT: "t4" as const, rt: false,
  // 22 Dec evening, item 4: a trade W skips is not taken anywhere (Golden Grid, Golden Harvest and the signals)
  wsw: true,
  // 30 Dec (team note): the quiet-day lines Q1c, Q1d and Q1e off (new signals from SW30_LIVE, switch-log.ts)
  qc: false, qd: false, qe: false,
  // 31 Dec (team note): Wait for the retracement on the Top, Core and Wide signals (rwsHeld below; the engine does not know this switch, so
  // no count, no double and no test changes)
  rws: true,
  // the rest as the engine reads them when they are not named (written out: the switch cards need every position)
  v1: true, sw: true, c1: false, s6c: true, qa: true, qa4: true, qb: true, sc: true, sc15: true, scF: false, bt: true, btL: true, rtc: false, na11: false, nyl: false, md: false, gm: false };
// the same with the changes made on the page (asBooked: each change from its minute on)
const sigSw = (d: GoldenData, ov: object = {}) => swOf("signals", d, ALL_FILTERS, ov) as unknown as GoldenFilters;
// 31 Dec (team note): the signal's entry minute and side fall under Wait for the retracement (its form of now, for every minute), and
// whether that switch is on for the signals at a minute. A signal held back is left out after the lists are made: none comes in its place
type AtMin = { min: number; side: string };
const inRetrace = (data: GoldenData, s: AtMin) => retraceAt(data.four?.rw, s.min * 60000, s.side === "sell" ? -1 : 1, true) === true;
export const rwsOn = (data: SwData, min: number) => { const b = swOf("signals", data, ALL_FILTERS), l = b.tl?.rws; return l && Number.isFinite(min) ? tlAt(l, min * 60000) : b.rws; };
/** a test for many signals: true = held back; on = that position for every signal (a what-if) */
const rwsHeld = (data: GoldenData, on?: boolean) => { const b = swOf("signals", data, ALL_FILTERS), l = b.tl?.rws; return (s: AtMin) => (on ?? (l ? tlAt(l, s.min * 60000) : b.rws)) && inRetrace(data, s); };
// 31 Dec: what does not act here (NOT_ON_SIGNALS) counts for every trade, also when Golden Grid's own switch is turned to the same position
// (Side stop off on Golden Grid: its history before that minute would have acted here)
const recSw = (d: GoldenData) => { const g = withSw(gridSw(d), NOT_ON_SIGNALS), s = sigSw(d), Q = ["qc", "qd", "qe"] as const, tl = Object.fromEntries([...Object.entries(g.tl ?? {}).filter(([k]) => !(Q as readonly string[]).includes(k)), ...Object.entries(s.tl ?? {}).filter(([k]) => (Q as readonly string[]).includes(k))]);
  return { ...ALL_FILTERS, ...g, qc: s.qc, qd: s.qd, qe: s.qe, tl: Object.keys(tl).length ? tl : null } as unknown as GoldenFilters; };
// the same with items 2, 4, 5 and 6 of the team's 18 Dec v4 note on (Golden Harvest's Golden Grid trades; the signals' paper lines)
const NEW_SW = { dtp: true, bba: true, nyr: true, a1s: true };

// Golden Harvest lots (demo account 7, DEMO V1): every Golden Gate trade 0.05; signals Top 0.5, Core 0.2, Wide 0.1; each test 0.1
export const HARVEST_LOTS = { gate: 0.05, top: 0.5, core: 0.2, wide: 0.1, test: 0.1 };
// 22 Dec item 15: the Reclaim M5-M6 list at 0.2 on Golden Harvest; the other tests 0.1 x the zone-size lot
const hvTestLot = (name: TestName, zl: number) => (name === "Reclaim M5-M6" ? 0.2 : HARVEST_LOTS.test * zl);

// every row of the four plays (no page filter), from the Golden Gate Updated engine
export function goldenRows(data: GoldenData, filters: GoldenFilters = sigSw(data)): Row[] {
  const g = computeGolden(data, filters);
  return [0, 1, 2, 3].flatMap((i) => g.rowsBy(i, () => true));
}

// 23 Dec Community view (the team's note): a signal of the view, Top or the Reclaim M5-M6 line, at one lot and at its tier lot
export type ViewLine = "Top" | "Reclaim M5-M6";
export type ViewSig = Trade & { line: ViewLine; label: string; double: boolean; net: number | null; mapNet: number | null; lot: number; lotNet: number | null; mapLotNet: number | null };
const viewOf = (t: Trade & { double?: boolean }, line: ViewLine, lot: number): ViewSig => { const net = t.pl == null ? null : t.pl - COST, mapNet = t.mapPl == null ? null : t.mapPl - COST, double = !!t.double;
  return { ...t, line, double, label: line === "Top" ? (double ? "Top · Confirmed" : "Top") : line, net, mapNet, lot, lotNet: net == null ? null : net * lot, mapLotNet: mapNet == null ? null : mapNet * lot }; };
// the view's hours in UTC minutes of the day: 10:00-17:59 PKT = 05:00-12:59 UTC (PKT = UTC + 5)
export const VIEW_HOURS = { from: 300, to: 780 };
const umOf = (m: number) => ((m % 1440) + 1440) % 1440;

// fig = Run (the play's own exit), mapFig = the Golden Map exit of the same signals (16 Dec), one lot after cost
type ListPart = { signals: Signal[]; fig: ReturnType<typeof figures>; mapFig: ReturnType<typeof figures> };

// m15 = 23 Dec "Signals M15 filter": on (default) for the Wide-tier signals; the Reclaim New York and Break M5 tests on paper
// unless ticked. A held-back signal is only left out; Golden Harvest keeps every signal (unchanged)
// plan (24 Dec, compounding option): an account line's lots (Fixed / Ladder / Weekly of the Golden Signals account card) - every
// signal and test at its lot on that line in place of its tier / test lot; the ones the line does not place are left out (the
// one-lot figures stay one lot)
export function signalsReport(data: GoldenData, fromMs: number, toMs: number, lots = TIER_LOTS_DEFAULT, m15In: M15Set | null = null, plan: { lot: Map<string, number> } | null = null) {
  // null = the filter as it stood at each signal's minute (its switch on the board); given = that setting for every signal
  const m15: M15Set = m15In ?? { ...M15_DEFAULT, wide: m15On(data, Infinity) };
  const rows = goldenRows(data);
  const br = rows.filter((r) => r.play === 0 || r.play === 2);
  const onPlan = <T extends { key: string; net: number | null; mapNet: number | null }>(xs: T[], set: (x: T, L: number) => T) => (plan ? xs.flatMap((x) => { const L = plan.lot.get(x.key); return L == null ? [] : [set(x, L)]; }) : xs);
  const sigL = (x: Signal, L: number): Signal => ({ ...x, tierLot: L, tierNet: x.net == null ? null : x.net * L, mapTierNet: x.mapNet == null ? null : x.mapNet * L });
  const signals = onPlan(buildSignals(br, lots).signals, sigL);
  const inP = (s: { min: number }) => s.min * 60000 >= fromMs && s.min * 60000 < toMs;
  const held = rwsHeld(data), sent = (s: AtMin) => inP(s) && !held(s);   // 31 Dec: without the ones Wait for the retracement holds back
  const keepW = (s: Signal) => !((m15In ? m15.wide : m15On(data, s.min)) && m15Held(s));
  const shownAll = signals.filter(sent), shown = shownAll.filter(keepW);
  // the trading days counted from the first row (an "all time" period starts at 0: counting from 1970 took about 20 s and gave
  // thousands of empty weekdays)
  const firstMs = rows.reduce((m, r) => { const t = Date.parse(r.rl?.t0 ?? r.t); return Number.isFinite(t) && t < m ? t : m; }, Infinity);
  const period = periodOf(Math.max(fromMs, Number.isFinite(firstMs) ? tradingDayStart(tradingDayOf(firstMs)) : fromMs), Math.min(toMs, Date.now()));
  // the lists (Early + Community = the signal hours, as before) and each time section on its own; the Night is data only
  const night = onPlan(buildSignals(br, lots, true).signals, sigL).filter((s) => s.section === "Night" && sent(s) && keepW(s));
  const lists = Object.fromEntries(LISTS.map((name) => { const xs = listOf(shown, name);
    const sec = Object.fromEntries(SECTIONS.map((k) => { const ys = k === "Night" ? listOf(night, name) : xs.filter((s) => s.section === k); return [k, { signals: ys, fig: figures(ys, (i) => ys[i].net, period), mapFig: figures(ys, (i) => ys[i].mapNet, period) }]; })) as Record<Section, ListPart>;
    return [name, { signals: xs, fig: figures(xs, (i) => xs[i].net, period), mapFig: figures(xs, (i) => xs[i].mapNet, period), sec }]; })) as Record<ListName, ListPart & { sec: Record<Section, ListPart> }>;
  // the Community view (15 Dec): Core signals 09:00-17:59 PKT, labelled at the signal: Top · Confirmed (a live double),
  // Top (M20+), Core; one lot and the tier lot (Top lots.top, Core lots.core); no daily cap
  const community = lists.Core.sec.Community.signals.map((s) => { const label = s.double ? "Top · Confirmed" : s.tf >= 20 ? "Top" : "Core", lot = plan ? s.tierLot : label === "Core" ? lots.core : lots.top;
    return { ...s, label, lot, lotNet: s.net == null ? null : s.net * lot, mapLotNet: s.mapNet == null ? null : s.mapNet * lot }; });
  const communityFig = { oneLot: figures(community, (i) => community[i].net, period), tierLot: figures(community, (i) => community[i].lotNet, period),
    mapOneLot: figures(community, (i) => community[i].mapNet, period), mapTierLot: figures(community, (i) => community[i].mapLotNet, period) };
  // 23 Dec Community view (the team's note): Top and the Reclaim M5-M6 line, 10:00-17:59 PKT; one lot and the tier lot (Top
  // lots.top, the Reclaim line the Core lot lots.core); totals, days and weeks on the Golden Map exit. The old view (Core
  // 09:00-17:59, above) stays beside it. The Reclaim line comes from the Golden Grid rows (its switches on).
  const recAll = buildReclaimLine(goldenRows(data, recSw(data))).filter(inP).filter((t) => !plan || plan.lot.has(t.key));
  const vTop = (lo: number) => lists.Top.signals.filter((s) => umOf(s.min) >= lo && umOf(s.min) < VIEW_HOURS.to).map((s) => viewOf(s, "Top", plan ? s.tierLot : lots.top));
  const vRec = (lo: number) => recAll.filter((t) => umOf(t.min) >= lo && umOf(t.min) < VIEW_HOURS.to).map((t) => viewOf(t, "Reclaim M5-M6", plan?.lot.get(t.key) ?? lots.core));
  const byMin = (a: ViewSig, b: ViewSig) => a.min - b.min || (a.line === b.line ? b.tf - a.tf : a.line === "Top" ? -1 : 1);
  const vf = (xs: ViewSig[]) => ({ one: figures(xs, (i) => xs[i].mapNet, period), tier: figures(xs, (i) => xs[i].mapLotNet, period) });
  const vT = vTop(VIEW_HOURS.from), vR = vRec(VIEW_HOURS.from), vB = [...vT, ...vR].sort(byMin);
  // item 7, on paper (worked out, not applied): each one the view with that change
  const dropFirst = (xs: ViewSig[]) => { const seen = new Set<string>(); return xs.filter((x) => { const d = dayOf(x.min); if (seen.has(d)) return true; seen.add(d); return false; }); };
  const PAPER_VIEW: [string, string, ViewSig[]][] = [
    ["first", "Not the first signal of the day", dropFirst(vB)],
    ["firstTop", "Top that is not the first Top of the day", [...dropFirst(vT), ...vR]],
    ["double", "Top with a double only", [...vT.filter((x) => x.double), ...vR]],
    ["coreB", "Without the Core Bounces (Bounce M10-M15, Top by the double)", [...vT.filter((x) => !(x.play === "Bounce" && x.tf < 20)), ...vR]],
    ["daily", "Top against the daily label only with a double", [...vT.filter((x) => x.daily !== false || x.double), ...vR]],
    ["from09", "Both lines from 09:00 PKT", [...vTop(240), ...vRec(240)]],
    ["rec05", "The Reclaim line from 05:00 PKT (Top from 10:00)", [...vT, ...vRec(0)]],
  ];
  const view = { top: { signals: vT, ...vf(vT) }, reclaim: { signals: vR, ...vf(vR) }, both: { signals: vB, ...vf(vB) },
    old: { one: figures(community, (i) => community[i].mapNet, period), tier: figures(community, (i) => community[i].mapLotNet, period) },
    paper: PAPER_VIEW.map(([key, label, xs]) => { const ys = [...xs].sort(byMin); return { key, label, signals: ys, ...vf(ys) }; }), lots: { top: lots.top, reclaim: lots.core } };
  const wide = lists.Wide.signals, wideAll = listOf(shownAll, "Wide");
  const wideTier = figures(wide, (i) => wide[i].tierNet, period), wideTierMap = figures(wide, (i) => wide[i].mapTierNet, period);
  // Golden Gate itself: every trade taken with the rules (the four plays), one lot and the lot used, after the cost
  const gg = rows.filter((r) => r.rl && r.rl.inR && Number.isFinite(Date.parse(r.rl.t0))).map((r) => ({ min: Math.floor(Date.parse(r.rl!.t0) / 60000), play: "Bounce", pl: r.rl!.pl, map: r.map ?? null, lot: r.rl!.k?.lot ?? 1 }))
    .filter((x) => x.min * 60000 >= fromMs && x.min * 60000 < toMs);
  const ggOne = figures(gg, (i) => (gg[i].pl == null ? null : gg[i].pl! - COST), period);
  const ggLot = figures(gg, (i) => (gg[i].pl == null ? null : (gg[i].pl! - COST) * gg[i].lot), period);
  const ggMapOne = figures(gg, (i) => (gg[i].map == null ? null : gg[i].map! - COST), period);
  const ggMapLot = figures(gg, (i) => (gg[i].map == null ? null : (gg[i].map! - COST) * gg[i].lot), period);
  // 15 Dec: the three tagged tests (Reclaim M5-M6, Reclaim New York, Break M5), apart from the signals, 1 lot and 0.5 lot
  const built0 = buildTests(rows, lots);
  const built = (plan ? Object.fromEntries(Object.entries(built0).map(([k, xs]) => [k, onPlan(xs, (x, L) => ({ ...x, lot: L, lotNet: x.net == null ? null : x.net * L, mapLotNet: x.mapNet == null ? null : x.mapNet * L }))])) : built0) as typeof built0;
  const testOf = (T: (typeof TESTS)[number]) => { const all = built[T.name].filter(inP), mk = M15_TESTS[T.name], xs = mk && m15[mk] ? all.filter((x) => !x.m15x) : all;
    // 23 Dec: the M15 filter on the Reclaim New York / Break M5 test (paper unless ticked): with and without, at the test lot
    const m15T = mk ? { on: m15[mk], held: all.filter((x) => x.m15x), withF: (() => { const ys = all.filter((x) => !x.m15x); return figures(ys, (i) => ys[i].mapLotNet, period); })(), without: figures(all, (i) => all[i].mapLotNet, period) } : null;
    return { name: T.name, all, m15: m15T, hours: T.hours, what: T.what, lot: xs[0]?.lot ?? (T.lot === "core" ? lots.core : 0.5), paper: !!T.paper, signals: xs, oneLot: figures(xs, (i) => xs[i].net, period), testLot: figures(xs, (i) => xs[i].lotNet, period),
      mapOneLot: figures(xs, (i) => xs[i].mapNet, period), mapTestLot: figures(xs, (i) => xs[i].mapLotNet, period),
      // 22 Dec item 15: the "with the tide and quiet" tagged part
      tagged: (() => { const ys = xs.filter((x) => x.tag); return ys.length ? { n: ys.length, mapOneLot: figures(ys, (i) => ys[i].mapNet, period), mapTestLot: figures(ys, (i) => ys[i].mapLotNet, period) } : null; })() }; };
  const tests = TESTS.filter((T) => !T.paper).map(testOf);
  // 22 Dec item 17: the paper lists (data only) and the Wide-only signals (Wide, not Core) with the Guard exit
  const paper = TESTS.filter((T) => T.paper).map(testOf);
  const gdOf = new Map(rows.map((r) => [`${r.tk ?? r.key}|${r.rl ? Math.floor(Date.parse(r.rl.t0) / 60000) : ""}`, r.rl?.gd ?? null]));
  const wOnly = wide.filter((s) => s.tier === "Wide").map((s) => { const gd = gdOf.get(`${s.key}|${s.min}`) ?? null; return { ...s, gdNet: gd == null ? null : gd - COST, gdLotNet: gd == null ? null : (gd - COST) * s.tierLot }; });
  const wideGuard = { n: wOnly.length, signals: wOnly, oneLot: figures(wOnly, (i) => wOnly[i].gdNet, period), tierLot: figures(wOnly, (i) => wOnly[i].gdLotNet, period), mapOneLot: figures(wOnly, (i) => wOnly[i].mapNet, period) };
  // "All signals and tests together": the Bounce and Rebound signals (the Wide list, at their tier lot) and the three tests (0.5 lot)
  const comb = [...wide.map((s) => ({ key: s.key, min: s.min, exitMin: s.exitMin, play: s.play, v: s.tierNet, one: s.net, mv: s.mapTierNet, mone: s.mapNet, lot: s.tierLot })),
    ...tests.flatMap((t) => t.signals.map((s) => ({ key: s.key, min: s.min, exitMin: s.exitMin, play: s.play, v: s.lotNet, one: s.net, mv: s.mapLotNet, mone: s.mapNet, lot: s.lot })))];
  if (plan) { const seen = new Map<string, number>(); comb.forEach((c, i) => seen.set(c.key, i)); for (let i = comb.length - 1; i >= 0; i--) if (seen.get(comb[i].key) !== i) comb.splice(i, 1); }
  const together = { atLot: figures(comb, (i) => comb[i].v, period), oneLot: figures(comb, (i) => comb[i].one, period), open: concurrency(comb),
    mapAtLot: figures(comb, (i) => comb[i].mv, period), mapOneLot: figures(comb, (i) => comb[i].mone, period) };
  // Golden Harvest (demo account 7): every Golden Gate trade at 0.05; a trade that is a signal or a test once, at its Harvest lot
  // (Top 0.5, Core 0.2, Wide 0.1, test 0.1); a Reclaim x its zone-size lot (as on the demo). One lot values after the $17 cost.
  type Hv = { min: number; play: string; one: number | null; map: number | null; lot: number };
  const PN = ["Bounce", "Break", "Rebound", "Reclaim"], zlOf = new Map(rows.map((r) => [r.tk ?? r.key, r.play === 3 ? r.zl?.lot ?? r.rl?.k?.lot ?? 1 : 1]));
  const hv = new Map<string, Hv>();
  for (const r of rows) if (r.rl && r.rl.inR && Number.isFinite(Date.parse(r.rl.t0))) { const k = r.tk ?? r.key;
    hv.set(k, { min: Math.floor(Date.parse(r.rl.t0) / 60000), play: PN[r.play], one: r.rl.pl == null ? null : r.rl.pl - COST, map: r.map == null ? null : r.map - COST, lot: HARVEST_LOTS.gate * (zlOf.get(k) ?? 1) }); }
  for (const s of wideAll) hv.set(s.key, { min: s.min, play: s.play, one: s.net, map: s.mapNet, lot: s.tier === "Top" ? HARVEST_LOTS.top : s.tier === "Core" ? HARVEST_LOTS.core : HARVEST_LOTS.wide });
  for (const t of tests) for (const s of t.all) hv.set(s.key, { min: s.min, play: s.play, one: s.net, map: s.mapNet, lot: hvTestLot(s.test, zlOf.get(s.key) ?? 1) });
  const hx = [...hv.values()].filter((x) => x.min * 60000 >= fromMs && x.min * 60000 < toMs);
  const harvestBefore = { run: figures(hx, (i) => (hx[i].one == null ? null : hx[i].one! * hx[i].lot), period), map: figures(hx, (i) => (hx[i].map == null ? null : hx[i].map! * hx[i].lot), period) };
  // 18 Dec v4 item 9: the rows with the new switches (Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound
  // 3-zone target) on; the signals keep the present rules
  const rowsNew = goldenRows(data, sigSw(data, NEW_SW));
  const sigNewAll = buildSignals(rowsNew.filter((r) => r.play === 0 || r.play === 2), lots).signals.filter(sent), sigNew = sigNewAll.filter(keepW);
  // under each list, on paper: the list at its tier lot (Top lots.top, Core lots.core, Wide lots.wide), Golden Map, after cost, now and
  // with the new switches
  const newSwitches = Object.fromEntries((["Top", "Core", "Wide"] as const).map((name) => { const L = name === "Top" ? lots.top : name === "Core" ? lots.core : lots.wide, a = listOf(shown, name), b = listOf(sigNew, name);
    return [name, { lot: L, now: figures(a, (i) => (a[i].mapNet == null ? null : a[i].mapNet! * L), period), withNew: figures(b, (i) => (b[i].mapNet == null ? null : b[i].mapNet! * L), period) }]; })) as Record<"Top" | "Core" | "Wide", { lot: number; now: ReturnType<typeof figures>; withNew: ReturnType<typeof figures> }>;
  // Golden Harvest with item 9: its Golden Grid trades (not signals) follow the new switches (the trades NY first hour release takes
  // included, at the base lot x the Reclaim factor); its signal and test trades as now; a trade once
  const hvOf = (gate: Row[], wideL: Signal[], testL: typeof tests) => { const m = new Map<string, Hv>();
    for (const r of gate) if (r.rl && r.rl.inR && Number.isFinite(Date.parse(r.rl.t0))) { const k = r.tk ?? r.key;
      m.set(k, { min: Math.floor(Date.parse(r.rl.t0) / 60000), play: PN[r.play], one: r.rl.pl == null ? null : r.rl.pl - COST, map: r.map == null ? null : r.map - COST, lot: HARVEST_LOTS.gate * (zlOf.get(k) ?? 1) }); }
    for (const s of wideL) m.set(s.key, { min: s.min, play: s.play, one: s.net, map: s.mapNet, lot: s.tier === "Top" ? HARVEST_LOTS.top : s.tier === "Core" ? HARVEST_LOTS.core : HARVEST_LOTS.wide });
    for (const t of testL) for (const s of t.signals) m.set(s.key, { min: s.min, play: s.play, one: s.net, map: s.mapNet, lot: hvTestLot(s.test, zlOf.get(s.key) ?? 1) });
    const xs = [...m.values()].filter((x) => x.min * 60000 >= fromMs && x.min * 60000 < toMs);
    return { run: figures(xs, (i) => (xs[i].one == null ? null : xs[i].one! * xs[i].lot), period), map: figures(xs, (i) => (xs[i].map == null ? null : xs[i].map! * xs[i].lot), period) }; };
  const harvest = hvOf(rowsNew, wideAll, tests.map((t) => ({ ...t, signals: t.all })));
  // on paper: the new switches on every Harvest trade, signals and tests included
  const builtN = buildTests(rowsNew, lots), testsNew = TESTS.filter((T) => !T.paper).map((T) => ({ signals: builtN[T.name].filter(inP) })) as unknown as typeof tests;
  const harvestPaper = hvOf(rowsNew, listOf(sigNewAll, "Wide"), testsNew);
  // 22 Dec evening, item 3: on the signals, items 1 (the wider second close, the team's scope) and 2 (the Reclaim target at
  // tide 4, $20 / $9) on paper first, each on its own, against the lists (Top / Core / Wide at their lot, Golden Map) and the tests
  // (at the test lot, Golden Map), after cost, the chosen period; the signals themselves keep the old scope and the $7 target
  const P22 = [["i1", "Item 1 · second close, wider (the team's scope)", sigSw(data, { scT: "i1" })], ["rt", "Item 2 · Reclaim target at tide 4 ($20, stop to entry at $9)", sigSw(data, { rt: true })]] as const;
  const paper22 = P22.map(([key, label, f]) => { const rs = goldenRows(data, f);
    const sg = buildSignals(rs.filter((r) => r.play === 0 || r.play === 2), lots).signals.filter((x) => sent(x) && keepW(x)), bt = buildTests(rs, lots);
    const lists = Object.fromEntries((["Top", "Core", "Wide"] as const).map((name) => { const L = name === "Top" ? lots.top : name === "Core" ? lots.core : lots.wide, a = listOf(sg, name);
      return [name, figures(a, (i) => (a[i].mapNet == null ? null : a[i].mapNet! * L), period)]; })) as Record<"Top" | "Core" | "Wide", ReturnType<typeof figures>>;
    const testsP = Object.fromEntries(TESTS.filter((T) => !T.paper).map((T) => { const mk = M15_TESTS[T.name], xs = bt[T.name].filter((x) => inP(x) && !(mk && m15[mk] && x.m15x)); return [T.name, figures(xs, (i) => xs[i].mapLotNet, period)]; })) as Record<string, ReturnType<typeof figures>>;
    return { key, label, lists, tests: testsP }; });
  // 23 Dec "Signals M15 filter": the Wide-tier signals it holds back (reason "M15 against"), what each would have made, and the
  // Wide list with and without it (Golden Map after cost, one lot and the tier lot); every day of the period
  const heldW = shownAll.filter(m15Held), wNo = wideAll.filter((x) => !m15Held(x));
  const m15Sig = { set: m15, held: heldW, lotWide: lots.wide,
    one: { withF: figures(wNo, (i) => wNo[i].mapNet, period), without: figures(wideAll, (i) => wideAll[i].mapNet, period) },
    tier: { withF: figures(wNo, (i) => wNo[i].mapTierNet, period), without: figures(wideAll, (i) => wideAll[i].mapTierNet, period) } };
  return { view, m15: m15Sig, paper22, paper, wideGuard, newSwitches, harvestBefore, harvestPaper, signals: shown, night, lists, wideTier, wideTierMap, community, communityFig, gg: { oneLot: ggOne, lotUsed: ggLot, mapOneLot: ggMapOne, mapLotUsed: ggMapLot }, harvest, tests, together, period, lots };
}

// 17 Dec account planner: the trades of Golden Signals and Golden Harvest with their rows (entry, stop, exit times), every
// signal of all time. Signals and tests as on this page (switches off); Harvest's Golden Grid trades with the new switches (item 9).
// the default-lot sources are worked out once per data set (they run the engine twice; the dashboard, its Switches tab and the
// switch cards all ask for them) - read-only for every caller
// 24 Dec (team, Part 3): the Golden Grid's Hour lots and Side stop do not act on Golden Signals (its lists and the Community
// view's Reclaim line stay as they are)
// 30 Dec: Wait for the retracement and Market turn do not touch the signals: their Reclaim line keeps the two old signs as they were
// (31 Dec: the first one acts on the Top, Core and Wide signals only, by a switch of its own, rws)
const NOT_ON_SIGNALS = { hl: false, ss: false, rw: false, mt: false, dtp: true, bba: true };
const SRC_CACHE = new WeakMap<GoldenData, ReturnType<typeof planSourcesOf>>();
export function planSources(data: GoldenData, lots = TIER_LOTS_DEFAULT) {
  if (lots !== TIER_LOTS_DEFAULT) return planSourcesOf(data, lots);
  let s = SRC_CACHE.get(data); if (!s) { s = planSourcesOf(data, lots); SRC_CACHE.set(data, s); }
  return s;
}
/** the sources with a switch of the signals another way for every trade (the switch cards' figures; m15 = the Signals M15 filter, rws = Wait for
 *  the retracement) */
export const planSourcesWith = (data: GoldenData, ov: Record<string, boolean>) => { const { m15, rws, ...sw } = ov; return planSourcesOf(data, TIER_LOTS_DEFAULT, sw, m15, rws); };
/** the Signals M15 filter at the minute of a signal: its position, with the changes made on the page */
export const m15On = (data: SwData, min: number) => { const L = (data.swl ?? []).filter((c) => c.p === "signals" && c.k === "m15" && (!data.asBooked || Date.parse(c.at) <= min * 60000)); return L.length ? L[L.length - 1].on : M15_DEFAULT.wide; };
function planSourcesOf(data: GoldenData, lots: typeof TIER_LOTS_DEFAULT, ov: Record<string, boolean> = {}, m15?: boolean, rws?: boolean) {
  const rows = goldenRows(data, sigSw(data, ov)), rowsNew = goldenRows(data, sigSw(data, { ...NEW_SW, ...ov }));
  const at = new Map<string, Row>();
  for (const r of rows) if (r.rl) { const k = `${r.tk ?? r.key}|${Math.floor(Date.parse(r.rl.t0) / 60000)}`; if (!at.has(k) || r.rl.inR) at.set(k, r); }
  const rowOf = (s: { key: string; min: number }) => at.get(`${s.key}|${s.min}`) ?? null;
  const { signals } = buildSignals(rows.filter((r) => r.play === 0 || r.play === 2), lots);
  const built = buildTests(rows, lots);
  // 23 Dec: the Golden Signals lists (planner, dashboard) leave out what the M15 filter holds back (on by default for the
  // Wide-tier signals); Golden Harvest (wide below) keeps every signal, unchanged
  const pick = (xs: Signal[], name: "Top" | "Core" | "Wide") => listOf(xs, name).map((s) => ({ s, r: rowOf(s) })).filter((x): x is { s: Signal; r: Row } => !!x.r);
  const sigF = signals.filter((s) => !((m15 ?? m15On(data, s.min)) && m15Held(s))), held = rwsHeld(data, rws), sigR = sigF.filter((s) => !held(s));
  const list = (name: "Top" | "Core" | "Wide") => pick(sigR, name);
  // test = the test's name (Golden Dashboard section I: each test's own stat block)
  const tests = TESTS.filter((T) => !T.paper).flatMap((T) => built[T.name]).map((s) => ({ r: rowOf(s), v1: s.mapNet, test: s.test as string })).filter((x): x is { r: Row; v1: number | null; test: string } => !!x.r);
  // 24 Dec (new Harvest lot plan, items 2 and 4): the Community view's two lines, 10:00-17:59 PKT - Top (the Top list as the page
  // shows it) and the Reclaim M5-M6 line (from the Golden Grid rows, its switches on); worked out on the first call (an engine run)
  let viewC: { top: { s: Signal; r: Row }[]; rec: { t: Trade; r: Row }[] } | null = null;
  const view = () => {
    if (viewC) return viewC;
    const inH = (m: number) => umOf(m) >= VIEW_HOURS.from && umOf(m) < VIEW_HOURS.to;
    const gr = goldenRows(data, recSw(data)), gat = new Map<string, Row>();
    for (const r of gr) if (r.rl?.inR) gat.set(`${r.tk ?? r.key}|${Math.floor(Date.parse(r.rl.t0) / 60000)}`, r);
    const rec = buildReclaimLine(gr).filter((t) => inH(t.min)).map((t) => ({ t, r: gat.get(`${t.key}|${t.min}`) })).filter((x): x is { t: Trade; r: Row } => !!x.r);
    viewC = { top: pick(sigF, "Top").filter(({ s }) => inH(s.min)), rec };   // (it steers Golden Harvest's lots: a Top left out still does)
    return viewC;
  };
  // 24 Dec Golden Breakout: every breakout with its Golden Grid point (the server's taken Golden Grid list; else worked out here)
  let boC: BoRow[] | null = null;
  const bo = () => (boC ??= data.bo?.length ? boRows(data.bo, data.gb ?? data.gt ?? gridTaken(goldenRows(data, { ...ALL_FILTERS, ...gridSw(data) } as unknown as GoldenFilters)), data.bk ?? null) : []);
  return { booked: !!data.asBooked, list, gate: rowsNew.filter((r) => r.rl?.inR), wide: pick(signals, "Wide").map(({ s, r }) => ({ s, r, tier: s.tier, v1: s.mapNet, rwx: inRetrace(data, s) })), tests, view, bo, four: data.four, d1: data.d1 };
}
