// 30 Dec (team note, point 2): the short board. The switches that are on in a product stand together in a few cards; a card has one ON / OFF
// for all its parts, a tap opens the parts, each with its own. Everything that is off is one closed list, "Switched off". What a part does
// and whether it is on comes from the product's switches (engine.ts GRID_SW, harvest.ts HV_SW, report.ts ALL_FILTERS and the changes made
// on the page, switch-log.ts): the cards only group them.
import { GRID_SW, SWITCH_LOG, type SwitchLogRow, HLSS_LIVE, MD28_LIVE, NEW22_LIVE, NEW22E_LIVE, NEW_LIVE, NYL_LIVE, RTC_LIVE, SETUP28_LIVE, SIG_M15_LIVE } from "../golden-demos/engine";
import { ALL_FILTERS } from "../golden-signals/report";
import { HV_SW } from "../golden-harvest/harvest";
import { isOn } from "../dashboard/switch-fams";
import { nowSw, sinceOf, type SwChange, type SwProduct } from "../golden-demos/switch-log";
import { setOf, type QSw } from "../golden-demos/quarter-switch";
import { M15_DEFAULT } from "../golden-signals/signals";
import { tradingDayOf } from "../trading-day";

export type Set1 = Record<string, boolean>;
/** a part: `on` / `off` = the switches its two buttons set; it is on when every switch of `on` stands so. fix = it can not be turned on here (why). need = another way of that switch: shown only while that switch is on; tests = what our tests say of it, by product */
export type Part = { k: string; label: string; what: string; on: Set1; off: Set1; fix?: string; need?: string; tests?: Partial<Record<SwProduct, string>> };
export type CardDef = { k: string; label: string; parts: Part[]; tests?: Partial<Record<SwProduct, string>> };
const P = (k: string, label: string, what: string, on: Set1 = { [k]: true }, off: Set1 = { [k]: false }, need?: string, tests?: Part["tests"]): Part => ({ k, label, what, on, off, ...(need ? { need } : {}), ...(tests ? { tests } : {}) });
const NYR_TESTS = "Our tests: the new half did something on one day of the ten weeks, together about zero. Not proven.";

const V1 = P("v1", "Golden Flow V1", "Golden Flow stops only the Reclaims against the daily trend");
const PT = {
  sw: P("sw", "New switches B / C / D / E", "three releases and one skip of 16 December"),
  nyr: P("nyr", "NY first hour release", "in the dot Bull to Range or Bear to Range a Reclaim M1-M6 of the New York first hour is taken", undefined, undefined, undefined, { grid: NYR_TESTS, harvest: NYR_TESTS }),
  t4r: P("t4r", "Tide 4 release", "a trade the script skips at tide 4 is taken"),
  s1: P("s1", "No Reclaim H1-H4", "no Reclaim on the charts H1 to H4"),
  wsw: P("wsw", "W", "no Reclaim M1-M6 against the daily trend, 05:45-06:15 PKT"),
  s4: P("s4", "No Rebound 06:00 PKT", "no Rebound entered 06:00-06:59 PKT"),
  s6a: P("s6a", "No Reclaim at tide 0", "only when the day has run 2 H1 ATR or more against it (with 6c)", { s6a: true, s6c: true }, { s6a: false }),
  rw: P("rw", "Wait for the retracement", "05:00-12:59 PKT: no new trade with the trend in the 4 hours after a fresh low (sell) or high (buy) once M30 has turned, until H1 turns too; checked after every other rule, before the Side stop"),
  rws: P("rws", "Wait for the retracement", "05:00-12:59 PKT: no Top, Core or Wide signal with the trend in the 4 hours after a fresh low (sell) or high (buy) once M30 has turned, until H1 turns too; no other signal comes in its place"),
  mt: P("mt", "Market turn", "tide 0-3: no new trade while H1 has turned twice within 6 hours or its dot is Bull to Bear (10:00-02:00 PKT); tide 4: only when both are there"),
  s5a: P("s5a", "Fed day New York", "no new trade 08:00-17:00 New York on a Fed decision day"),
  s5b: P("s5b", "Day after Fed", "no new trade until 08:00 New York the day after"),
  ss: P("ss", "Side stop", "a side whose closed trades of the day are at -$3,000 at the base lot takes no more that day"),
  nyl: P("nyl", "New York lock", "after a very good day, no new trade far from the day's turn while that side's open trades are in minus"),
  s2: P("s2", "Lot x1.3 aligned", "Bounces and Reclaims with the EMA 50 on their side"),
  s6b: P("s6b", "Tide 4 lot x1.13", "every trade at tide 4"),
  hl: P("hl", "Hour lots", "x1.25 entered 01:00-10:59 New York, else x0.75"),
  af: P("af", "Afternoon lots", "from 13:00 PKT x1.5 when the day's five readings agree, else x0.75"),
  day4: P("day4", "Fourth day", "after three finished days in one direction, a trade of that side entered 05:00-09:59 PKT at half the lot"),
  omd: P("omd", "One more day for strong trades", "a trade 0.75 of a usual day or more in front at 16:45 New York and with the daily trend stays one more trading day, its stop half a usual day behind"),
  room: P("room", "Room rule", "on the Ladder line of the account card and on the demo account: the closer the account comes to its stop line, the smaller the new lots; one limit on all open trades in place of the 7% side limit"),
  size: P("size", "All lots x 1.2", "on the $50,000 account: every lot x 1.2, only while the Room rule is on (x 1.3 while the card Bounce limit and size is on)"),
  bsz: P("bsz", "Bounce limit and size", "the page lot of a Golden Grid Bounce at most 2.5 x the base lot (Golden Harvest 2 x), and every lot a little larger while the Room rule is on: Golden Grid x 1.2, Golden Harvest x 1.3 in place of 1.2"),
  b24: P("b24", "Bounce with the 24-hour move", "a Bounce x1.15 with the move of the last 24 hours, x0.69 against it"),
  bo2: P("bo2", "Two breakouts open", "x1.25 while two or more Golden Breakouts are open on that side"),
  qa: P("qa", "Q1a", "after the day's first quiet Reclaim, a Reclaim M1-M6 leaves at its first target", { qa: true, qa4: true }, { qa: false }),
  qb: P("qb", "Q1b", "after it, a Break leaves at its first target"),
  sc: P("sc", "Second close", "a trade $10 against on the first M5 close waits for the second (with the $15 line)", { sc: true, sc15: true }, { sc: false }),
  bt: P("bt", "Bounce target at tide 4", "first target $12"),
  rt: P("rt", "Reclaim target at tide 4", "first target $20, the stop to the entry at $9"),
  md: P("md", "Move-day targets", "on a move day first target $28, the stop to the entry at $12"),
  a1s: P("a1s", "3-zone target", "a Rebound with H4 ADX 20 or more: three times its stop distance, or 4 hours"),
  rtc: P("rtc", "Two-close stop", "a Rebound leaves at the second M5 close beyond its zone stop"),
  s3: P("s3", "Pause after a stalled move", "no Bounce or Reclaim when the day's move has stood still for two hours"),
  hbo: P("hbo", "Golden Breakouts", "the Golden Breakouts inside Golden Harvest, $300 at the first stop ($500 while the card for it is on)"),
  // 2 Jan 2027 (team note): on from 4 January 04:00 PKT; the four lot cards act on the Golden Grid trades only (lot-cards.ts)
  hrm45: P("hrm45", "Reclaim M5-M6 line at 0.45", "in place of 0.3"),
  hbo5: P("hbo5", "Golden Breakouts at $500", "in place of $300 at the first stop"),
  r24: P("r24", "Reclaim 24-hour lot", "a Reclaim x1.25 when the price stands in the better half of the last 24 hours for its side (only with room), x0.75 in the other half"),
  bo3: P("bo3", "Three breakouts, double lot", "x2 in place of x1.25 while three or more Golden Breakouts are open on that side (only with room)"),
  m4l: P("m4l", "4-hour MACD lot", "x1.25 with the newest turn of the 4-hour MACD, at most 24 hours old (only with room), x0.75 against it, at most 12 hours old"),
  gx: P("gx", "Grid lots x 1.25 with room", "every Golden Grid trade x1.25 while fewer than 2, 3 or 4 lots are open on that side (balance of the morning under 1.2 x the start, under 1.5 x, more)"),
  m15: P("m15", "Signals M15 filter", "a Wide signal against the 15-minute chart is held back"),
};
const HP = [P("hp1", "Top signals at 0.25", "item 1 of the plan"), P("hp2", "Reclaim M5-M6 line", "item 2: at 0.3 (0.45 while the card for it is on)"), P("hp3", "Reclaim New York: no extra lot", "item 3"), P("hp4", "A signal steers the lots for 120 minutes", "item 4"),
  P("htop", "Top 0.33", "from H1 ADX 20; under 20 not taken"), P("hcw", "Core and Wide", "Core 05:00-08:59 PKT, Wide outside it")];
export const QUARTER: Part = P("quarter", "Hold a quarter", "a quarter of the lot stays after the first target, its stop at the entry; a change counts from the next trading day");
const one = (p: Part, tests?: CardDef["tests"]): CardDef => ({ k: p.k, label: p.label, parts: [p], ...(tests ? { tests } : {}) });
/** every card, in the order of the board; a product shows the parts that are on in it */
export const CARDS: CardDef[] = [
  one(V1),
  { k: "releases", label: "Releases", parts: [PT.sw, PT.nyr, PT.t4r] },
  { k: "small_stops", label: "Small stops", parts: [PT.s1, PT.wsw, PT.s4, PT.s6a] },
  one(PT.rw, { grid: "Our tests: not proven. On 16 older years about +$10,300 at page lots, better in 10 of 16 years. It works in summer time, in winter time it is about zero.",
    harvest: "Our tests: not proven. Built after the mornings of 30 and 31 December." }),
  one(PT.rws, { signals: "Our tests: not proven. On 16 older years about -$1,000 at page lots. It is there to protect the account." }),
  one(PT.mt, { grid: "Our tests: better than the two old switches in every block of years on two trade books, the same in the ten weeks. Not proven on new days.",
    harvest: "Our tests: better than the two old switches in every block of years on two trade books, the same in the ten weeks. Not proven on new days." }),
  { k: "fed", label: "Fed", parts: [PT.s5a, PT.s5b] },
  { k: "day_protection", label: "Day protection", parts: [PT.ss, PT.nyl] },
  { k: "trend_lots", label: "Trend lots", parts: [PT.s2, PT.s6b] },
  { k: "time_lots", label: "Time lots", parts: [PT.hl, PT.af] },
  one(PT.day4), one(PT.b24), one(PT.bo2),
  { k: "quiet_lines", label: "Quiet-day lines", parts: [PT.qa, PT.qb] },
  one(PT.sc),
  { k: "first_targets", label: "First targets", parts: [PT.bt, PT.rt, PT.md] },
  { k: "rebound_exits", label: "Rebound exits", parts: [PT.a1s, PT.rtc] },
  one(PT.s3),
  { k: "harvest_plan", label: "Harvest lot plan", parts: HP },
  one(PT.hrm45), one(PT.hbo), one(PT.hbo5), one(PT.r24), one(PT.bo3), one(PT.m4l), one(PT.gx), one(PT.omd), one(PT.room), one(PT.size), one(PT.bsz), one(PT.m15), one(QUARTER),
];
/** the switches that stand in no card of a product while they are off, and other settings of a part (one can be on in place of the card's) */
const REST: Part[] = [
  P("dtp", "Double turn pause", "no new trade for some hours when H1 has turned twice within 6 hours"),
  P("bba", "Bull to Bear Asia only", "no new trade 10:00-02:00 PKT while the H1 dot is Bull to Bear"),
  P("qc", "Q1c", "after the day's first quiet Reclaim, a Reclaim M20 / M30 leaves at its first target"),
  P("qd", "Q1d", "a quiet Reclaim at tide 4, 09:00-17:59 PKT, runs on"),
  P("qe", "Q1e", "a Reclaim with a weak H1 ADX and the day against it leaves at its first target"),
  P("na11", "NA 11", "tide 4: no new trade while that side's open trades stand $11 against"),
  P("qt", "Quiet Tide", "no new trade at H1 ADX under 20 and tide 0-1 while the other side is open"),
  P("v1s", "V1 Shanghai volume", "no Bounce M1-M5 against the Shanghai volume, 06:15-07:14 PKT"),
  P("sch", "Second chance", "a losing quiet-market trade entered again at its old price"),
  P("zl", "Reclaim lot by zone size", "a larger lot on a near stop"),
  P("scF", "Second close further against", "the second close only when it is further against than the first"),
  P("gm", "Good-morning Bounces", "first target $25 on a good morning"),
  P("gbl", "Give-back lock", "no new trade after the day gave back $3,000 from its high"),
  P("n1", "Old N1 lock", "no new New York trade once the day is at $10,000"),
  P("c1", "C1 trend day", "a quiet Reclaim M1-M6 runs on when H1 closes at the day's extreme"),
  P("q1", "Q1", "after the day's first quiet Reclaim every Reclaim M1-M6 leaves at its first target"),
  P("t2", "T2", "no Reclaim against the daily trend at tide 2"),
  P("rm", "RM", "rising market"),
  P("tg", "TG", "turn guard"),
  P("btL", "Bounce target: the $7 lock", "the stop to the entry once a Bounce of the $12 target is $7 in front"),
  P("s6a_all", "No Reclaim at tide 0, without the 2 ATR condition", "every Reclaim at tide 0", { s6a: true, s6c: false }, { s6c: true }, "s6a"),
  P("qa_no4", "Q1a without tide 4", "Q1a does not act at tide 4", { qa: true, qa4: false }, { qa4: true }, "qa"),
  P("sc_no15", "Second close without the $15 line", "a first close $15 or more against waits too", { sc: true, sc15: false }, { sc15: true }, "sc"),
];
// not in a product: the note of 30 Dec leaves the signals alone; Hour lots, Side stop, Quiet Tide and Second chance act on the Golden Grid
const NOT: Record<SwProduct, Set<string>> = {
  grid: new Set(["hrm45", "hbo5", "size", "m15"]), harvest: new Set(["ss", "qt", "sch", "m15"]),
  signals: new Set(["rw", "mt", "ss", "hl", "af", "day4", "omd", "room", "size", "bsz", "bo2", "s2", "s6b", "b24", "zl", "qt", "sch", "t2", "rm", "tg", "hbo", "hbo5", "hrm45", "r24", "bo3", "m4l", "gx", "quarter", ...HP.map((x) => x.k)]) };
// a switch that is worked out here but can not be booked by the engine yet
const FIX: Partial<Record<SwProduct, Record<string, string>>> = { grid: { sch: "It can not be turned on yet: a second entry is worked out, not booked." }, harvest: { quarter: "It can not be turned on yet: Golden Harvest has no quarter in its lots." } };

export const BOARD: Record<SwProduct, Record<string, unknown>> = { grid: GRID_SW as unknown as Record<string, unknown>, harvest: HV_SW as unknown as Record<string, unknown>, signals: ALL_FILTERS as unknown as Record<string, unknown> };
/** the switches of a product now, with the two that are kept elsewhere (Hold a quarter, the Signals M15 filter) */
export function stateOf(p: SwProduct, own: SwChange[] | undefined, qsw?: QSw): Record<string, unknown> {
  const f: Record<string, unknown> = { ...BOARD[p], ...(p === "signals" ? { m15: M15_DEFAULT.wide } : {}) }, q = p === "signals" ? null : setOf(qsw?.[p] ?? [], tradingDayOf(Date.now()));
  return { ...nowSw(p, own, f), ...(p === "signals" ? {} : { quarter: !!q && q.pos !== "off" }) };
}
export const standsOn = (f: object, s: Set1) => Object.entries(s).every(([k, v]) => isOn(f, k) === v);
export type PartNow = Part & { now: boolean };
export type CardNow = { k: string; label: string; parts: PartNow[]; now: boolean; tests?: string };
const usable = (p: SwProduct, x: Part) => !NOT[p].has(x.k) && Object.keys(x.on).every((k) => k === "quarter" || k === "m15" || k in BOARD[p]);
const withFix = (p: SwProduct, x: Part): Part => (FIX[p]?.[x.k] ? { ...x, fix: FIX[p]![x.k] } : x);
/** the board of a product: its cards (the parts that are on, or were turned off here by their card or button since the board began) and the list "Switched off" */
export function shortBoard(p: SwProduct, own: SwChange[] | undefined, qsw?: QSw): { cards: CardNow[]; off: PartNow[] } {
  const f = stateOf(p, own, qsw), was = stateOf(p, undefined, qsw), cards: CardNow[] = [], off: PartNow[] = [];
  for (const c of CARDS) {
    const all = c.parts.filter((x) => usable(p, x)).map((x) => ({ ...withFix(p, x), now: !standsOn(f, x.off) }));
    // a part belongs to its card while it is on, and also when it was on at the start of the board and was turned off on the page
    const parts = all.filter((x) => x.now || standsOn(was, x.on)); off.push(...all.filter((x) => !parts.includes(x)));
    if (parts.length) cards.push({ k: c.k, label: c.label, parts, now: parts.some((x) => x.now), ...(c.tests?.[p] ? { tests: c.tests[p] } : {}) });
  }
  for (const x of REST) {
    if (!usable(p, x) || (x.need && !isOn(f, x.need)) || (x.k === "btL" && standsOn(was, x.on))) continue;
    const y = { ...withFix(p, x), now: standsOn(f, x.on) };
    if (y.now) cards.push({ k: x.k, label: x.label, parts: [y], now: true }); else off.push(y);   // turned on: a card of its own
  }
  return { cards, off };
}
/** what the buttons of a card set: off = every part off; on = each part that was on when the card was turned off (a part that was off stays off) */
export function cardSet(c: CardNow, on: boolean, own: SwChange[] | undefined, p: SwProduct): Set1 {
  if (!on) return Object.assign({}, ...c.parts.filter((x) => x.now).map((x) => x.off));
  const last = [...(own ?? [])].reverse().find((x) => x.p === p && x.c === c.k && !x.on), at = last?.at;
  const back = new Set((own ?? []).filter((x) => x.p === p && x.c === c.k && x.at === at && !x.on).map((x) => x.k)), parts = at ? c.parts.filter((x) => Object.keys(x.off).some((k) => back.has(k))) : c.parts;
  return Object.assign({}, ...(parts.length ? parts : c.parts).map((x) => x.on));
}
export const setText = (s: Set1) => Object.entries(s).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v ? 1 : 0}`).join(",");
export const PRODUCTS3: SwProduct[] = ["grid", "harvest", "signals"];
export const NAME3: Record<SwProduct, string> = { grid: "Golden Grid", harvest: "Golden Harvest", signals: "Golden Signals" };
// when a switch came to stand as it does (from the switch log; the ones of 15 to 17 Dec by their day), for the changes before the list of 30 Dec
const D17 = "2026-12-17", S0: Record<SwProduct, Record<string, string>> = {
  grid: { v1: "2026-12-15", sw: "2026-12-16", s1: D17, s2: D17, s4: D17, s5a: D17, s5b: D17, s6a: D17, s6b: D17, t4r: D17, nyr: NEW_LIVE, a1s: NEW_LIVE, b24: NEW_LIVE, qa: NEW22_LIVE, qb: NEW22_LIVE, sc: NEW22_LIVE, bt: NEW22_LIVE, rt: NEW22E_LIVE, wsw: NEW22E_LIVE, nyl: NYL_LIVE, rtc: RTC_LIVE,
    hl: HLSS_LIVE, ss: HLSS_LIVE, bo2: SETUP28_LIVE, af: SETUP28_LIVE, md: MD28_LIVE, zl: SETUP28_LIVE, s3: SETUP28_LIVE, btL: SETUP28_LIVE },
  harvest: { t4r: NEW22_LIVE, s5a: NEW22_LIVE, s5b: NEW22_LIVE, s3: NEW22_LIVE, s4: NEW22_LIVE, s6a: NEW22_LIVE, s1: NEW22_LIVE, qa: NEW22_LIVE, qb: NEW22_LIVE, sc: NEW22_LIVE, bt: NEW22_LIVE, rt: NEW22E_LIVE, wsw: NEW22E_LIVE, nyl: NYL_LIVE, hl: HLSS_LIVE, bo2: SETUP28_LIVE, af: SETUP28_LIVE, md: SETUP28_LIVE,
    zl: SETUP28_LIVE, btL: SETUP28_LIVE, htop: SETUP28_LIVE, hcw: SETUP28_LIVE, hbo: SETUP28_LIVE, hp1: "2026-12-24", hp2: "2026-12-24", hp3: "2026-12-24", hp4: "2026-12-24" },
  signals: { v1: "2026-12-15", sw: "2026-12-16", wsw: NEW22E_LIVE, m15: SIG_M15_LIVE } };
/** since when a part stands as it does: a time (ISO), a day (YYYY-MM-DD), or "" = since before 28 December 2026 */
export function partSince(p: SwProduct, own: SwChange[] | undefined, x: Part, qsw?: QSw): string {
  if (x.k === "quarter") { const L = p === "signals" ? [] : (qsw?.[p] ?? []), today = tradingDayOf(Date.now()), l = L.filter((c) => c.from <= today); return l.length ? l[l.length - 1].from : ""; }
  const t = [...new Set([...Object.keys(x.on), ...Object.keys(x.off)])].map((k) => sinceOf(p, own, k)).filter((v): v is string => !!v).sort(); return t.length ? t[t.length - 1] : (S0[p][x.k] ?? "");
}
/** the name of a switch key in the list of changes */
export const keyLabel = (k: string) => [...CARDS.flatMap((c) => c.parts), ...REST].find((x) => k in x.on || k in x.off)?.label ?? k;
export const cardLabel = (k: string) => CARDS.find((c) => c.k === k)?.label ?? keyLabel(k);
// 31 Dec: the switch log of the connector: the list of the code and the changes kept on the server (switch-store.ts), the newest first
const LOG_WHERE = { grid: "Golden Grid", harvest: "Harvest", signals: "Golden Signals" } as const;
export const switchLog = (own: SwChange[] | undefined): SwitchLogRow[] => [...SWITCH_LOG, ...(own ?? []).map((c): SwitchLogRow => ({ at: c.at, where: LOG_WHERE[c.p], sw: keyLabel(c.k), to: c.on ? "on" : "off", note: c.note ?? "" }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
/** "releases=off,rw=off": cards and parts of a product turned another way, for the connector's what-ifs (never a change of a switch). A card = all
 *  the parts that are on in it; a part off today stays off when its card is asked for */
export function setOfText(p: SwProduct, text: unknown, own: SwChange[] | undefined, qsw?: QSw): Set1 {
  const out: Set1 = {}; if (typeof text !== "string" || !text.trim()) return out;
  const B = shortBoard(p, own, qsw), parts = [...B.cards.flatMap((c) => c.parts), ...B.off], names = [...new Set([...B.cards.map((c) => c.k), ...parts.map((x) => x.k)])];
  for (const kv of text.split(",")) { const [k0, v] = kv.split("=").map((x) => x.trim()), k = k0.replace(/^[cp]:/, ""), c = k0.startsWith("p:") ? undefined : B.cards.find((x) => x.k === k), x = parts.find((y) => y.k === k);
    if ((!c && !x) || (v !== "on" && v !== "off")) throw new Error(`'${kv.trim()}': use a card or part of ${NAME3[p]} with =on or =off, e.g. releases=off. Keys: ${names.join(", ")}`);
    Object.assign(out, c ? (v === "off" ? Object.assign({}, ...c.parts.filter((y) => y.now).map((y) => y.off)) : cardSet(c, true, own, p)) : v === "on" ? x!.on : x!.off); }
  return out;
}
