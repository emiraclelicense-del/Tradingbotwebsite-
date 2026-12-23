// Golden Harvest (the Harvest demo account): the one place its figures are worked out, for the /golden-harvest page and the
// connector's golden_harvest tool (the same code, the same numbers). Harvest = every Golden Grid trade at its base lot, a signal
// once at its signal lot (Top / Core / Wide), the test trades; Golden Map exit, after the $17 cost. Its own switches act on its
// Golden Grid trades only; the signal and test trades follow the Golden Signals lists. 17 Dec part 2: the $50,000 account.
import { computeGolden, nyWeekOf, type DayMode, type GoldenData, type Row } from "../golden-demos/engine";
import { harvestTrades, planStats, sizeTrades, type PTrade } from "../golden-demos/planner";
import { planSources } from "../golden-signals/report";
import { tradingDayStart } from "../trading-day";

// Harvest's switches and their defaults (18 Dec v4 item 9 - the four new switches on; 17 Dec part 2: the x1.3 lot on
// aligned trades; 22 Dec item 14: Tide 4 release, 5a, 5b, 3, 4, 6a and 1 on, 6b and the 24-hour lot stay off, and the new
// Golden Grid switches act here as on the Golden Grid: the quiet-day lines, second close and Bounce target on, W and NA 11 off)
export const HV_SW = {
  v1: true, sw: true, s1: true, nyr: true,
  dtp: true, s3: true, s6a: true, s6c: true, t4r: true, c1: false, bba: true, q1: false,
  s5a: true, s5b: true, s4: true, v1s: false, n1: false, gbl: false,
  s2: true, s6b: false, zl: true, b24: false,
  a1s: true,
  qa: true, qa4: true, qb: true, qc: true, qd: true, qe: true, sc: true, bt: true, rt: true, wsw: true, na11: false,
  // 22 Dec (decided) New York lock: on, as on the Golden Grid (its day line = the Golden Grid figure of the same trades)
  nyl: true,
  // 23 Dec paper lines T2 / RM / TG: on paper only (worked out on Harvest's own trades, no trade changes)
  t2: false, rm: false, tg: false,
};
// 22 Dec item 18: Harvest before the 22 Dec changes (items 14-16), for the with / without figures
export const HV_SW_OLD: Record<HvKey, boolean> = { ...HV_SW, s1: false, s3: false, s6a: false, t4r: false, s5a: false, s5b: false, s4: false, qa: false, qa4: false, qb: false, qc: false, qd: false, qe: false, sc: false, bt: false, rt: false, wsw: false, nyl: false };
export type HvKey = keyof typeof HV_SW;
export type HvSw = Record<HvKey, boolean>;
export const HV_FAMILIES: [string, string, [HvKey, string][]][] = [
  ["Gate", "the entry filter", [["v1", "Golden Flow V1 (Reclaim)"], ["sw", "New switches B / C / D / E"], ["s1", "1 · No Reclaim H1-H4"], ["nyr", "NY first hour release"]]],
  ["a) Dot switches", "the market condition", [["dtp", "Double turn pause"], ["s3", "3 · Pause after a stalled move"], ["s6a", "6a · No Reclaim at tide 0"], ["s6c", "6c · 6a only when the day ran 2 ATR against"], ["t4r", "Tide 4 release"], ["c1", "C1 trend day (Reclaim M1-M6)"], ["bba", "Bull→Bear Asia only"], ["q1", "Q1 Quiet day holds Strike"]]],
  ["b) Event switches", "the calendar and the sessions", [["s5a", "5a · Fed day New York"], ["s5b", "5b · Day after Fed"], ["s4", "4 · No Rebound 06:00 PKT"], ["v1s", "V1 Shanghai volume"], ["n1", "Old N1 lock (10k)"], ["gbl", "Give-back lock"]]],
  ["c) Lot switches", "the Golden Grid trades' base lot 0.05", [["s2", "2 · Lot x1.3 aligned"], ["s6b", "6b · Tide 4 lot x1.13"], ["zl", "Reclaim lot by zone size"], ["b24", "Bounce with the 24-hour move"]]],
  ["Gate (22 Dec)", "W on (22 Dec evening), NA 11 on paper, New York lock on", [["wsw", "W · No Reclaim against the daily trend 05:45-06:14 PKT"], ["na11", "NA 11 · No new trade at tide 4 while the side is $11 against"], ["nyl", "New York lock"]]],
  ["Quiet-day lines", "the Golden Map label", [["qa", "Q1a · Reclaim Run to Strike"], ["qa4", "Q1a at tide 4"], ["qb", "Q1b · Break Run to Strike"], ["qc", "Q1c · Reclaim M20 / M30 Run to Strike"], ["qd", "Q1d · Reclaim Strike to Run at tide 4"], ["qe", "Q1e · Weak H1 ADX, day against"]]],
  ["Exit", "Golden Map, with its exit switch", [["a1s", "Rebound 3-zone target"], ["sc", "Second close"], ["bt", "Bounce target at tide 4"], ["rt", "Reclaim target at tide 4"]]],
];
export const HV_ACCT = 50000, HV_X = 1.25, HV_FLOOR = 45000, HV_FROM = "2026-10-26";   // 17 Dec part 2
export const HV_PART = ["Golden Grid", "Top signal", "Core signal", "Wide signal", "Test"] as const;

// the Golden Grid engine with Harvest's switches (its trades; the lots come from Harvest's plan, not the Golden Grid lots)
export const hvGolden = (data: GoldenData, sw: HvSw, days: DayMode = "all", dFrom = HV_FROM, dTo = "", loading = false) =>
  computeGolden(data, { days, dFrom, dTo, tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading, ...sw, dtN: 8, dtm: "clear" });
export type HvG = ReturnType<typeof hvGolden>;
export type HvSrc = ReturnType<typeof planSources>;

// Harvest's Golden Grid lot factor on 0.05: the zone-size lot (Reclaim; its own lot when the switch is off) x 1.3 (aligned, switch 2)
// x 1.13 (tide 4, switch 6b) x the 24-hour factor (Bounce, switch b24); switches 2 / 6b already decide f4.x13 / f4.x113
export const hvMul = (sw: HvSw) => (r: Row) => (r.play === 3 ? (sw.zl && r.zl ? r.zl.lot : r.rl?.k?.lot ?? 1) : 1) * (r.f4?.x13 ? 1.3 : 1) * (r.f4?.x113 ? 1.13 : 1) * (sw.b24 && r.b24 ? r.b24.m : 1);
// the whole record since 26 Oct
export const hvRecord = (g: HvG, src: HvSrc, sw: HvSw, old: { oldSig?: boolean; oldTest?: boolean } = {}): PTrade[] =>
  harvestTrades(g.recRows().filter((r) => r.rl?.inR), src.wide, src.tests, hvMul(sw), old).filter((t) => t.s0 >= Math.floor(tradingDayStart(HV_FROM) / 60000));
// 22 Dec item 18: Harvest with / without each change of items 14-16 (one change undone at a time, the rest as chosen)
export const HV_CHANGES: { k: string; label: string; sw?: Partial<HvSw>; old?: { oldSig?: boolean; oldTest?: boolean } }[] = [
  { k: "t4r", label: "Tide 4 release (item 14)", sw: { t4r: false } }, { k: "s5a", label: "5a Fed day New York (item 14)", sw: { s5a: false } },
  { k: "s5b", label: "5b Day after Fed (item 14)", sw: { s5b: false } }, { k: "s3", label: "3 Pause after a stalled move (item 14)", sw: { s3: false } },
  { k: "s4", label: "4 No Rebound 06:00 PKT (item 14)", sw: { s4: false } }, { k: "s6a", label: "6a No Reclaim at tide 0 (item 14)", sw: { s6a: false } },
  { k: "s1", label: "1 No Reclaim H1-H4 (item 14)", sw: { s1: false } },
  { k: "q", label: "Quiet-day lines Q1a-Q1e (item 14)", sw: { qa: false, qa4: false, qb: false, qc: false, qd: false, qe: false } },
  { k: "sc", label: "Second close (item 14)", sw: { sc: false } }, { k: "bt", label: "Bounce target at tide 4 (item 14)", sw: { bt: false } }, { k: "rt", label: "Reclaim target at tide 4 (22 Dec evening, item 2)", sw: { rt: false } },
  { k: "wsw", label: "W against the daily trend (22 Dec evening, item 4)", sw: { wsw: false } },
  { k: "nyl", label: "New York lock (22 Dec, decided)", sw: { nyl: false } },
  { k: "l15", label: "Reclaim M5-M6 at 0.2 (item 15; without = 0.1 x the zone-size lot)", old: { oldTest: true } },
  { k: "l16", label: "Signal lots (item 16; without = Core 0.2, Wide 0.1 always)", old: { oldSig: true } },
];
export function hvWithout(data: GoldenData, src: HvSrc, sw: HvSw, c: (typeof HV_CHANGES)[number], loading = false) {
  const sw2 = { ...sw, ...(c.sw ?? {}) }, same = Object.keys(c.sw ?? {}).every((k) => sw[k as HvKey] === sw2[k as HvKey]);
  if (c.sw && same) return null;   // that change is already off on the board
  const g = hvGolden(data, sw2, "all", HV_FROM, "", loading);
  return hvRecord(g, src, sw2, c.old ?? {});
}
// which part a trade is (0 Golden Grid, 1-3 Top / Core / Wide, 4 test)
export const hvTier = (src: HvSrc) => {
  const m = new Map<string, number>();
  for (const { r, tier } of src.wide) m.set(r.tk ?? r.key, tier === "Top" ? 1 : tier === "Core" ? 2 : 3);
  for (const { r } of src.tests) m.set(r.tk ?? r.key, 4);
  return m;
};

// the figures of a period's trades: at the lot plan (1 x) and the $50,000 account at 1.25 x (both from the period start)
export function hvStats(per: PTrade[], four: GoldenData["four"], tier: Map<string, number>) {
  if (!per.length) return null;
  const S = sizeTrades(per, 1, HV_ACCT, "none", true), st = planStats(S, four, HV_ACCT), acc = planStats(sizeTrades(per, HV_X, HV_ACCT, "none", true), four, HV_ACCT);
  const parts = HV_PART.map((_, k) => { const x = S.T.filter((t) => (tier.get(t.key) ?? 0) === k); return { n: x.length, lots: x.reduce((a, t) => a + t.lotS, 0), usd: x.reduce((a, t) => a + t.v, 0), won: x.filter((t) => t.v > 0).length }; });
  const wm = new Map<string, { n: number; usd: number; lots: number; day: Map<string, number> }>();
  for (const t of S.T) { const k = nyWeekOf(t.day), o = wm.get(k) ?? { n: 0, usd: 0, lots: 0, day: new Map() }; o.n++; o.usd += t.v; o.lots += t.lotS; o.day.set(t.day, (o.day.get(t.day) ?? 0) + t.v); wm.set(k, o); }
  const weeks = [...wm.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, o]) => ({ k, n: o.n, usd: o.usd, lots: o.lots, worst: Math.min(...o.day.values()), worstDay: [...o.day.entries()].sort((a, b) => a[1] - b[1])[0]?.[0] ?? "" }));
  const won = S.T.filter((t) => t.v > 0).length;
  // the account stop (on equity): the highest closed balance, the $45,000 floor and 10 % below the highest
  const hi = HV_ACCT + acc.eq.cHi, now = HV_ACCT + acc.profit;
  const stop = { hi, floor: HV_FLOOR, floorAway: now - HV_FLOOR, ten: 0.9 * hi, tenAway: now - 0.9 * hi, now, lowest: HV_ACCT + acc.eq.lowest, lowestT: acc.eq.lowestT,
    near10: acc.eq.near10, touched: HV_ACCT + acc.eq.lowest <= HV_FLOOR || acc.eq.near10.usd <= 0 };
  return { st, acc, parts, weeks, won, stop };
}
