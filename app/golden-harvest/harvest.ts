// Golden Harvest (the Harvest demo account): the one place its figures are worked out, for the /golden-harvest page and the
// connector's golden_harvest tool (the same code, the same numbers). Harvest = every Golden Grid trade at its base lot, a signal
// once at its signal lot (Top / Core / Wide), the test trades; Golden Map exit, after the $17 cost. Its own switches act on its
// Golden Grid trades only; the signal and test trades follow the Golden Signals lists. 17 Dec part 2: the $50,000 account.
import { computeGolden, COST, hourF, nyWeekOf, PKT, type DayMode, type GoldenData, type Row } from "../golden-demos/engine";
import { HV_LOTS, hvSigLot, hvTestLot, planStats, ptOf, sizeTrades, type PTrade } from "../golden-demos/planner";
import { acctLine, HV_SPEC, type AcctMode } from "../golden-demos/acct-lines";
import { LOT_KEYS, type LotCards } from "../golden-demos/lot-cards";
import { keepRun } from "../golden-demos/one-more-day";
import { dayMoney } from "../golden-demos/quarter";
import { ROOM_SET } from "../golden-demos/room";
import { planSources } from "../golden-signals/report";
import { seenMs } from "../golden-demos/seen";
import { tradingDayStart } from "../trading-day";
import { boPT, type BoRow } from "../golden-breakout/breakout";
import { RW31_LIVE, swAt, swOf, tlAt, withSw, type SwData, type SwTl } from "../golden-demos/switch-log";

// Harvest's switches and their defaults (18 Dec v4 item 9 - the four new switches on; 17 Dec part 2: the x1.3 lot on
// aligned trades; 22 Dec item 14: Tide 4 release, 5a, 5b, 3, 4, 6a and 1 on, 6b and the 24-hour lot stay off, and the new
// Golden Grid switches act here as on the Golden Grid: the quiet-day lines, second close and Bounce target on, W and NA 11 off)
export const HV_SW = {
  v1: true, sw: true, s1: true, nyr: true,
  dtp: false, s3: true, s6a: true, s6c: true, t4r: true, c1: false, bba: false, q1: false,
  s5a: true, s5b: true, s4: true, v1s: false, n1: false, gbl: false,
  // 28 Dec setup (team, point 4a): Reclaim lot by zone size off (on paper)
  s2: true, s6b: false, zl: false, b24: false,
  a1s: true,
  qa: true, qa4: true, qb: true, qc: false, qd: false, qe: false, sc: true, bt: true, rt: true, wsw: true, na11: false,
  // 28 Dec setup (4b): the Bounce target at tide 4 stays on, its $7 lock off (the form with the lock on paper)
  btL: false,
  // 22 Dec (decided) New York lock: on, as on the Golden Grid (its day line = the Golden Grid figure of the same trades)
  nyl: true,
  // 23 Dec paper lines T2 / RM / TG: on paper only (worked out on Harvest's own trades, no trade changes)
  t2: false, rm: false, tg: false,
  // 24 Dec new Harvest lot plan (each item its own switch, on): 1 Top at 0.25; 2 the Community view's Reclaim M5-M6 line at 0.3;
  // 3 Reclaim New York no extra lot; 4 a signal steers the lots for 120 minutes
  hp1: true, hp2: true, hp3: true, hp4: true,
  // 24 Dec (team, Part 3 A) Hour lots: one more factor in the Harvest lot (x1.25 entered 01:00-10:59 New York, else x0.75; Golden
  // Break and Top signals unchanged), multiplied with the others before the one rounding down; the 3 % cap and the 7 % limit after
  hl: true,
  // 24 Dec (team, Golden Breakout B2): the Golden Breakouts at $300 at the first stop (step 1), inside Harvest's card and lines
  hbo: true,
  // 28 Dec setup (team, point 4): c) Two breakouts open and Afternoon lots on its Golden Grid trades only (not signals, tests or
  // breakouts); d) htop = Top 0.33 when the row's H1 ADX is 20 or more at the entry, under 20 not taken; e) hcw = Core only when
  // entered 05:00-08:59 PKT, Wide only outside it; f) a signal left out by d / e is not taken at all (also not as a Golden Grid
  // trade), a Top left out still steers the lots (item 4). hrm45 = the Reclaim M5-M6 line at 0.45, hbo5 = the breakouts at $500 (on
  // paper until 4 January 2027)
  bo2: true, af: true, htop: true, hcw: true, hrm45: true, hbo5: true,
  // 2 Jan 2027 (team note): the two above on from 4 January 04:00 PKT, and four lot cards with a guard on its Golden Grid trades (lot-cards.ts)
  r24: true, bo3: true, m4l: true, gx: true,
  // 2 Jan 2027 (team note): the lot card "Fourth day", on its Golden Grid trades only (golden-demos/fourth-day.ts)
  day4: true,
  // 2 Jan 2027 (team note, part B): "One more day for strong trades", on every part of the account (golden-demos/one-more-day.ts)
  omd: true,
  // 2 Jan 2027 (team note, file 2): the Room rule in place of the 7% side limit (golden-demos/room.ts), and every lot x 1.2, only while that rule is on;
  // both on the Ladder line of the account card and on the demo account
  room: true, size: true,
  // 2 Jan 2027 (team note, file 5): the page lot of a Bounce among its Golden Grid trades at most 0.10, and every lot x 1.3 in place of 1.2 (only while the Room
  // rule and the size are on), on the same line
  bsz: true,
  // 28 Dec (team note 1): Move-day targets on, with the Golden Grid's settings (line 0.2, first target $25, stop to the entry at
  // $9, entries before 18:00 PKT), on Harvest's Golden Grid trades as the switch card works it out; without it on paper (mdP)
  md: true, mdP: true,
  // 30 Dec (team note): Wait for the retracement and Market turn on its Golden Grid trades; 31 Dec: the first one on its Top, Core and
  // Wide signals too (hvPicks)
  rw: true, mt: true,
  // the switches of the Golden Grid that are off here, each with its own place in the list "Switched off" (sc15 = the $15 line, on)
  sc15: true, scF: false, rtc: false, gm: false,
};
// 22 Dec item 18: Harvest before the 22 Dec changes (items 14-16), for the with / without figures
export const HV_SW_OLD: Record<HvKey, boolean> = { ...HV_SW, s1: false, s3: false, s6a: false, t4r: false, s5a: false, s5b: false, s4: false, qa: false, qa4: false, qb: false, qc: false, qd: false, qe: false, sc: false, bt: false, rt: false, wsw: false, nyl: false, hp1: false, hp2: false, hp3: false, hp4: false, hl: false, bo2: false, af: false, day4: false, omd: false, room: false, size: false, bsz: false, htop: false, hcw: false, md: false, hrm45: false, hbo5: false, r24: false, bo3: false, m4l: false, gx: false };
export type HvKey = keyof typeof HV_SW;
export type HvSw = Record<HvKey, boolean> & { tl?: SwTl | null };
// Golden Harvest's switches as they are now, for every trade (31 Dec; data.asBooked: each trade those of its own minute)
export const hvSw = (data: SwData, ov: Partial<HvSw> = {}): HvSw => swOf("harvest", data, HV_SW, ov);
export const HV_FAMILIES: [string, string, [HvKey, string][]][] = [
  ["Gate", "the entry filter", [["v1", "Golden Flow V1 (Reclaim)"], ["sw", "New switches B / C / D / E"], ["s1", "1 · No Reclaim H1-H4"], ["nyr", "NY first hour release"]]],
  ["a) Dot switches", "the market condition", [["rw", "Wait for the retracement (30 Dec)"], ["mt", "Market turn (30 Dec)"], ["dtp", "Double turn pause"], ["s3", "3 · Pause after a stalled move"], ["s6a", "6a · No Reclaim at tide 0"], ["s6c", "6c · 6a only when the day ran 2 ATR against"], ["t4r", "Tide 4 release"], ["c1", "C1 trend day (Reclaim M1-M6)"], ["bba", "Bull→Bear Asia only"], ["q1", "Q1 Quiet day holds Strike"]]],
  ["b) Event switches", "the calendar and the sessions", [["s5a", "5a · Fed day New York"], ["s5b", "5b · Day after Fed"], ["s4", "4 · No Rebound 06:00 PKT"], ["v1s", "V1 Shanghai volume"], ["n1", "Old N1 lock (10k)"], ["gbl", "Give-back lock"]]],
  ["c) Lot switches", "the Golden Grid trades' base lot 0.05", [["s2", "2 · Lot x1.3 aligned"], ["s6b", "6b · Tide 4 lot x1.13"], ["zl", "Reclaim lot by zone size"], ["b24", "Bounce with the 24-hour move"], ["hl", "Hour lots (24 Dec)"], ["bo2", "Two breakouts open (28 Dec)"], ["af", "Afternoon lots (28 Dec)"], ["day4", "Fourth day (4 Jan)"], ["r24", "Reclaim 24-hour lot (4 Jan)"], ["bo3", "Three breakouts, double lot (4 Jan)"], ["m4l", "4-hour MACD lot (4 Jan)"], ["gx", "Grid lots x 1.25 with room (4 Jan)"]]],
  ["Gate (22 Dec)", "W on (22 Dec evening), NA 11 off, New York lock on", [["wsw", "W · No Reclaim against the daily trend 05:45-06:14 PKT"], ["na11", "NA 11 · No new trade at tide 4 while the side is $11 against"], ["nyl", "New York lock"]]],
  ["Quiet-day lines", "the Golden Map label", [["qa", "Q1a · Reclaim Run to Strike"], ["qa4", "Q1a at tide 4"], ["qb", "Q1b · Break Run to Strike"], ["qc", "Q1c · Reclaim M20 / M30 Run to Strike"], ["qd", "Q1d · Reclaim Strike to Run at tide 4"], ["qe", "Q1e · Weak H1 ADX, day against"]]],
  ["Exit", "Golden Map, with its exit switch", [["a1s", "Rebound 3-zone target"], ["sc", "Second close"], ["bt", "Bounce target at tide 4"], ["btL", "Bounce target: the $7 lock"], ["rt", "Reclaim target at tide 4"], ["md", "Move-day targets (28 Dec)"], ["omd", "One more day for strong trades (4 Jan)"]]],
  ["Harvest lot plan (24 Dec)", "Golden Harvest's own lots", [["hp1", "1 · Top signals at 0.25"], ["hp2", "2 · Reclaim M5-M6 line at 0.3"], ["hp3", "3 · Reclaim New York: no extra lot"], ["hp4", "4 · A signal steers the lots for 120 minutes"], ["htop", "Top 0.33 from H1 ADX 20 (28 Dec)"], ["hcw", "Core 05:00-08:59 PKT, Wide outside (28 Dec)"], ["hrm45", "Reclaim M5-M6 line at 0.45"]]],
  ["Account protection (4 Jan)", "the Ladder line of the account card and the demo account", [["room", "Room rule"], ["size", "All lots x 1.2 (x 1.3 with the next one)"], ["bsz", "Bounce limit and size"]]],
  ["Golden Breakout (24 Dec)", "the breakouts of the Golden Breakout product", [["hbo", "Golden Breakouts ($300 at the first stop)"], ["hbo5", "Golden Breakouts at $500"]]],
];
export const HV_ACCT = 50000, HV_X = 1.25, HV_FLOOR = 45000, HV_FROM = "2026-10-26";   // 17 Dec part 2
export const HV_PART = ["Golden Grid", "Top signal", "Core signal", "Wide signal", "Test", "Golden Breakout"] as const;
export const HV_BO_RISK = 300;   // 24 Dec: a Golden Breakout in Harvest at $300 at its first stop

// the Golden Grid engine with Harvest's switches (its trades; the lots come from Harvest's plan, not the Golden Grid lots)
// 28 Dec (team note, part 1): the Move-day targets' first target and step on Harvest (28 and 12; was 25 and 9); x = a paper form
export const HV_MD = { mdU: 28, mdS: 12 };
export type HvX = { mdU?: number; mdS?: number };
export const hvGolden = (data: GoldenData, sw: HvSw, days: DayMode = "all", dFrom = HV_FROM, dTo = "", loading = false, x: HvX = {}) =>
  computeGolden(data, { days, dFrom, dTo, tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading, ...sw, ...HV_MD, ...x, dtN: 8, dtm: "clear", hv: true });
export type HvG = ReturnType<typeof hvGolden>;
export type HvSrc = ReturnType<typeof planSources>;

// Harvest's Golden Grid lot factor on 0.05: the zone-size lot (Reclaim; its own lot when the switch is off) x 1.3 (aligned, switch 2)
// x 1.13 (tide 4, switch 6b) x the 24-hour factor (Bounce, switch b24); switches 2 / 6b already decide f4.x13 / f4.x113
export const hvMul = (sw0: HvSw) => (r: Row) => { const sw = swOfRow(sw0, r); return (r.play === 3 ? (sw.zl && r.zl ? r.zl.lot : r.rl?.k?.lot ?? 1) : 1) * (r.f4?.x13 ? 1.3 : 1) * (r.f4?.x113 ? 1.13 : 1) * (sw.b24 && r.b24 ? r.b24.m : 1); };
// 24 Dec new Harvest lot plan. Each trade once (a signal / test / line trade in place of the Golden Grid trade of the same key):
//   Golden Grid trades: 0.05 x the factor (hvMul).
//   Signals: Top 0.5, with item 1 0.25; Core 0.2 at 05:00-08:59 PKT, else (and Wide) 0.05 x1.3 aligned.
//   Tests: Break M5 0.1 x the zone-size lot; the Reclaim M5-M6 list 0.2 (item 2 on: dropped); Reclaim New York 0.1 (item 3 on:
//   dropped - taken only when the Golden Grid takes it, at its Golden Grid lot).
//   Item 2: the Community view's Reclaim M5-M6 line (10:00-17:59 PKT) at 0.3, or the trade's Golden Grid lot on Harvest if larger;
//   the result = the Golden Map of the Golden Grid row; the other Reclaim M5-M6 trades at the Golden Grid lot.
//   Item 4: a signal of the view (Top or the Reclaim M5-M6 line) steers every trade but Top for 120 minutes after its entry
//   minute: same side x1.5, against x0.5; only the latest signal counts; a trade in the signal's own minute is not changed by it.
//   Item 5: the factors multiplied, rounded down once to 0.01 (sizeTrades), at least 0.01; the 3% cap on the starting balance.
// paper (item 7): "b0" Bounces at tide 0 at half lot; "t01" trades at tide 0 / 1 with no trade of the same side in the 60
// minutes before at half lot (the Rebound two-close stop is a run of the engine with rtc on, hvPaperRun)
export const HV_NEW = { top: 0.25, rm: 0.3, steerMin: 120, same: 1.5, against: 0.5, top33: 0.33, topAdx: 20, rm45: 0.45, early: [5, 9] as const };
// 31 Dec (team note): from the week of 4 January on a signal's row must have come before the trade's entry. Until then before the trade's own row:
// that is what the demo accounts placed (29 December: four trades at 0.10, their rows came after the signal's)
const SIG_STRICT = Date.parse("2027-01-03T22:00:00Z");
export type HvKind = "Grid" | "Top" | "Core" | "Wide" | "Test" | "Reclaim line";
export type HvPick = { r: Row; lot: number; v1: number | null; kind: HvKind; steer: number; af?: number; lk?: LotCards; fd?: number };
export type HvOld = { oldSig?: boolean; oldTest?: boolean; paper?: "b0" | "t01" };
const keyOf = (r: Row) => r.tk ?? r.key;
const zlOf = (r: Row) => (r.play === 3 ? r.zl?.lot ?? r.rl?.k?.lot ?? 1 : 1);
const minOf = (r: Row) => Math.floor(Date.parse(r.rl?.t0 ?? "") / 60000);
function swOfRow(sw: HvSw, r: Row): HvSw { return sw.tl ? swAt(sw, sw.tl, Date.parse(r.rl?.t0 ?? r.t)) : sw; }   // the switches at its entry minute
export function hvPicks(g: HvG, src: HvSrc, sw0: HvSw, old: HvOld = {}) {
  const mul = hvMul(sw0), at = (r: Row) => swOfRow(sw0, r), ever = (k: HvKey) => sw0[k] || !!sw0.tl?.[k], m = new Map<string, HvPick>(), v1Of = (r: Row) => (r.map == null ? null : r.map - COST);
  for (const r of g.recRows()) if (r.rl?.inR) m.set(keyOf(r), { r, lot: HV_LOTS.gate * mul(r), v1: v1Of(r), kind: "Grid", steer: 1 });
  // 28 Dec setup (4d-4f): the signals left out (not taken at all, also not as the Golden Grid trade of the same key)
  const left = new Set<string>(), pktH = (r: Row) => new Date(Date.parse(r.rl?.t0 ?? "") + PKT).getUTCHours();
  const early = (r: Row) => { const h = pktH(r); return h >= HV_NEW.early[0] && h < HV_NEW.early[1]; };
  // 31 Dec (team note) Wait for the retracement on the signals: not taken at all; a Top left out still steers the lots, as in 4d-4f. The
  // trades booked before RW31_LIVE stay; a what-if for every trade reads every minute
  const rwAll = !sw0.tl?.rw, RW31 = Date.parse(RW31_LIVE) / 60000;
  for (const s of src.wide) {
    const sw = at(s.r);
    if (sw.rw && s.rwx && (rwAll || minOf(s.r) >= RW31)) { left.add(keyOf(s.r)); m.delete(keyOf(s.r)); continue; }
    if (!old.oldSig && ((sw.htop && s.tier === "Top" && !((s.r.h1s?.adx ?? -1) >= HV_NEW.topAdx)) || (sw.hcw && s.tier === "Core" && !early(s.r)) || (sw.hcw && s.tier === "Wide" && early(s.r)))) {
      left.add(keyOf(s.r)); m.delete(keyOf(s.r)); continue; }
    const lot = old.oldSig ? (s.tier === "Top" ? HV_LOTS.top : s.tier === "Core" ? HV_LOTS.core : HV_LOTS.wide) : s.tier === "Top" && sw.htop ? HV_NEW.top33 : s.tier === "Top" && sw.hp1 ? HV_NEW.top : hvSigLot(s.r, s.tier, sw.hp4);
    m.set(keyOf(s.r), { r: s.r, lot, v1: s.v1, kind: s.tier, steer: 1 });
  }
  for (const s of src.tests) {
    const sw = at(s.r);
    if (left.has(keyOf(s.r))) continue;
    if ((sw.hp2 && s.test === "Reclaim M5-M6") || (sw.hp3 && s.test === "Reclaim New York")) continue;
    m.set(keyOf(s.r), { r: s.r, lot: old.oldTest ? HV_LOTS.test * zlOf(s.r) : hvTestLot(s.test, zlOf(s.r)), v1: s.v1, kind: "Test", steer: 1 });
  }
  const view = ever("hp2") || ever("hp4") ? src.view() : null;
  if (ever("hp2") && view) for (const { t, r: r0 } of view.rec) {
    const sw = at(r0); if (!sw.hp2) continue;
    if (left.has(t.key)) continue;
    const h = m.get(t.key), r = h?.kind === "Grid" ? h.r : r0;
    m.set(t.key, { r, lot: Math.max(sw.hrm45 ? HV_NEW.rm45 : HV_NEW.rm, HV_LOTS.gate * mul(r)), v1: v1Of(r), kind: "Reclaim line", steer: 1 });
  }
  if (ever("hp4") && view) {
    // 31 Dec (team note): in the booked record (the demo accounts, the Demo Accounts page) a signal steers only the trades entered after its row
    // had come: the row of a 2-hour Rebound came 93 minutes after its entry and changed the lots of 11 buys that were placed already
    const came = (k: string, m: number) => (src.booked ? seenMs(k, m) : 0);
    const sig = [...view.top.map(({ s, r }) => ({ m: s.min, d: s.side === "sell" ? -1 : 1, at: came(keyOf(r), s.min) })), ...view.rec.map(({ t }) => ({ m: t.min, d: t.side === "sell" ? -1 : 1, at: came(t.key, t.min) }))].sort((a, b) => a.m - b.m);
    for (const p of m.values()) {
      if (p.kind === "Top" || !at(p.r).hp4) continue;
      const s0 = minOf(p.r); let lo = 0, hi = sig.length;   // the latest signal before the trade's minute
      while (lo < hi) { const md = (lo + hi) >> 1; if (sig[md].m < s0) lo = md + 1; else hi = md; }
      const t0 = Date.parse(p.r.rl?.t0 ?? p.r.t), by = t0 >= SIG_STRICT ? t0 : Math.max(t0, seenMs(keyOf(p.r), s0)); while (lo > 0 && sig[lo - 1].at > by) lo--;
      const s = lo > 0 ? sig[lo - 1] : null;
      if (s && s0 - s.m <= HV_NEW.steerMin) { p.steer = s.d === (p.r.side.toLowerCase() === "sell" ? -1 : 1) ? HV_NEW.same : HV_NEW.against; p.lot *= p.steer; }
    }
  }
  // 24 Dec (team, Part 3 A): the hour factor on every trade but Top (Golden Break x1), before the one rounding down
  if (ever("hl")) for (const p of m.values()) if (p.kind !== "Top" && at(p.r).hl) p.lot *= hourF(p.r);
  // 28 Dec setup (4c): Two breakouts open and the Afternoon lots on the Golden Grid trades only, before the one rounding down
  // (af = the Afternoon factor, which the 7% side limit does not read)
  if (ever("bo2") || ever("af")) for (const p of m.values()) if (p.kind === "Grid") { const sw = at(p.r); if (sw.bo2) p.lot *= g.boRaw(p.r); if (sw.af) { p.af = g.afRaw(p.r); p.lot *= p.af; } }
  // 2 Jan 2027: the Fourth day's factor goes along with the trade (the line that sizes the trades multiplies it, the limits read the lot with it)
  if (ever("day4")) for (const p of m.values()) if (p.kind === "Grid" && at(p.r).day4) { const x = g.fdRaw(p.r); if (x !== 1) p.fd = x; }
  // 2 Jan 2027: what the four lot cards read at the entry; the line that sizes the trades asks the guard and multiplies (lot-cards.ts)
  if (LOT_KEYS.some(ever)) for (const p of m.values()) if (p.kind === "Grid") { const sw = at(p.r); if (!LOT_KEYS.some((k) => sw[k])) continue;
    const q = g.lotRead(p.r); if (q) p.lk = { ...q, b2: sw.bo2 ? g.boRaw(p.r) : 1, ...Object.fromEntries(LOT_KEYS.filter((k) => sw[k]).map((k) => [k, true])) }; }
  if (old.paper) {
    const all = [...m.values()].sort((a, b) => minOf(a.r) - minOf(b.r));
    for (const p of all) {
      const tide = p.r.f4?.tide?.n;
      if (old.paper === "b0" && p.r.play === 0 && tide === 0) p.lot *= 0.5;
      if (old.paper === "t01" && (tide === 0 || tide === 1)) {
        const s0 = minOf(p.r), side = p.r.side.toLowerCase();
        if (!all.some((o) => o !== p && o.r.side.toLowerCase() === side && minOf(o.r) < s0 && minOf(o.r) >= s0 - 60)) p.lot *= 0.5;
      }
    }
  }
  if (ever("hp4")) for (const p of m.values()) if (at(p.r).hp4) p.lot = Math.max(0.01, p.lot);
  return m;
}
// a Golden Breakout is in Harvest: its switch at the entry
export const hvBoOn = (sw: HvSw, b: BoRow) => (sw.tl?.hbo ? tlAt(sw.tl.hbo, b.t * 1000) : sw.hbo);
/** the dollars at the first stop of a Golden Breakout in Harvest: $500 with its switch on at the entry, else $300 */
export const hvBoRisk = (sw: HvSw, b: BoRow) => ((sw.tl?.hbo5 ? tlAt(sw.tl.hbo5, b.t * 1000) : sw.hbo5) ? 500 : HV_BO_RISK);
// the whole record since 26 Oct (closed trades)
export const hvRecord = (g: HvG, src: HvSrc, sw: HvSw, old: HvOld = {}): PTrade[] => {
  const from = Math.floor(tradingDayStart(HV_FROM) / 60000), out: PTrade[] = [];
  for (const p of hvPicks(g, src, sw, old).values()) { if (p.v1 == null) continue; const t = ptOf(p.r, p.lot, p.v1); if (t && t.s0 >= from) { if (p.af != null && p.af !== 1) t.lc = p.lot / p.af; if (p.lk) t.lk = p.lk; if (p.fd) t.fd = p.fd; if (hvCap(p, t, sw)) t.bc = ROOM_SET.cap; out.push(t); } }
  // 24 Dec: the closed Golden Breakouts at $300 (plan lot = 300 / (100 x distance), rounded down with the plan); hbo5 = $500 (on from 4 January 2027)
  if (sw.hbo || sw.tl?.hbo) for (const b of src.bo()) if (b.taken && b.x != null) { const t = hvBoOn(sw, b) ? boPT(b, hvBoRisk(sw, b)) : null; if (t && t.s0 >= from) out.push(t); }
  return hvKeep(hvRoom(out, sw), src, sw);
};
/** 2 Jan 2027 (file 5): the limit for the page lot of a Bounce acts on the Golden Grid trades only */
export const hvCap = (p: { kind: string }, t: PTrade, sw: HvSw) => p.kind === "Grid" && t.play === 0 && (sw.tl?.bsz ? tlAt(sw.tl.bsz, t.s0 * 60000) : sw.bsz);
/** 2 Jan 2027: the mark of the Room rule on the trades entered while it is on, with the size on top of the lots */
export const hvRoom = (P: PTrade[], sw: HvSw): PTrade[] => {
  const at = (k: "room" | "size" | "bsz", ms: number) => (sw.tl?.[k] ? tlAt(sw.tl[k], ms) : sw[k]); if (!sw.room && !sw.tl?.room) return P;
  for (const t of P) if (at("room", t.s0 * 60000)) t.rm = { sz: at("size", t.s0 * 60000) ? (at("bsz", t.s0 * 60000) ? ROOM_SET.sizeB : ROOM_SET.size) : 1, a: "harvest" }; return P; };
/** 2 Jan 2027: the trades that stay open over 16:45 New York with their extra time (the card "One more day for strong trades") */
export const hvKeep = (P: PTrade[], src: HvSrc, sw: HvSw): PTrade[] => (sw.omd || sw.tl?.omd ? keepRun(P, src.four, src.d1, (ms) => (sw.tl?.omd ? tlAt(sw.tl.omd, ms) : sw.omd)) : P);
// item 4 in numbers: the signals of the view and the trades it made larger / smaller (closed, since 26 Oct)
export function hvSteerCount(g: HvG, src: HvSrc, sw: HvSw) {
  if (!sw.hp4) return null;
  const from = Math.floor(tradingDayStart(HV_FROM) / 60000), v = src.view(), P = [...hvPicks(g, src, sw).values()].filter((p) => p.v1 != null && minOf(p.r) >= from);
  return { signals: v.top.filter(({ s }) => s.min >= from).length + v.rec.filter(({ t }) => t.min >= from).length, up: P.filter((p) => p.steer > 1).length, down: P.filter((p) => p.steer < 1).length };
}
// item 7 on paper: Harvest's plan as it was (items 1-4 off), the two half-lot lines, and the Rebound two-close stop (rtc on)
export const HV_PAPER: { k: string; label: string }[] = [
  { k: "old", label: "The Harvest plan as before (items 1-4 off)" }, { k: "b0", label: "Bounces at tide 0 at half lot" },
  { k: "t01", label: "Tide 0 / 1 with no trade of the same side in the 60 minutes before at half lot" }, { k: "rtc", label: "The Rebound two-close stop" }];
export function hvPaperRun(data: GoldenData, src: HvSrc, sw: HvSw, k: string, g0: HvG, loading = false): PTrade[] {
  if (k === "old") return hvRecord(g0, src, withSw(sw, { hp1: false, hp2: false, hp3: false, hp4: false }));
  if (k === "b0" || k === "t01") return hvRecord(g0, src, sw, { paper: k });
  const sw2 = withSw(sw, { rtc: true });
  return hvRecord(hvGolden(data, sw2, "all", HV_FROM, "", loading), src, sw2);
}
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
  // 24 Dec new Harvest lot plan, items 1-4
  { k: "hp1", label: "Top signals at 0.25 (24 Dec item 1; without = 0.5)", sw: { hp1: false } },
  { k: "hp2", label: "Reclaim M5-M6 line at 0.3 (24 Dec item 2; without = the Reclaim M5-M6 list at 0.2)", sw: { hp2: false } },
  { k: "hp3", label: "Reclaim New York: no extra lot (24 Dec item 3; without = the test at 0.1)", sw: { hp3: false } },
  { k: "hp4", label: "A signal steers the lots for 120 minutes (24 Dec item 4)", sw: { hp4: false } },
  { k: "hl", label: "Hour lots (24 Dec; without = no hour factor)", sw: { hl: false } },
  { k: "hbo", label: "Golden Breakouts (24 Dec; without = no breakouts)", sw: { hbo: false } },
  // 28 Dec setup (point 4, and its paper lines of point 7)
  { k: "htop", label: "Top 0.33 from H1 ADX 20 (28 Dec; without = Top at 0.25 for every Top signal)", sw: { htop: false } },
  { k: "hcw", label: "Core 05:00-08:59 PKT, Wide outside it (28 Dec; without = both at every hour)", sw: { hcw: false } },
  { k: "bo2", label: "Two breakouts open (28 Dec; without = no factor)", sw: { bo2: false } },
  { k: "af", label: "Afternoon lots (28 Dec; without = the account without the Afternoon lots)", sw: { af: false } },
  // 2 Jan 2027 (team note): on from 4 January 04:00 PKT
  { k: "hrm45", label: "Reclaim M5-M6 line at 0.45 (4 Jan; without = 0.3)", sw: { hrm45: false } },
  { k: "hbo5", label: "Golden Breakouts at $500 (4 Jan; without = $300)", sw: { hbo5: false } },
  { k: "day4", label: "Fourth day (4 Jan; without = no half lots in the early morning after three days in one direction)", sw: { day4: false } },
  { k: "omd", label: "One more day for strong trades (4 Jan; without = every trade closed at 16:45 New York)", sw: { omd: false } },
  { k: "r24", label: "Reclaim 24-hour lot (4 Jan; without = no factor)", sw: { r24: false } },
  { k: "bo3", label: "Three breakouts, double lot (4 Jan; without = x1.25 as with two)", sw: { bo3: false } },
  { k: "m4l", label: "4-hour MACD lot (4 Jan; without = no factor)", sw: { m4l: false } },
  { k: "gx", label: "Grid lots x 1.25 with room (4 Jan; without = no factor)", sw: { gx: false } },
  { k: "zl", label: "Reclaim lot by zone size (off on the board from 28 Dec)", sw: { zl: true } },
  { k: "btL", label: "Bounce target with the $7 lock (off on the board from 28 Dec)", sw: { btL: true } },
  { k: "md", label: "Move-day targets (28 Dec; without = the booked exit)", sw: { md: false } },
];
// 28 Dec (team notes): Harvest's paper forms of the Move-day targets beside the board, by trading day - "p1" = 25 and 9 (Harvest
// before part 1 of the 28 Dec note), "nomd" = without the Move-day targets. One more engine run each; each form at the lot plan
// (3 % cut), after cost; n = the trades whose result or exit minute differs from the board that day (signals keep their Golden
// Signals result either way); per = the board's trades of the period
export const HV_MD_FORMS: { k: "p1" | "nomd"; label: string; sw: Partial<HvSw>; x: HvX }[] = [
  { k: "p1", label: "Move-day targets 25 and 9 (before part 1)", sw: { md: true, mdP: true }, x: { mdU: 25, mdS: 9 } },
  { k: "nomd", label: "Without the Move-day targets", sw: { md: false, mdP: true }, x: {} }];
export function hvMdPaper(data: GoldenData, src: HvSrc, sw: HvSw, per: PTrade[], from: number, to: number, k: "p1" | "nomd") {
  const F = HV_MD_FORMS.find((f) => f.k === k)!, sw2 = withSw(sw, F.sw), g2 = hvGolden(data, sw2, "all", HV_FROM, "", false, F.x);
  const per2 = hvRecord(g2, src, sw2).filter((t) => t.s0 >= from / 60000 && t.s0 < to / 60000), byK = new Map(per2.map((t) => [t.key, t]));
  const dayOf = (T: PTrade[]) => { const d = new Map<string, number>(); for (const t of sizeTrades(T, 1, HV_ACCT, "none", true).T) d.set(t.day, (d.get(t.day) ?? 0) + t.v); return d; };
  const W = dayOf(per), O = dayOf(per2), n = new Map<string, number>();
  for (const t of per) { const o = byK.get(t.key); if (!o || Math.abs(o.v1 - t.v1) >= 0.005 || o.x !== t.x || o.lot !== t.lot) n.set(t.day, (n.get(t.day) ?? 0) + 1); }
  const days = [...new Set([...W.keys(), ...O.keys()])].sort().reverse().map((day) => ({ day, n: n.get(day) ?? 0, with: W.get(day) ?? 0, without: O.get(day) ?? 0 }));
  const sum = (q: "n" | "with" | "without") => days.reduce((a, x) => a + x[q], 0);
  const lose = (q: "with" | "without") => days.filter((d) => d[q] < 0).length, worst = (q: "with" | "without") => days.reduce<{ day: string; usd: number } | null>((a, d) => (d[q] < 0 && (!a || d[q] < a.usd) ? { day: d.day, usd: d[q] } : a), null);
  return { k, label: F.label, days, total: { n: sum("n"), with: sum("with"), without: sum("without") }, trades: { with: per.length, without: per2.length },
    losing: { with: lose("with"), without: lose("without") }, worst: { with: worst("with"), without: worst("without") } };
}
export function hvWithout(data: GoldenData, src: HvSrc, sw: HvSw, c: (typeof HV_CHANGES)[number], loading = false, g0?: HvG) {
  const sw2 = withSw(sw, c.sw ?? {}), same = Object.keys(c.sw ?? {}).every((k) => sw[k as HvKey] === sw2[k as HvKey]);
  if (c.sw && same) return null;   // that change is already off on the board
  // a change of the lot plan only (24 Dec items 1-4, items 15-16) needs no new engine run: the same rows (g0, whole record)
  const lotOnly = Object.keys(c.sw ?? {}).every((k) => k.startsWith("hp") || ["hl", "hbo", "hbo5", "htop", "hcw", "bo2", "af", "day4", "omd", "room", "size", "bsz", "hrm45", "zl", ...LOT_KEYS].includes(k));
  const g = lotOnly && g0 ? g0 : hvGolden(data, sw2, "all", HV_FROM, "", loading);
  return hvRecord(g, src, sw2, c.old ?? {});
}
// which part a trade is (0 Golden Grid, 1-3 Top / Core / Wide, 4 test)
export const hvTier = (src: HvSrc) => {
  const m = new Map<string, number>();
  for (const { r, tier } of src.wide) m.set(r.tk ?? r.key, tier === "Top" ? 1 : tier === "Core" ? 2 : 3);
  for (const { r } of src.tests) m.set(r.tk ?? r.key, 4);
  for (const b of src.bo()) if (b.taken) m.set(b.key, 5);
  return m;
};

// the figures of a period's trades: at the lot plan (1 x) and the $50,000 account at 1.25 x (both from the period start)
// lots (24 Dec, compounding option): "page" = the Harvest lot plan (3 % cut) as before; fixed / ladder / weekly = that line of the
// Harvest account card (its account from the start of the period, 7% side limit, account stop; "acc" is then the same line)
export function hvStats(per: PTrade[], four: GoldenData["four"], tier: Map<string, number>, lots: "page" | AcctMode = "page") {
  if (!per.length) return null;
  const L = lots === "page" ? null : acctLine(per, HV_SPEC, lots, four);
  const S = L ? { T: L.T, capped: L.capped, cut: L.cut, skipped: L.refused.length + L.noStop.length + L.stopped.length } : sizeTrades(per, 1, HV_ACCT, "none", true);
  const st = planStats(S, four, HV_ACCT), acc = L ? st : planStats(sizeTrades(per, HV_X, HV_ACCT, "none", true), four, HV_ACCT);
  const parts = HV_PART.map((_, k) => { const x = S.T.filter((t) => (tier.get(t.key) ?? 0) === k); return { n: x.length, lots: x.reduce((a, t) => a + t.lotS, 0), usd: x.reduce((a, t) => a + t.v, 0), won: x.filter((t) => t.v > 0).length }; });
  const wm = new Map<string, { n: number; usd: number; lots: number; day: Map<string, number> }>();
  for (const t of S.T) { const k = nyWeekOf(t.day), o = wm.get(k) ?? { n: 0, usd: 0, lots: 0, day: new Map() }; o.n++; o.usd += t.v; o.lots += t.lotS; wm.set(k, o); for (const [d, v] of dayMoney(t)) { const q = nyWeekOf(d) === k ? o : wm.get(nyWeekOf(d)); (q ?? o).day.set(d, ((q ?? o).day.get(d) ?? 0) + v); } }
  const weeks = [...wm.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, o]) => ({ k, n: o.n, usd: o.usd, lots: o.lots, worst: Math.min(...o.day.values()), worstDay: [...o.day.entries()].sort((a, b) => a[1] - b[1])[0]?.[0] ?? "" }));
  const won = S.T.filter((t) => t.v > 0).length;
  // the account stop (on equity): the highest closed balance, the $45,000 floor and 10 % below the highest
  const hi = HV_ACCT + acc.eq.cHi, now = HV_ACCT + acc.profit;
  const stop = { hi, floor: HV_FLOOR, floorAway: now - HV_FLOOR, ten: 0.9 * hi, tenAway: now - 0.9 * hi, now, lowest: HV_ACCT + acc.eq.lowest, lowestT: acc.eq.lowestT,
    near10: acc.eq.near10, touched: HV_ACCT + acc.eq.lowest <= HV_FLOOR || acc.eq.near10.usd <= 0 };
  return { st, acc, parts, weeks, won, stop, line: L, T: S.T };
}
