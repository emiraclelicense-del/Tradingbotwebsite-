// Golden Gate Updated: the data and every number of the page, shared by the page and the website connector (/api/mcp)
import { addSeen, seenOf } from "./seen";
import { boRows, gridTaken, type BoCand, type BoKeep } from "../golden-breakout/breakout";
import { addDay, nyMinuteOfDay, tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";
import { keptLot, keptNow, type Kept } from "./one-more-day";
import { dayCutMs, earlyCutMs } from "../early-close";
import { isBackup, LIVE_FILL } from "../live-fill";
import { BREAK_TFS, pulseRule } from "./h1";
import { isSiteRow } from "./site-rows";
import PULSE from "./pulse.json";
import SWEEP from "./sweep.json";
import ORIGINAL from "./original.json";
import MOVING from "./moving.json";
import KMOVE from "./kmove.json";
import EXIT_FIX from "./exit-times.json";
import MIN_FIX from "./entry-exit-minutes.json";
import D2_ROWS from "./d2-rows.json";
import { ppFigures } from "./paper-lines";
import { mtPart, qAt, qAdd, quarterRun, qTagOf, withT1, type QNow, type QTag, type Quarter } from "./quarter";
import { type QSw, type QZ } from "./quarter-switch";
import { retraceAt } from "./retrace";
import { BSZ_LIVE, GRID_LOT_LIVE, GRID_OMD_LIVE, GRID_ROOM_LIVE, JAN4_LIVE, NYR31_LIVE, OMD_LIVE, ROOM_LIVE, RW31_LIVE, swAt, SW30_LIVE, swOf, tlAt, type SwChange, type SwData, type SwTl } from "./switch-log";
import { ptOf, type STrade } from "./planner";
import { turnAt, type LotCards } from "./lot-cards";
import { FD_SET, inFdHours, lateSide, type Late } from "./fourth-day";
import { alignedAt, atrAt, h4EmaAt, hourBars, lotDown, minutePx, stallAt, t1BeforeStop, tideAt, type FourData } from "./four";
import { RECALC, recalcNote, low6, no1min, bounceOld, bounceRecalc, bounceGuard, olderVersion, bounceSource } from "./recalc-data";
export { recalcNote, low6, no1min, bounceOld, bounceSource };

// The four Golden Gate demo accounts (6-7 Dec): Golden Bounce, Golden Break, Golden Rebound, Golden Reclaim.
// 1) "From the script": Golden Bounce from the TradingView Golden Gate script history (tv_trades BGXI|..., every zone the
//    gate traded, 1 lot at E1, its virtual Golden Run / Strike / Split result) - available from late October.
// 2) "Live demo accounts": every trade the four EAs send to /api/ea-log (trade_entries), from the day they run.

export type Play = "Golden Bounce" | "Golden Break" | "Golden Rebound" | "Golden Reclaim";
export const PLAYS: Play[] = ["Golden Bounce", "Golden Break", "Golden Rebound", "Golden Reclaim"];

// time filter (Pakistan days, like the Golden Gate History page)
export type DayMode = "today" | "yesterday" | "week" | "lastweek" | "7" | "14" | "month" | "lastmonth" | "year" | "lastyear" | "since" | "all" | "custom";
export const DAY_OPTIONS: { value: DayMode; label: string }[] = [{ value: "all", label: "All time" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "week", label: "This week" }, { value: "lastweek", label: "Last week" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "month", label: "This month" }, { value: "lastmonth", label: "Last month" }, { value: "year", label: "This year" }, { value: "lastyear", label: "Last year" }, { value: "since", label: "Since 2 Nov" }, { value: "custom", label: "Date range" }];
export const PKT = 5 * 3600000;
export const pktMidnight = (ms: number) => Math.floor((ms + PKT) / 86400000) * 86400000 - PKT;
export const pktMonthStart = (back: number) => { const d = new Date(Date.now() + PKT); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - PKT; };
export const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;
export const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
export const PAGE = 50;
export const ALL_TFS = ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60", "120", "180", "240"];   // M1 .. H4
export const TF_GROUPS: [string, string[]][] = [["M1–M6", ["1", "2", "3", "4", "5", "6"]], ["M10–M30", ["10", "12", "15", "20", "30"]], ["H1–H4", ["60", "120", "180", "240"]]];
// forex sessions by the trade time, with US / UK summer time (same as the history pages)
export type Session = "asian" | "london" | "newyork";
export const SESSION_LABELS: Record<Session, string> = { asian: "Asian", london: "London", newyork: "New York" };
export const nthSunday = (y: number, m: number, from: number) => { const d = new Date(Date.UTC(y, m, from)); d.setUTCDate(from + ((7 - d.getUTCDay()) % 7)); return d; };
export const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
export const usSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = nthSunday(y, 2, 8), b = nthSunday(y, 10, 1); a.setUTCHours(7); b.setUTCHours(6); return d >= a && d < b; };
export const ukSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = lastSunday(y, 2), b = lastSunday(y, 9); a.setUTCHours(1); b.setUTCHours(1); return d >= a && d < b; };
export const sessionHours = (d: Date) => { const ny = usSummer(d) ? 12 : 13; return { ny, nyEnd: ny + 9, london: ukSummer(d) ? 7 : 8 }; };
export const sessionOf = (iso: string): Session => { const d = new Date(iso), h = d.getUTCHours() + d.getUTCMinutes() / 60, s = sessionHours(d); return h >= s.ny && h < s.nyEnd ? "newyork" : h >= s.london && h < s.ny ? "london" : "asian"; };
export const pktH = (gmt: number) => { const h = ((gmt + 5) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
export const sessionRange = (v: Session) => { const s = sessionHours(new Date()); return v === "newyork" ? `${pktH(s.ny)}–${pktH(s.nyEnd)}` : v === "london" ? `${pktH(s.london)}–${pktH(s.ny)}` : `${pktH(s.nyEnd)}–${pktH(s.london)}`; };
export const pktText = (iso: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) + " PKT" : "—");

// one row of the table, whatever the strategy / source
export type Res = "win" | "be" | "loss" | "open" | "notraded";
export const RES_LABEL: Record<Res, string> = { win: "WIN", be: "BREAKEVEN", loss: "LOSS", open: "OPEN", notraded: "NOT TRADED" };
export const RES_TONE: Record<Res, string> = { win: "gain", be: "open", loss: "loss", open: "be", notraded: "be" };
export const resOf = (v: number | null): Res => (v == null ? "open" : v > 0.5 ? "win" : v < -0.5 ? "loss" : "be");
export type ExitPt = { t: string; px: number | null; fix?: boolean; late?: boolean };   // fix = time recalculated on 1-minute candles; late = see RUN_LATE_NOTE   // 16 Dec "exit point": exit time (ISO UTC) and price
export type ExitPts = { run?: ExitPt; strike?: ExitPt; guard?: ExitPt; t1?: { px: number | null; t: string; hit: boolean | null; fill?: boolean } };   // fill = an open trade's hit found on the 1-minute candles (18 Dec, open trades item 9)   // t1 = the script's first target, its hit time (17 Dec A6b)
export type MapExit = ExitPt & { used: string };   // the exit point of the Golden Map's exit (Run without a Golden Map choice) and which exit it is
// DEMO V1 addendum (16 Dec) "Reclaim lot by zone size": zone-size lot = ZL_K / stop distance (entry to the row's stop, USD),
// never above ZL_MAX, rounded down to 0.01. Replaces the lot used of every Reclaim when the switch is on (accounts 4-7 on the demo).
export const ZL_K = 5.42, ZL_MAX = 3;
export const zoneLotOf = (entry: string, stop: string) => {
  const e = Number(entry), s = Number(stop);
  if (!entry || !stop || !Number.isFinite(e) || !Number.isFinite(s) || e === s) return null;
  const dist = Math.round(Math.abs(e - s) * 1000) / 1000;
  return { dist, lot: Math.floor(Math.min(ZL_MAX, ZL_K / dist) * 100 + 1e-9) / 100 };
};
// 24 Dec (open trades by the Golden Map exit): mo = the Golden Map exit is still running on the 1-minute candles (a second close,
// Bounce / Reclaim target, move-day / good-morning target, Rebound 3-zone target or two-close stop that holds the trade past the
// script's own close and has not left yet); the trade counts as open until that exit, its result stays the script's until then
// q / map0 (28 Dec note, part 2): the quarter held past the first target (quarter.ts); map is then the trade's result with it at the
// lot used (while it is still held: without it), map0 = the Golden Map result without the quarter
export type Row = { rwt?: "hit" | "would" | "old"; alone?: boolean; q?: QTag; map0?: number; sch2?: { from: string; lot: number; t1st: string; exit1: string; v1: number; why: string; open: boolean }; ec?: "cut" | "skip"; ecWas?: number | null; qtd?: "hit" | "would"; qw?: boolean; mo?: boolean; er?: boolean; ls?: number; pp?: { t2: boolean; rm: boolean; tg: boolean }; ssd?: "hit" | "would"; md?: MdTag; rtc?: RtcTag; nyl?: NylTag; nylP?: number[]; es?: number; qd?: QdTag; sc?: ScTag; bt?: BtTag; rt?: RtTag; w?: "hit" | "would"; na?: { on: boolean; avg: number }; b24?: { p: number; m: number }; h1s?: { st: number; dot: string; adx: number | null; turnT: string; turnDir: number }; nyr?: "rel" | "would"; a1?: { on: boolean; v: number | null; t: string; px: number | null; why: string; was: number | null }; a1b?: { v: number; t: string }; gb?: "hit" | "would"; gdx?: { v: number; t: string } | null; spx?: { v: number; t: string } | null; t4?: "rel" | "would"; n1?: "hit" | "would"; q1?: { on: boolean; d: number }; f4?: Four4; zl?: { dist: number; lot: number; was: number }; xp?: ExitPts; mx?: MapExit; swTag?: string; dtr?: string; v1?: boolean; sel?: number | null; selHow?: string; map?: number | null; mapHow?: string; hadx?: number | null; ms?: boolean; tk?: string; rl?: RowRules; guard?: number | null; key: string; play: number; tf: string; side: string; t: string; res: Res; usd: number | null; entry: string; stop: string; exit: string; other: [string, number | string | null][]; move: string; tps: string[];
  tLabel: string; times: [string, string][]; trend: "with" | "against" | null; market: string; pot: string; gate: string; levels: [string, string, boolean][]; exitSub: string[]; moveFor: string; moveAgainst: string; details: string[]; zid: string; strike: number | null; split: number | null };
// 22 Dec (decided) "New York lock": on = the lock skipped the row (off = paper, it would have); k = the ATR setting; day = the
// trading day's closed Golden Map (lot used, after cost) at the last closed minute before the entry; dist = the entry's distance from
// the low (sell) / high (buy) since 07:00 New York in dollars, atr = H1 ATR 14; open = the side's open result then (n trades)
export type NylTag = { on: boolean; k: number; day: number; dist: number; atr: number; open: number; n: number };
export const NYL_KS = [1.5, 1.25, 1] as const;
// 22 Dec note 1 "Rebound two-close stop": a Rebound with the 3-zone target (k3) or on M10 and up; on = the new exit is booked
// (off = paper); v0 / v = the 1-lot result with the old stop / with the new one (null = still open); ed = the emergency distance in
// dollars (the risk shown); nr = the 1-minute replay of the old exit did not give the row's result, so the row is kept as it is
export type RtcTag = { on: boolean; k3: boolean; ed: number; v0: number | null; v: number | null; t: string; px: number | null; why: string; t0: string; px0: number | null; why0: string; nr?: boolean };
// the four switches on one row: pre = taken with the rules before the four switches; hit = the skip switches that act on it;
// al = how many of the 10 charts are on its side (Bounce) / M5 on its side (Reclaim); x13 = aligned, lot x1.3 (switch 2 on)
// switch 6 (tide): tide = how many of the four signs are on the trade's side; td = the signs (daily trend, day run, H1, M15);
// run = the day's run in H1 ATRs (+ up, - down); x113 = lot x1.13 (switch 6b on, tide 4, taken)
export type Tide = { n: number; daily: boolean | null; dayRun: boolean | null; h1: boolean | null; m15: boolean | null; m15c?: string | null; run: number | null };
export type Four4 = { dw?: Rule[]; w0?: Rule[]; t0x?: boolean; tide?: Tide; x113?: boolean; fedClose?: number | null; pre: boolean; hit: Rule[]; would: Rule[]; al: number | null; m5: boolean | null; aligned: boolean; x13: boolean; move: number | null; mins: number | null };
// 18 Dec (open trades window): a live 1-minute candle (m = UTC minute, ms / 60000) and the book of the open trades
export type LiveBar = { m: number; h: number; l: number; c: number };
// 22 Dec part 1 (new Golden Grid switches): qd = the quiet-day line that changed (or would change, off = paper) the Golden Map
// exit: line, on, d = new minus old (1 lot, before cost), was = the label before; sc = second close: d (1 lot) and the paper
// "further against" d (dF), v0 = today's exit on the same 1-minute replay (1 lot, a check against the Map); bt = Bounce target at tide 4: d at the setting, paper d12 / d10 = all tides with $12 / $10
export type QdTag = { line: "Q1a" | "Q1b" | "Q1c" | "Q1d" | "Q1e"; on: boolean; d: number; was: string; t4: boolean };
export type ScTag = { on: boolean; v0: number; d: number; dF: number | null; t: string; why: string; nr?: boolean;
  // 22 Dec evening, item 1: the change under each scope (paper beside the chosen one; 0 = not in that scope)
  dS?: Record<ScScope, number> };
// 22 Dec evening, item 1: where the second close acts. i1 = taken Bounces (tide 3-4) and Reclaims (every tide) on M1-M6 and
// Breaks on every chart (default); ball = the same with Bounces at every tide; t4 = the old scope, M1-M6 at tide 4. Rebounds stay as
// they were (M1-M6 at tide 4) in all three; Bounces / Reclaims on M10 and up keep their zone stop
export type ScScope = "i1" | "ball" | "t4";
export const SC_SCOPES: [ScScope, string][] = [["i1", "Item 1 scope"], ["ball", "Bounces at every tide too"], ["t4", "M1-M6 at tide 4 (old)"]];
// 23 Dec notes 3 / 5 "Move-day targets" and "Good-morning Bounces" (PAPER first): the trade's exit with the $25 first target and
// the step to the entry at $9 (k = the switch it is shown under; a trade under both = "md"); v0 / t0 / why0 = the exit booked without
// it (1 lot, before cost), v / t / why = with it; on = traded (else paper: the booked exit stays)
export type MdTag = { on: boolean; k: "md" | "gm"; v0: number; v: number; t: string; px: number; why: string; t0: string; why0: string };
// the 09:00 PKT reading of a trading day: Move day (score = morning move x daily trend / size) and Good morning (M5 close out of the box)
export type MdMorning = { day: string; a: number | null; b: number | null; move: number | null; trend: number | null; size: number | null; score: number | null; ok: boolean; why: string };
export type GmMorning = { day: string; hi: number | null; lo: number | null; n: number; trend: number | null; ok: boolean; t: string; px: number | null; why: string };
export type BtTag = { on: boolean; v0: number; d: number; d12: number | null; d10: number | null; t: string; why: string; nr?: boolean };
// 22 Dec evening, item 2: the Reclaim target at tide 4 (rtU $20 / $16, stop to the entry at rtL $9 / $7); d169 / d207 = the
// paper lines $16 with $9 and $20 with $7
export type RtTag = { on: boolean; v0: number; d: number; d169: number | null; d207: number | null; t: string; why: string; nr?: boolean };
export type BookSum = { t: number; buy: number; sell: number; play: number[] };
// 18 Dec 22:07 (item 1): after the first target the part out there (Run / Split 1/2, Guard 30 %, as the Golden Map exit) is
// BANKED, only the rest is open. lot = the whole lot; f = the part banked (0 before the target); banked = that part at the first
// target (before cost); openLot = lot x (1 - f); pl = the open part at the price now, after the $17 cost of the WHOLE lot (the cost
// stays with the trade until it closes), so banked + pl = the trade now, after cost
export type BookRow = { r: Row; lot: number; base: number; e: number | null; dir: number; stop: number | null; stopMin: number | null; m5: boolean; pl: number | null; tgt: number | null; t1: number | null; hit: boolean; hitT: string;
  f: number; banked: number; openLot: number; plGross: number | null;
  // 28 Dec note, part 2: q = this line is the quarter of a trade held past its first target (its rest is a line of its own while it
  // is open); whole = the lot of the whole trade when a part of it is a quarter still held
  q?: boolean; whole?: number;
  // 2 Jan 2027 (one-more-day.ts): the part of a trade kept over 16:45 New York, counted from the price then (e), its cost is in the trade's own result
  kp?: Kept };
// lots = the lots still open (after the part banked); lotsAll = the whole lots (the cost); banked = the parts banked at the first targets
export type OpenBook = { n: number; byPlay: number[]; lots: BookSum; lotsAll: BookSum; banked: BookSum; risk: BookSum; riskMin: BookSum; m5n: number; noStop: number; pl: BookSum; tgt: BookSum; noTgt: number; hitN: number;
  px: number | null; pxT: string; rows: BookRow[]; line: BookPt[] };
// a minute of today's open P/L line: UTC ms, total P/L, then buy / sell: P/L, trades, lots open in that minute (the open part only:
// a part banked at the first target leaves at that minute); buyAll / sellAll = the whole lots of those trades (their cost)
export type BookPt = [t: number, v: number, buyPl: number, sellPl: number, buyN: number, sellN: number, buyLots: number, sellLots: number, buyAll: number, sellAll: number];
export const BLANK = { tLabel: "", times: [] as [string, string][], trend: null, market: "", pot: "", gate: "", levels: [] as [string, string, boolean][], exitSub: [] as string[], moveFor: "", moveAgainst: "", details: [] as string[], zid: "", strike: null as number | null, split: null as number | null };
// EA magic -> strategy (Bounce 9983 + the old Strike / Split / Gate builds, Break 9992 + the old Breaker build, Rebound 9990, Reclaim 9991)
export const MAGIC_PLAY: Record<string, number> = { "9983": 0, "9981": 0, "9982": 0, "9988": 0, "9992": 1, "9955": 1, "9990": 2, "9991": 3 };
export const isoOfUnix = (x?: string) => { const v = Number(x); return Number.isFinite(v) && v > 1e8 ? new Date((v > 1e11 ? v : v * 1000)).toISOString() : ""; };


export type ScriptZone = { alone?: boolean; d2?: string; minFix?: string; exitClosed?: boolean; t1x?: string; d100?: boolean; guardSrc?: string; oldVer?: boolean; vinfo?: string; guard?: number | null; guardT?: string; recalc?: string; recalcGap?: number; key: string; tf: string; side: string; touch: string; result: string; entry: string; sl: string; tp: string; vres: string; strike: number | null; split: number | null; run: number | null; candle: string;
  closed: string; limits: string[]; filled: number | null; runs: string; maxMove: number | null; maxAgainst: number | null; trend: string; market: string; adx: number | null; pot: string; gate: string; tpHit: number | null; exitPx: number | null; reason: string; exitT?: string };
// Golden RR Feed script result of one trigger (tv_trades GRB|... / GRC|..., virtual_info = the whole item)
// 10 Dec: Golden Flow (H1 ADX < 20 and the trade against fast M15, both gate inputs) and Golden Pulse (H1 efficiency (12),
// day range from 22:00 UTC / H1 ATR(14)) marks of a Reclaim trigger. Golden_Reclaim v1.40 sends them (fields 30-33); older rows:
// Flow from the gate inputs, Pulse readings recalculated on OANDA 1-minute candles (pulse.json).
export const PULSE_V = PULSE as unknown as Record<string, [number, number]>;
export function flowPulse(key: string, side: string, p: string[]) {
  if (!key.startsWith("GRC|")) return { fl: null, eff: null, drr: null, pu: null, fpSrc: "" };
  if (p.length >= 34 && p[31] !== "") return { fl: p[30] === "1", eff: Number(p[31]), drr: p[32] === "" ? null : Number(p[32]), pu: p[33] === "1", fpSrc: "script" };
  const g = (p[26] ?? "").split(","), adx = Number(g[14]), f = Number(g[5]), dir = side === "buy" ? 1 : -1;
  const fl = g.length >= 15 && g[14] !== "" && g[5] !== "" ? adx < 20 && f === -dir : null;
  const v = PULSE_V[key];
  return { fl, eff: v ? v[0] : null, drr: v ? v[1] : null, pu: v ? pulseRule(v[0], v[1]) : null, fpSrc: v ? "recalculated (OANDA 1-minute)" : "" };
}
// 10 Dec (Part 4): Golden Sweep marks of a Break fill - Golden_Break v1.40 sends them (fields 33-35: high swept, low swept,
// 0 no / 1 would skip / 2 skipped); older rows recalculated on OANDA 1-minute candles (sweep.json, days 22:00-22:00 UTC)
export const SWEEP_V = SWEEP as unknown as Record<string, [number, number]>;
// 11 Dec: a rule change must not rewrite what ran. original.json = the rows of 9 Dec as they ran before the scripts were
// updated (the Fed block was then applied backwards by the script history); the sheets show these, the current rule as a mark.
export const ORIG_V = ORIGINAL as unknown as Record<string, string>;
// Fed block mark: FOMC (14:00 New York) - a time from 30 min after the decision to the daily close 16:45 NY was outside the old
// news block and is blocked by the current rule (built 10 Dec, live from the script update of 10-11 Dec)
export const FOMC_MS = [Date.parse("2026-10-28T18:00:00Z"), Date.parse("2026-12-09T19:00:00Z")];
// 17 Dec switch 5 (Fed rule), New York clock: 5a = the FOMC decision day from 08:00 New York to the end of its trading day
// (17:00 New York); 5b = the trading day after it, from its start (17:00 New York on the Fed day) to 08:00 New York
const FED_DAY = new Set(FOMC_MS.map((f) => tradingDayOf(f))), FED_NEXT = new Set(FOMC_MS.map((f) => tradingDayOf(f + 24 * 3600000)));
export const fedSwitchAt = (ms: number): "Fed day New York" | "Day after Fed" | null => {
  if (!Number.isFinite(ms)) return null;
  const d = tradingDayOf(ms), m = nyMinuteOfDay(ms);
  if (FED_DAY.has(d) && m >= 8 * 60 && m < 17 * 60) return "Fed day New York";
  if (FED_NEXT.has(d) && (m < 8 * 60 || m >= 17 * 60)) return "Day after Fed";
  return null;
};
// the safety close of switch 5a: a trade still open 10 minutes before the decision is closed then
export const fedCloseAt = (entryMs: number, exitMs: number) => FOMC_MS.find((f) => entryMs < f - 10 * 60000 && exitMs > f - 10 * 60000) ?? null;
export const fedMark = (unixS: number | null) => unixS != null && FOMC_MS.some((f) => unixS * 1000 >= f + 30 * 60000 && unixS * 1000 < f + 165 * 60000);
// 11 Dec: THE RULES. "With the rules" = what the demo script takes with every rule on: a trade a rule marks YES is not
// taken (its result stays in the export as the paper result); the moving day ADDS the Bounce RANGING skips it takes. "Without the
// rules" = what the script really traded. Old trigger = Reclaim mark only. Rows from before a rule's switch-on keep their result.
export const COST = 17;
// 23 Dec (base lot note): the Golden Grid's base lot is 0.1 in place of 1, so the figures fit a real account. Unit and display
// only: every lot rule stays; a trade's lot = its lot by the rules x 0.1, rounded down to 0.01, at least 0.01 (as the Harvest
// page and the 100,000 view round). The one-lot figures become 0.1-lot figures (every trade at a flat 0.1). The dollar lines
// of the locks are divided by ten and read the day before that rounding (the full lot / 10), so they stop the same trades.
export const GRID_BASE_LOT = 0.1;
// 28 Dec setup (team, point 2B) "Afternoon lots": the five readings of a trading day, taken once at 13:00 PKT (08:00 UTC) and kept
// to the day's end. Price = the last 1-minute close before 13:00 PKT; each reading 1 buy / -1 sell / 0 nothing:
// 1) price against the last 1-minute close before 05:00 PKT (nothing when the move is under 0.1 x the mean high-low of the last
// 20 closed trading days), 2) against the EMA 200 of the closed H1 candles, 3) against the EMA 20 of the closes of the closed
// trading days, 4) against the middle of the high and low of the last 1,440 1-minute candles, 5) the taken Golden Grid trades
// entered 05:00-12:59 PKT (more buys = buy, more sells = sell). dir = the side all five point to (0 = they do not agree)
export const AF_NAMES = ["Price vs 05:00 PKT", "Price vs H1 EMA 200", "Price vs daily EMA 20", "Price vs 1,440-minute middle", "Taken trades 05:00-12:59 PKT"] as const;
export type AfDay = { day: string; at: string; px: number | null; r: number[]; vals: (number | null)[]; dir: number; buys: number; sells: number };
export const AF_MULT = { with: 1.5, against: 0.75 };
const afSign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
export function afReadings(day: string, four: FourData | null | undefined, d1: GoldenData["d1"], taken: { side: string; t0: number }[]): AfDay {
  const m13 = Math.floor((Date.parse(`${day}T13:00:00Z`) - PKT) / 60000), m5 = Math.floor((Date.parse(`${day}T05:00:00Z`) - PKT) / 60000);
  const px = minutePx(four), hb = hourBars(four), out: AfDay = { day, at: new Date(m13 * 60000).toISOString(), px: null, r: [0, 0, 0, 0, 0], vals: [null, null, null, null, null], dir: 0, buys: 0, sells: 0 };
  if (!px) return out;
  const before = (m: number) => { for (let i = Math.min(m - 1 - px.pb, px.c.length - 1); i >= 0; i--) if (!Number.isNaN(px.c[i])) return px.c[i]; return NaN; };
  const P = before(m13); if (!Number.isFinite(P)) return out;
  out.px = P;
  const dk = Object.keys(d1 ?? {}).filter((k) => k < day).sort(), l20 = dk.slice(-20);
  const dr = l20.length ? l20.reduce((a, k) => a + (d1![k][1] - d1![k][2]), 0) / l20.length : NaN, ref = before(m5);
  if (Number.isFinite(ref) && Number.isFinite(dr)) { out.vals[0] = ref; out.r[0] = Math.abs(P - ref) < 0.1 * dr ? 0 : afSign(P - ref); }
  if (hb) { let e = NaN; for (const b of hb) { if (b.t + 60 > m13) break; e = Number.isNaN(e) ? b.c : (2 / 201) * b.c + (199 / 201) * e; } if (Number.isFinite(e)) { out.vals[1] = e; out.r[1] = afSign(P - e); } }
  { let e = NaN; for (const k of dk) { const c = d1![k][3]; e = Number.isNaN(e) ? c : (2 / 21) * c + (19 / 21) * e; } if (Number.isFinite(e)) { out.vals[2] = e; out.r[2] = afSign(P - e); } }
  { let hi = -Infinity, lo = Infinity, n = 0; for (let i = Math.min(m13 - 1 - px.pb, px.c.length - 1); i >= 0 && n < 1440; i--) { if (Number.isNaN(px.c[i])) continue; n++; hi = Math.max(hi, px.h[i]); lo = Math.min(lo, px.l[i]); }
    if (n === 1440) { out.vals[3] = (hi + lo) / 2; out.r[3] = afSign(P - (hi + lo) / 2); } }
  for (const t of taken) { const m = Math.floor(t.t0 / 60000); if (m >= m5 && m < m13) { if (t.side.toLowerCase() === "buy") out.buys++; else out.sells++; } }
  out.vals[4] = out.buys - out.sells; out.r[4] = afSign(out.buys - out.sells);
  out.dir = out.r.every((x) => x === 1) ? 1 : out.r.every((x) => x === -1) ? -1 : 0;
  return out;
}
export const gridLot = (l: number) => Math.max(0.01, Math.floor(Math.round(l * GRID_BASE_LOT * 10000) / 100 + 1e-9) / 100);
// 24 Dec (team, Part 3 A): the hour factor of a trade = x1.25 when its entry minute is 01:00-10:59 New York (summer time included;
// 11:00-20:59 PKT in winter), else x0.75; Golden Break x1 (no change). Golden Grid (Hour lots) and Golden Harvest (its lot plan)
export const hourF = (r: { play: number; rl?: { t0: string } | null }) => { if (r.play === 1) return 1; const t = Date.parse(r.rl?.t0 ?? ""); if (!Number.isFinite(t)) return 1; const m = nyMinuteOfDay(t); return m >= 60 && m < 660 ? 1.25 : 0.75; };
// the Side stop line at the base lot (24 Dec): -3,000 at 0.1
export const SIDE_STOP_USD = 3000 * GRID_BASE_LOT / 0.1;
export const ONE_LOT = GRID_BASE_LOT;
const ONE = ONE_LOT;
// 18 Dec check, item 4: the new switches of 18 Dec (Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound
// 3-zone target, Bounce 24-hour lot) went live with the deploy of 18 Dec 07:15 UTC. On that trading day a trade really traded
// before it stays as it was (taken, its own lot and exit), and a skipped one is not released; the switch shows them as paper only.
// The days before are the backtest (the switches on every row, as before).
// the Golden Map exit time of a row: its exit point, else the script's close, else its trading day's 16:45 New York close
// the exit a row works with: its exit point's, else (still open) the one its Golden Map label names
export const usedOf = (r: Row): string => { const h = r.mapHow ?? ""; return r.mx?.used ?? (h.startsWith("Strike") ? "Strike" : h.startsWith("Guard") ? "Guard" : h === "Rebound 3-zone target" ? h : "Run"); };
/** 29 Dec: the emergency stop of an open trade that is stopped only by the close of an M5 candle (on touch): with the second close or the Rebound
 *  two-close stop their own, else $20 from the entry as the scripts have it (Guard $15); null = its stop works on touch */
export const emergencyOf = (b: BookRow): number | null => (b.e == null || !b.m5 && b.r.es == null && !b.r.rtc?.on ? null : b.e - b.dir * (b.r.es ?? (b.r.rtc?.on ? b.r.rtc.ed : usedOf(b.r) === "Guard" ? 15 : 20)));
export const rowMapExitMs = (r: Row) => {
  const m = Date.parse(r.mx?.t || ""); if (Number.isFinite(m)) return m;
  const e = Date.parse(r.times.find(([k]) => k.startsWith("Closed"))?.[1] || ""); if (Number.isFinite(e)) return e;
  return dayCutMs(tradingDayOf(Date.parse(r.rl!.t0)));
};
export const NEW_LIVE = "2026-12-18T07:15:00Z";
const NEW_LIVE_MS = Date.parse(NEW_LIVE), NEW_LIVE_DAY0 = tradingDayStart(tradingDayOf(NEW_LIVE_MS));
// 18 Dec reply: the go-live time of each switch on trial (shown on the page and in the connector; a trial counts from it).
// A row of that trading day that fired before it is paper only for that switch ("fired before the switch went live")
export const SWITCH_LIVE: Record<string, string> = { dtp: NEW_LIVE, bba: NEW_LIVE, nyr: NEW_LIVE, a1s: NEW_LIVE, b24: NEW_LIVE };
// 22 Dec (general): the switch log - when each switch of the Golden Grid (and Harvest) was turned on or off on the website
// (UTC). NEW22_LIVE = the time the 22 Dec switches went on the website; they are worked out from 26 Oct (not a trial)
export const NEW22_LIVE = "2026-12-22T12:18:00Z";
const NEW22_MS = Date.parse(NEW22_LIVE);
// the time the team's 22 Dec evening switches (wider second close, Reclaim target at tide 4, W on) went on the website
export const NEW22E_LIVE = "2026-12-22T19:50:00Z";
// 22 Dec (decided) New York lock: the time it went on the website (UTC); worked out from 26 Oct like the 22 Dec switches
export const NYL_LIVE = "2026-12-22T21:20:00Z";
// 22 Dec note 1: the Rebound two-close stop went on the website (UTC); worked out from 26 Oct
export const RTC_LIVE = "2026-12-22T21:32:00Z";
// 23 Dec notes 3 / 5: Move-day targets and Good-morning Bounces went on the Golden Grid page on paper (UTC)
export const MDG_LIVE = "2026-12-23T06:03:00Z";
// 23 Dec note 7 (switch clean-up, no trade changes): the time the merged board went live
export const CLEANUP_LIVE = "2026-12-23T06:03:00Z";
// 24 Dec (team, Part 3): Hour lots (Golden Grid + Harvest) and Side stop (Golden Grid) went on the website (UTC); worked out from 26 Oct
export const HLSS_LIVE = "2026-12-24T07:25:00Z";
// 24 Dec (team, message 1): Quiet Tide and Second chance went on the Golden Grid page on paper (UTC)
export const QTSC_LIVE = "2026-12-24T13:45:00Z";
// 28 Dec setup (team): the four demo accounts start Mon 28 Dec at the open, 04:00 PKT (Sun 23:00 UTC)
export const SETUP28_LIVE = "2026-12-27T23:00:00Z";
// 28 Dec (team note, part 1): Move-day targets 28 and 12 from the trading day that starts at MD28_LIVE (17:00 New York, 22:00
// UTC: the trading day of Mon 28 Dec, open 04:00 PKT); a trade entered on the trading day before it keeps 25 and 9 (a change is
// never made in the middle of a trading day: deployed later than MD28_LIVE, MD28_LIVE moves to the next trading day)
export const MD28_LIVE = "2026-12-27T22:00:00Z";
const MD28_MS = Date.parse(MD28_LIVE), MD28_DAY0 = MD28_MS - 86400000;
export const mdPre28 = (r: Row) => { const t = Date.parse(r.rl?.t0 ?? ""); return t >= MD28_DAY0 && t < MD28_MS; };
// 23 Dec note 4: the Signals M15 filter went on the Golden Signals page (UTC)
export const SIG_M15_LIVE = "2026-12-22T21:55:00Z";
export type SwitchLogRow = { at: string; where: "Golden Grid" | "Harvest" | "Golden Grid + Harvest" | "Golden Signals"; sw: string; to: "on" | "off" | "merged"; note: string };
export const SWITCH_LOG: SwitchLogRow[] = [
  { at: BSZ_LIVE, where: "Golden Grid + Harvest", sw: "Bounce limit and size", to: "on", note: "2 Jan 2027 (team, file 5): the page lot of a Bounce at most 0.25 on Golden Grid and 0.10 on the Golden Grid trades of Golden Harvest, before the Ladder step; every lot x 1.2 on Golden Grid and x 1.3 in place of 1.2 on Golden Harvest, only while the Room rule is on; the Ladder line of the account card and the demo account, new trades only" },
  { at: GRID_ROOM_LIVE, where: "Golden Grid", sw: "Room rule", to: "on", note: "2 Jan 2027 (team, file 3 part C): under 11% room to the stop line every new lot x (room / 11)^4, lots of 0.01 down to 6% room, under it one trade after 5 trading days without one; one limit on the money at the stops of all open trades in place of the 7% side limit; the Ladder line of the $100,000 account card and the demo account" },
  { at: GRID_LOT_LIVE, where: "Golden Grid", sw: "Reclaim 24-hour lot · Three breakouts, double lot · 4-hour MACD lot · Grid lots x 1.25 with room", to: "on", note: "2 Jan 2027 (team, file 3 part A): the four lot cards with their guard: a lot is raised only while fewer than 2 lots (balance of the morning under $120,000), 3 (under $150,000) or 4 are open on that side; the Ladder line of the $100,000 account card and the demo account" },
  { at: GRID_OMD_LIVE, where: "Golden Grid", sw: "One more day for strong trades", to: "on", note: "2 Jan 2027 (team, file 3 part B): as on Golden Harvest; a quarter still held at 16:45 New York with the three conditions true stays with it" },
  { at: OMD_LIVE, where: "Harvest", sw: "One more day for strong trades", to: "on", note: "2 Jan 2027 (team, part B): a trade 0.75 of a usual day or more in front at 16:45 New York and with the daily trend stays one more trading day, its stop half a usual day behind" },
  { at: ROOM_LIVE, where: "Harvest", sw: "Room rule · All lots x 1.2", to: "on", note: "2 Jan 2027 (team, file 2): the stop line 12% under the highest closed balance, at least $45,000; under 9.5% room every new lot x (room / 9.5)^4; one limit on the money at the stops of all open trades in place of the 7% side limit; the Ladder line of the $50,000 account card and the demo account" },
  { at: JAN4_LIVE, where: "Harvest", sw: "Reclaim M5-M6 line at 0.45 · Golden Breakouts at $500", to: "on", note: "2 Jan (team): in place of 0.3 and of $300 at the first stop; the demo account from Mon 4 Jan 04:00 PKT, the page on every day since 26 October" },
  { at: JAN4_LIVE, where: "Harvest", sw: "Reclaim 24-hour lot · Three breakouts, double lot · 4-hour MACD lot · Grid lots x 1.25 with room", to: "on", note: "2 Jan (team, part A): four lot cards with one guard on the Golden Grid trades of Golden Harvest; a lot is raised only while fewer than 2 lots (balance of the morning under $60,000), 3 (under $75,000) or 4 are open on that side; only the lot changes: the 7% side limit reads the lot without them; the demo account from Mon 4 Jan 04:00 PKT" },
  { at: SETUP28_LIVE, where: "Golden Grid + Harvest", sw: "Reclaim lot by zone size", to: "off", note: "28 Dec setup (3a / 4a): off on the page and the demo accounts; worked out and shown (switch card)" },
  { at: SETUP28_LIVE, where: "Golden Grid", sw: "3 · Pause after a stalled move", to: "off", note: "28 Dec setup (3b): off on the Golden Grid (stays on in Golden Harvest, 4g); worked out and shown" },
  { at: SETUP28_LIVE, where: "Golden Grid + Harvest", sw: "Bounce target at tide 4 · the $7 lock", to: "off", note: "28 Dec setup (3c / 4b): the $12 target stays on, its $7 lock off" },
  { at: MD28_LIVE, where: "Golden Grid + Harvest", sw: "Move-day targets 28 and 12", to: "on", note: "28 Dec (team note, part 1): first target $28 in place of $25, the stop to the entry once $12 in front in place of $9 (Strike, Run and Guard); line 0.2, entries before 18:00 PKT, the same trades, labels and lots; from the open of Mon 28 Dec 04:00 PKT" },
  { at: SETUP28_LIVE, where: "Harvest", sw: "Move-day targets", to: "on", note: "28 Dec (team note 1): with the Golden Grid's settings (line 0.2, first target $25, stop to the entry at $9, entries before 18:00 PKT) on Harvest's Golden Grid trades, as the switch card works it out; signals, tests, breakouts and every lot as they are; the demo account the same exits" },
  { at: SETUP28_LIVE, where: "Golden Grid", sw: "Move-day targets", to: "on", note: "28 Dec setup (3e): on with its settings (line 0.2, first target $25, stop to the entry at $9, entries before 18:00 PKT)" },
  { at: JAN4_LIVE, where: "Golden Grid + Harvest", sw: "Fourth day", to: "on", note: "2 Jan 2027 (team): after three finished trading days that all closed in one direction, a trade of that side entered 05:00-09:59 PKT at half the lot (Golden Harvest: its Golden Grid trades only); no trade is skipped, no stop and no exit changes" },
  { at: NYR31_LIVE, where: "Golden Grid + Harvest", sw: "NY first hour release", to: "on", note: "31 Dec (team): a Reclaim M1-M6 of the New York first hour is let through in the dot Bear→Range too, not only in Bull→Range; every other rule can still refuse it; demo accounts: new trades from that minute, the pages: every day since 26 October" },
  { at: RW31_LIVE, where: "Golden Grid + Harvest", sw: "Wait for the retracement", to: "on", note: "31 Dec (team): its point 3 goes out (the price less than 0.3 of a usual day above the low / under the high); the six other points stay. New: in Golden Harvest also its Top, Core and Wide signals; new trades from that minute, on the pages and the demo accounts" },
  { at: RW31_LIVE, where: "Golden Signals", sw: "Wait for the retracement", to: "on", note: "31 Dec (team): the Top, Core and Wide signals, page and demo account: a skipped signal is not sent, no other one comes in its place and no count changes; the tests are not touched" },
  { at: SW30_LIVE, where: "Golden Grid + Harvest", sw: "Wait for the retracement", to: "on", note: "30 Dec (team, 1): no new trade with the trend just after a fresh low (sell) or high (buy) while M30 has turned, 05:00-12:59 PKT; checked after every other rule and before the Side stop; new trades from that minute, on the pages and the demo accounts" },
  { at: SW30_LIVE, where: "Golden Grid + Harvest", sw: "Market turn", to: "on", note: "30 Dec (team, 1b): in place of Double turn pause and Bull to Bear Asia only: tide 0-3 skipped with either sign, tide 4 only with both" },
  { at: SW30_LIVE, where: "Golden Grid + Harvest", sw: "Double turn pause · Bull to Bear Asia only", to: "off", note: "30 Dec (team, 1b): their two signs are read by Market turn" },
  { at: SW30_LIVE, where: "Golden Grid + Harvest", sw: "Q1c · Q1d · Q1e", to: "off", note: "30 Dec (team, 1c): also on Golden Signals; Q1a and Q1b stay on" },
  { at: SETUP28_LIVE, where: "Golden Grid + Harvest", sw: "Two breakouts open", to: "on", note: "28 Dec setup (2A / 3d / 4c): lot x1.25 when two or more taken Golden Breakouts on the trade's side are open at its entry minute; Golden Harvest: its Golden Grid trades only" },
  { at: SETUP28_LIVE, where: "Golden Grid + Harvest", sw: "Afternoon lots", to: "on", note: "28 Dec setup (2B / 3f / 4c): from 13:00 PKT x1.5 when the day's five readings all point to the trade's side, else x0.75; the 7% side limit reads the lot without it" },
  { at: SETUP28_LIVE, where: "Harvest", sw: "Top 0.33 from H1 ADX 20 · Core 05:00-08:59 PKT · Wide outside", to: "on", note: "28 Dec setup (4d-4f): a signal left out is not taken at all (also not as a Golden Grid trade); a Top left out still steers the lots for 120 minutes" },
  { at: SETUP28_LIVE, where: "Golden Signals", sw: "Account: Top 0.66 from H1 ADX 20 · Core 05:00-08:59 PKT · Wide outside", to: "on", note: "28 Dec setup (5): the account only - the lists keep every signal and what is sent to the community does not change" },
  { at: SETUP28_LIVE, where: "Golden Grid + Harvest", sw: "Booked exit without a script result", to: "on", note: "28 Dec setup (10a): a trade the script did not close leaves the open trades, lots, profit, risk and minute line at its booked exit (the five early-close buys of 24 Dec at 18:30 UTC)" },
  { at: QTSC_LIVE, where: "Golden Grid + Harvest", sw: "Early close", to: "on", note: "24 Dec (team, message 3): on a day in the early-close list (26 Nov 14:30, 27 Nov 14:45, 24 Dec 13:45 New York) every open trade of Golden Grid, Golden Signals and Golden Harvest leaves 15 minutes before the end of trading at the open of that minute; no new trade after that minute; other days keep 16:45" },
  { at: QTSC_LIVE, where: "Golden Grid", sw: "Quiet Tide", to: "off", note: "24 Dec (team, message 1): H1 ADX under 20, tide 0 or 1, a taken trade of the other side open = not taken; checked just before the Side stop; worked out and shown, nothing booked" },
  { at: QTSC_LIVE, where: "Golden Grid", sw: "Second chance", to: "off", note: "24 Dec (team, message 1): a losing taken trade (H1 ADX under 20, left before its first target) is entered again at its old entry price the same trading day before 16:30 New York; full lot, Side stop ignored; nothing booked" },
  { at: HLSS_LIVE, where: "Golden Grid + Harvest", sw: "Hour lots", to: "on", note: "24 Dec (team, Part 3 A): entry 01:00-10:59 New York lot x1.25, else x0.75, Golden Break unchanged; Golden Grid: the final lot x the factor, nearest 0.01, at least 0.01; Harvest: one more factor before the rounding down (Top unchanged); Golden Signals unchanged" },
  { at: HLSS_LIVE, where: "Golden Grid", sw: "Side stop", to: "on", note: "24 Dec (team, Part 3 B): a side's closed trades of the trading day (lot used, after cost, from their final exit minute) at -$3,000 or below at the base lot 0.1 = no more trades on that side that day; checked last; Harvest and Golden Signals unchanged" },
  ...([["No Reclaim at tide 0", "6a + 6c: a Reclaim at tide 0 is skipped only when the day has run 2.0 H1 ATR or more against it"],
    ["Q1a quiet day", "Q1a + Q1a at tide 4: every tide but 0, not when strong"],
    ["Second close", "second close + the $15 line, with the 22 Dec evening scope"],
    ["Bounce target at tide 4", "the $12 target + the $7 lock"],
    ["Fed", "5a + 5b: no new entry from 08:00 New York on the Fed decision day to 08:00 New York the next day"]] as const)
    .map(([sw, note]): SwitchLogRow => ({ at: CLEANUP_LIVE, where: "Golden Grid + Harvest", sw, to: "merged", note: `23 Dec note 7 (clean-up, no trade changes): ${note}; off on Golden Signals where its parts are off` })),
  { at: MDG_LIVE, where: "Golden Grid", sw: "Move-day targets", to: "off", note: "23 Dec note 3: move day at 09:00 PKT (score above 0.2); Bounces / Reclaims M1-M6 with the daily trend, tide 2-4, 09:00-17:59 PKT: $25 target, stop to the entry at $9; worked out and shown, not traded" },
  { at: MDG_LIVE, where: "Golden Grid", sw: "Good-morning Bounces", to: "off", note: "23 Dec note 5: good morning = M5 close out of the 06:00-06:59 PKT box with the daily trend by 09:00 PKT; Bounces M1-M6 at tide 4 with the trend from 09:00 PKT: $25 / $9 in place of $12 / $7; worked out and shown, not traded" },
  { at: SIG_M15_LIVE, where: "Golden Signals", sw: "Signals M15 filter · Wide signals", to: "on", note: "23 Dec note 4: a Wide-tier signal is not sent when the last closed M15 candle closed against its side of the M15 EMA 50; Top, Core, Reclaim M5-M6, Golden Grid and Golden Harvest unchanged" },
  { at: SIG_M15_LIVE, where: "Golden Signals", sw: "Signals M15 filter · Reclaim New York and Break M5 tests", to: "off", note: "23 Dec note 4: the same rule, worked out and shown, not applied" },
  { at: RTC_LIVE, where: "Golden Grid", sw: "Rebound two-close stop", to: "on", note: "22 Dec note 1: Rebounds with the 3-zone target and on M10 and up: 2 M5 closes beyond the zone stop, emergency 1.5 x; Golden Signals and Harvest unchanged" },
  { at: NYL_LIVE, where: "Golden Grid + Harvest", sw: "New York lock", to: "on", note: "22 Dec (decided): day line 60,000 (6,000 at the base lot 0.1 from 23 Dec), 1.5 x H1 ATR; Golden Signals unchanged" },
  ...["Double turn pause", "Bull→Bear Asia only", "NY first hour release", "Rebound 3-zone target"].map((sw): SwitchLogRow => ({ at: NEW_LIVE, where: "Golden Grid", sw, to: "on", note: "18 Dec v2, on trial" })),
  { at: NEW_LIVE, where: "Golden Grid", sw: "Bounce with the 24-hour move", to: "on", note: "18 Dec v4, on trial" },
  ...["Q1a quiet-day line", "Q1a at tide 4", "Q1b quiet-day line", "Q1c quiet-day line", "Q1d quiet-day line", "Q1e quiet-day line", "Second close", "Bounce target at tide 4"].map((sw): SwitchLogRow => ({ at: NEW22_LIVE, where: "Golden Grid + Harvest", sw, to: "on", note: "22 Dec, worked out from 26 Oct" })),
  ...["W against the daily trend", "NA 11", "Second close, further against"].map((sw): SwitchLogRow => ({ at: NEW22_LIVE, where: "Golden Grid + Harvest", sw, to: "off", note: "22 Dec, off" })),
  { at: NEW22E_LIVE, where: "Golden Grid + Harvest", sw: "Second close · wider scope (item 1)", to: "on", note: "22 Dec evening, item 1: Bounces M1-M6 tide 3-4, Reclaims M1-M6 every tide, Breaks every chart" },
  { at: NEW22E_LIVE, where: "Golden Grid + Harvest", sw: "Reclaim target at tide 4", to: "on", note: "22 Dec evening, item 2: $20 target, stop to the entry at $9" },
  { at: NEW22E_LIVE, where: "Golden Grid + Harvest", sw: "W against the daily trend", to: "on", note: "22 Dec evening, item 4: on as a trial; also not taken on the signals" },
  ...["Tide 4 release", "5a Fed day New York", "5b Day after Fed", "3 Pause after a stalled move", "4 No Rebound 06:00 PKT", "6a No Reclaim at tide 0", "1 No Reclaim H1-H4"].map((sw): SwitchLogRow => ({ at: NEW22_LIVE, where: "Harvest", sw, to: "on", note: "22 Dec item 14" })),
];
export const PRE_LIVE_NOTE = "not applied (fired before the switch went live, 18 Dec 07:15 UTC = 12:15 PKT)";
// the Golden Grid page's switch defaults (the Golden Dashboard uses the same, so its totals add up to the Golden Grid page)
// 28 Dec setup (team, point 3): Reclaim lot by zone size (zl), 3 Pause after a stalled move (s3) and the $7 lock of the Bounce
// target at tide 4 (btL) off, on paper (the switch cards); Move-day targets (md) from paper to on
export const GRID_SW = { hl: true, ss: true, v1: true, sw: true, zl: false, c1: false, s1: true, s2: true, s3: false, s4: true, s5a: true, s5b: true, s6a: true, s6b: true, s6c: true, t4r: true,
  v1s: false, n1: false, q1: false, dtp: false, dtN: 8, gbl: false, dtm: "clear" as const, bba: false, nyr: true, a1s: true, b24: true, d2: false,
  // 22 Dec part 1: quiet-day lines Q1a-Q1e, second close, Bounce target at tide 4 on; W and NA 11 off (on paper)
  qa: true, qa4: true, qb: true, qc: false, qd: false, qe: false, sc: true, scT: "i1" as ScScope, scN: 2, sc15: true, scF: false, bt: true, btU: 12, btT: "4" as "4" | "all", btL: false, rt: true, rtU: 20, rtL: 9, wsw: true, na11: false,
  // 22 Dec (decided) New York lock: on, day line $60,000, 1.5 x H1 ATR
  nyl: true, nylD: 60000, nylK: 1.5,
  // 22 Dec note 1: Rebound two-close stop on, 2 closes, emergency 1.5 x the zone distance
  rtc: true, rtcN: 2, rtcE: 1.5,
  // 23 Dec notes 3 / 5: Move-day targets and Good-morning Bounces on PAPER (worked out and shown, not traded)
  md: true, mdP: true, mdLn: 0.2, mdU: 28, mdS: 12, mdE: 780, gm: false, gmP: true, gmU: 25, gmS: 9,
  // 23 Dec lines T2 / RM / TG: off
  t2: false, rm: false, tg: false,
  // 24 Dec (team, message 1): Quiet Tide (gate) and Second chance (event) on PAPER; Second chance with the full lot, Side stop ignored
  qt: false, qtP: true, sch: false, schP: true, schH: false, schO: false,
  // 28 Dec setup (team, demo accounts from Mon 28 Dec): Two breakouts open and Afternoon lots on
  bo2: true, af: true, day4: true,   // day4 (2 Jan 2027, team note): the lot card "Fourth day" (fourth-day.ts)

  // 30 Dec (team note): Wait for the retracement and Market turn on (in place of dtp and bba), Q1c, Q1d and Q1e off; for new trades from
  // SW30_LIVE (switch-log.ts; the pages: on every day, the demo accounts: from that minute on)
  rw: true, mt: true,
  // 2 Jan 2027 (team note, files 3 and 5), on the Ladder line of the $100,000 account card and on the demo account only (acct-lines.ts gridPlan): the four lot
  // cards with their guard, One more day, the Room rule, the limit for Bounces with the size x 1.2
  r24: true, bo3: true, m4l: true, gx: true, omd: true, room: true, bsz: true };
/** the Golden Grid's switches that act on its account line only */
export const GRID_ACCT_SW = ["r24", "bo3", "m4l", "gx", "omd", "room", "bsz"] as const;
// 22 Dec item 6: the names of the Golden Grid switches that changed a taken row (its entry, exit or lot), for the chart marks
export const swNames = (r: Row): string[] => [
  r.t4 === "rel" ? "Tide 4 release" : "", r.nyr === "rel" ? "NY first hour release" : "", r.a1?.on ? "Rebound 3-zone target" : "", r.q1?.on ? "Q1" : "",
  r.qd?.on ? r.qd.line : "", r.sc?.on && r.sc.d ? "Second close" : "", r.bt?.on && r.bt.d ? "Bounce target" : "", r.rt?.on && r.rt.d ? "Reclaim target" : "", r.b24 && r.b24.m !== 1 ? `24-hour lot x${r.b24.m}` : "",
].filter(Boolean);
export const preLive = (r: Row) => { const t = Date.parse(r.rl?.t0 ?? ""); return t >= NEW_LIVE_DAY0 && t < NEW_LIVE_MS; };
export const RULES = ["Rule 1", "Golden Flow", "Golden Flow V1 released", "Golden Pulse", "Golden Sweep", "News rule", "Moving day", "Old trigger", "New York first hour", "Late hours", "Break switch A", "Break switch B", "Clear 15-minute trend", "Cold brake", "Release B", "Release C", "Skip D", "Release E", "Held by release", "Reclaim H1-H4", "Pause: move stalled", "Rebound 06:00 PKT", "Fed day New York", "Day after Fed", "Tide 0 Reclaim", "V1 Shanghai volume", "N1 New York lock", "Tide 4 release", "Double turn pause", "Market turn", "Give-back lock", "Wait for the retracement", "Side stop", "Quiet Tide", "Early close", "7% side limit", "Room: lot under 0.01", "Room: limit", "Account stop", "Bull→Bear Asia only", "NY first hour release", "W against the daily trend", "NA 11", "New York lock", "T2 against the daily trend at tide 2", "RM rising market", "TG turn guard"] as const;
export type Rule = (typeof RULES)[number];
export const SWITCH_ON = "11 Dec 2026 14:00 UTC (19:00 PKT)";
export const SW_ON = "page: every row, toggle New switches (on by default); demo EAs: from their start";
export const PZ_ON = "14 Dec 2026 14:00 UTC (19:00 PKT)";
export const FOUR_ON = "page and connector: every row, own toggle each (on by default); demo bots: from 21 Dec only if the 18 Dec test confirms";
export const RULE_INFO: Record<Rule, [string, string, string]> = {   // play, what, on from
  "Rule 1": ["Golden Bounce", "skips", "11 Dec 2026 14:00 UTC (it acts only Sunday 19:00-22:00 New York: first 13 Dec)"],
  "Golden Flow": ["Golden Reclaim", "skips", SWITCH_ON],
  "Golden Flow V1 released": ["Golden Reclaim", "takes back a Reclaim that Golden Flow alone stopped when it goes WITH the daily trend (EMA 20 vs EMA 50 of the daily closes, last completed day)", "page: every row, switch Golden Flow V1 (on by default); script: Golden_Reclaim v1.43 from its update (older rows: their result if taken)"],
  "Golden Pulse": ["Golden Reclaim", "skips", SWITCH_ON],
  "Golden Sweep": ["Golden Break", "skips", SWITCH_ON],
  "News rule": ["Break / Rebound / Reclaim", "skips", "60 min before / 30 min after, FOMC to 16:45 New York: in the scripts since the 10 Dec update (older rows: mark only)"],
  "Moving day": ["Golden Bounce", "takes", SWITCH_ON],
  "Old trigger": ["Golden Reclaim", "skips (more than 72 h from the break to the trigger)", `${PZ_ON} (mark only before)`],
  "New York first hour": ["Bounce / Break / Reclaim", "pauses 08:00-09:00 New York", PZ_ON],
  "Late hours": ["Bounce / Break / Rebound", "pauses 16:00-19:00 New York", PZ_ON],
  "Break switch A": ["Golden Break", "skips (gate reason DON'T FIGHT)", PZ_ON],
  "Break switch B": ["Golden Break", "skips (gate reason P4)", PZ_ON],
  "Clear 15-minute trend": ["Golden Bounce", "skips (clear M15 trend against the Bounce)", PZ_ON],
  "Cold brake": ["Golden Bounce", "mark only (last 5 Bounce days below zero)", "mark only (nothing skipped)"],
  "Release B": ["Golden Bounce", "switch B, TOP-inside release: takes a TOP inside zone stopped only by the ranging skip (H1 ADX under 20)", SW_ON],
  "Release C": ["Golden Bounce", "switch C, M20 / M30 in a full range: takes an M20 / M30 zone stopped only by the ranging skip when H4 ADX is under 20 too", SW_ON],
  "Skip D": ["Golden Break", "switch D, Break range rule: skips a Break when H1 ADX and H4 ADX are under 20 and it goes against the daily reading", SW_ON],
  "Release E": ["Golden Reclaim", "switch E, Golden Pulse exception: takes a Reclaim released by Golden Flow V1 and stopped only by Golden Pulse, WITH the daily reading, H1 ADX and H4 ADX under 20", SW_ON],
  "Held by release": ["Golden Bounce", "skips: a trade released by switch B / C was still running on the chart (the bot's own one-trade limit)", SW_ON],
  "Reclaim H1-H4": ["Golden Reclaim", "four switches, switch 1: skips a Reclaim on H1, H2, H3 or H4", FOUR_ON],
  "Pause: move stalled": ["Bounce / Reclaim", "four switches, switch 3: skips a trade WITH the day's move (22:00 UTC day) when that move is 4.5 x H1 ATR or more and the day's low (sell) / high (buy) was made 120 minutes or more before the entry", FOUR_ON],
  "Rebound 06:00 PKT": ["Golden Rebound", "four switches, switch 4: skips a Rebound with entry 01:00-01:59 UTC (06:00-06:59 PKT)", FOUR_ON],
  "Fed day New York": ["All four plays", "switch 5a (Fed rule): on an FOMC decision day no new entry from 08:00 New York to 17:00 New York (end of the trading day); a trade still open 10 minutes before the decision is closed then (closed before Fed)", "page and connector: on by default; demo bots: from 21 Dec only if the test confirms"],
  "Tide 0 Reclaim": ["Golden Reclaim", "switch 6a (tide): skips a Reclaim with tide 0 (with 6c, on by default from 17 Dec evening: only when the day ran 2.0 H1 ATR or more against the trade) = none of the four signs on its side at the entry (daily trend EMA 20 / 50; the day's run from the 18:05 New York open of 1 x H1 ATR or more; H1 close against its EMA 50; M15 close against its EMA 50). Switch 6b gives the tide 4 trades lot x1.13", "page and connector: on by default (17 Dec), with 6b"],
  "V1 Shanghai volume": ["Golden Bounce M1-M5", "17 Dec: direction = the sign of the sum over the 1-minute candles 01:00-01:14 UTC of sign(close - open) x tick volume; when not 0, a Bounce M1-M5 entered 01:15-02:14 UTC on the side against it is skipped", "page and connector: off by default (followed)"],
  "N1 New York lock": ["every play", "17 Dec: no new entry 08:00-17:00 New York when the trading day's closed Golden Map profit (lot used, after cost, trades closed by the entry minute) is $10,000 or more at the base lot 0.1 (read before rounding the lots; was $100,000 at the base lot 1)", "page and connector: off by default (followed)"],
  "Tide 4 release": ["every play", "17 Dec: a row skipped with SKIP RANGING, New York first hour or SKIP (pot closed) at tide 4 is taken (its lot, its Golden Map exit) when no row of the same chart and order block was taken by the live rules before its entry or in the same minute (24 Dec; until then: at any time) and no on Fed switch is in its window (08:00 New York on the Fed day to 08:00 New York the next day); 24 Dec: decided at the entry, a row still running is taken and open from its entry minute", "page and connector: on by default"],
  "Double turn pause": ["every play", "18 Dec v2: H1 structure UP when an H1 close is above the highest high of the previous N closed H1 candles (N = 8, a setting), DOWN when below their lowest low, else as before (H1 candles from 1 Oct); a turn = a change at that H1 close; a turn within 6 hours of the one before (double turn) = no new entry until clear (the default: to the close of the first H1 candle after the double-turn candle whose dot has no arrow, at least 4 hours, at most 24 hours) or for 4 hours (a setting); a new double turn inside starts it again; open trades run on", "page and connector: on by default, until clear"],
  "Market turn": ["every play", "30 Dec (team): one switch in place of the Double turn pause and Bull to Bear Asia only. Sign 1 = the Double turn pause, sign 2 = the dot is Bull to Bear, 05:00 to 20:59 UTC. Tide 0 to 3: no new trade with one sign or both; tide 4: only with both", "page and connector: every trading day since 26 October; demo accounts: new trades from its go-live"],
  "Wait for the retracement": ["every play", "30 Dec (team): no new trade with the H4 trend while the last fresh low (sell; a buy is the mirror) is less than 4 hours old, M30 has turned back and H1 not yet, from 05:00 to 12:59 PKT (demo accounts until 31 Dec 14:00 PKT: also only while price came back less than 0.3 of a usual day from it), and the dollar is not the reason (EURUSD M15); checked after every other rule and before the Side stop, a trade it leaves out does not count there", "page and connector: every trading day since 26 October; demo accounts: new trades from its go-live"],
  "Bull→Bear Asia only": ["every play", "18 Dec v2: while the dot (last H1 candle closed before the entry) is Bull→Bear, no new entry from 05:00 to 21:00 UTC (10:00 to 02:00 PKT); entries before 05:00 UTC stay", "page and connector: on by default"],
  "NY first hour release": ["Golden Reclaim M1-M6", "18 Dec v2: in the dot Bull→Range (31 Dec: and in Bear→Range; demo accounts: new trades from its go-live) a Reclaim M1-M6 whose skip reason is New York first hour is taken (its lot, its Golden Map exit), also with other tags such as Golden Flow V1 released; other skip reasons, dots, plays and charts stay skipped", "page and connector: on by default"],
  "Give-back lock": ["every play", "18 Dec: the trading day's closed Golden Map result (lot used, after cost, trades taken that day and closed by the entry minute); its high starts at 0; when the high minus the present result is $3,000 or more at the base lot 0.1 (read before rounding the lots; was $30,000), no new entry until the next trading day", "page and connector: off by default (followed)"],
  "7% side limit": ["every play", "24 Dec (compounding option, Lots = Fixed / Ladder / Weekly only): the account line does not place a trade when the stops of the open trades of its side (after the first target they no longer count) and its own stop, after the $17 cost, come above 7% of the balance at the start of the trading day; a trade without a stop is not placed either. As on the account card.", "page and connector: Lots = Fixed / Ladder / Weekly only (24 Dec); off with Lots = Page"],
  "Room: lot under 0.01": ["every play", "2 Jan 2027 (team, Golden Harvest with Lots = Ladder only): while the room (the lower of closed balance and equity, less the stop line, in % of the highest closed balance) is under 9.5%, every lot is multiplied by (room / 9.5)^4; a lot that falls under 0.01 is not placed, only a Golden Breakout is placed with 0.01", "Golden Harvest, Lots = Ladder only; off with Lots = Page"],
  "Room: limit": ["every play", "2 Jan 2027 (team, Golden Harvest with Lots = Ladder only, in place of the 7% side limit): the money at the stops of all open trades, buys and sells together, with the new one may be at most the room less 0.5%, of the highest closed balance", "Golden Harvest, Lots = Ladder only; off with Lots = Page"],
  "Account stop": ["every play", "24 Dec (compounding option, Lots = Fixed / Ladder / Weekly only): once the equity (worst price inside the minute) reaches the account stop (the higher of the floor and the highest closed balance less its stop %), the account line places no more trades in the period. As on the account card.", "page and connector: Lots = Fixed / Ladder / Weekly only (24 Dec); off with Lots = Page"],
  "Early close": ["every play", "24 Dec (team, message 3): on a day in the early-close list (app/early-close.ts: the date and the New York time trading ends) every open trade leaves 15 minutes before the end, at the open of that minute, in place of 16:45 New York (a part banked at the first target stays); a trade entered from that minute to the end of the day is not taken", "Golden Grid, Golden Signals and Golden Harvest pages and the connector; a day not in the list keeps 16:45"],
  "Quiet Tide": ["every play", "24 Dec (team, message 1, Golden Grid): a new trade is not taken when, at its entry minute, the H1 ADX of its row (the dot's) is under 20, its tide is 0 or 1 and at least one taken trade of the other side is open (entered in an earlier minute, Golden Map exit later than this entry minute; trades of the same minute do not count, a trade it did not take is not open). Checked after every other gate and switch, just before the Side stop. Nothing is closed", "page and connector: off (24 Dec): worked out and shown every day, nothing booked; Golden Harvest and Golden Signals unchanged"],
  "Side stop": ["every play", "24 Dec (Golden Grid only): for each trading day (17:00 to 17:00 New York) and each side, the closed results of the taken trades of that side entered that trading day (Golden Map after the $17 cost at the lot used, with the hour lots when on; a trade counts with its whole result from its Golden Map exit minute); a new trade on that side when the sum is -$3,000 or lower (x base lot / 0.1) is not taken, nor any later one on that side that trading day; the other side trades on, open trades keep their exits. Checked last, after every gate, release and switch", "page and connector: on by default (24 Dec); Golden Harvest and Golden Signals: not used"],
  "W against the daily trend": ["Golden Reclaim M1-M6", "22 Dec: a taken Reclaim M1-M6 against the daily trend (the daily-trend part of its tide: EMA 20 vs EMA 50 of the daily closes, last completed day, not on its side), entered from 00:45:00 up to and with 01:14:59 UTC (05:45-06:14:59 PKT), is skipped - on Golden Grid, Golden Harvest and the signals", "page and connector: on (22 Dec evening, item 4, a trial)"],
  "NA 11": ["every play", "22 Dec: at tide 4, no new trade while the open trades of the same side (entered in an earlier minute, still open) stand on average, weighted by lot, $11 or more against at the new trade's entry price; a trade it would skip does not count as an open trade", "page and connector: off by default (followed beside it)"],
  "New York lock": ["every play", "22 Dec (decided): 08:00-17:00 New York, no new trade on a side (also one a release would let in) when at the last closed minute before the entry the trading day's closed Golden Map (lot used, after cost) is $6,000 or more at the base lot 0.1 (read before rounding the lots; was $60,000), the entry stands 1.5 x H1 ATR 14 or more from the low (sell) / high (buy) since 07:00 New York, and the side's open trades (at that minute's close, after cost, with what they banked) add up below 0; opens again by itself; never closes a trade", "page and connector: on (day line 6,000 / 5,000 / 8,000 at the base lot 0.1; ATR 1.5 / 1.25 / 1.0; the other ATR settings worked out beside it)"],
  "T2 against the daily trend at tide 2": ["Golden Reclaim", "23 Dec (off): a taken Reclaim against the daily label at tide 2, buys and sells alike; the daily label = EMA 20 against EMA 50 of the trading-day closes up to the evening before (the trading day ends 17:00 New York): up when over, down when under", "off: worked out every day, no trade changes"],
  "RM rising market": ["Golden Bounce, Golden Reclaim", "23 Dec (off): while the daily label is up, a taken Bounce or Reclaim sell at tide 0, 1 or 2; nothing while the label is down", "off: worked out every day, no trade changes"],
  "TG turn guard": ["every play", "23 Dec (off): no new trade on a trading day whose Turn guard light is on at its start: the daily label down, the H4 EMA 20 over the H4 EMA 50 (closed H4 candles from 00:00 UTC every 4 hours) and under 60% of the taken trades of the last 3 trading days reached the first target (the Strike result over 0); open trades not touched", "off: worked out every day, no trade changes"],
  "Day after Fed": ["All four plays", "switch 5b (Fed rule): on the day after an FOMC decision no new entry from the start of the trading day (17:00 New York on the Fed day) to 08:00 New York", "page and connector: on by default (17 Dec); demo bots: from 21 Dec only if the test confirms"],
};
// Golden Grid's switches as they are now, for every trade (31 Dec; data.asBooked: each trade those of its own minute); ov = a what-if on top
export const gridSw = (data: SwData, ov: object = {}) => swOf("grid", data, GRID_SW, ov);
// the Golden Breakouts' Golden Grid point is not touched by the note of 30 Dec: it counts a trade the retracement left out as taken, and not a
// tide 4 trade that only Market turn lets in (one of the two old signs). data.gb, sent when that list differs from the taken trades (data.gt)
export const gridForBo = (rows: Row[]) => rows.filter((r) => r.rl && (r.rwt === "hit" || (r.rl.inR && !(r.f4?.dw?.length && !preLive(r))))).map((r) => (r.rwt === "hit" ? { side: r.side, rl: { inR: true, t0: r.rl!.t0 } } : r));
// DEMO V1 (16 Dec) part A: the rules table in three groups; News rule, New York first hour and Late hours = the CLOCK RULE's three windows
export const RULE_LABEL: Partial<Record<Rule, string>> = { "News rule": "Clock rule: news", "New York first hour": "Clock rule: New York first hour", "Late hours": "Clock rule: late hours" };
export const RULE_GROUPS: [string, Rule[]][] = [
  ["TIME", ["News rule", "New York first hour", "Late hours", "Old trigger"]],
  ["TREND", ["Golden Flow", "Golden Flow V1 released", "Golden Pulse", "Clear 15-minute trend"]],
  ["RANGE AND OTHER", ["Moving day", "Break switch A", "Break switch B", "Rule 1", "Golden Sweep", "Cold brake", "Release B", "Release C", "Skip D", "Release E", "Held by release"]],
  ["FOUR SWITCHES (17 Dec)", ["Reclaim H1-H4", "Pause: move stalled", "Rebound 06:00 PKT"]],
  ["FED RULE, SWITCH 5 (17 Dec)", ["Fed day New York", "Day after Fed"]],
  ["TIDE, SWITCH 6 (17 Dec)", ["Tide 0 Reclaim"]],
];
export const NEW_SWITCHES = new Set<Rule>(["Release B", "Release C", "Skip D", "Release E", "Held by release"]);
export const SKIP_RULES = new Set<Rule>(["Rule 1", "Skip D", "Held by release", "Golden Flow", "Golden Pulse", "Golden Sweep", "News rule", "Old trigger", "New York first hour", "Late hours", "Break switch A", "Break switch B", "Clear 15-minute trend", "Reclaim H1-H4", "Pause: move stalled", "Rebound 06:00 PKT", "Fed day New York", "Day after Fed", "Tide 0 Reclaim", "V1 Shanghai volume", "N1 New York lock", "Double turn pause", "Market turn", "Give-back lock", "Wait for the retracement", "Side stop", "Quiet Tide", "Early close", "7% side limit", "Room: lot under 0.01", "Room: limit", "Account stop", "Bull→Bear Asia only", "W against the daily trend", "NA 11", "New York lock", "T2 against the daily trend at tide 2", "RM rising market", "TG turn guard"]);
// the reason a row is not taken (the connector's skip_reason; Tide 4 release reads it)
export const reasonOf = (r: Row): string | null => {
  if (r.rl?.inR) return null;
  // 17 Dec (data fixes item 3): the switch that really skipped the row first (Fed day New York, Reclaim H1-H4 ...); a skip
  // rule that a release took back (Golden Flow after Golden Flow V1 released, Golden Pulse after Release E) is not the reason
  const h = r.f4?.hit?.[0]; if (h) return h;
  const mk = r.rl?.marks ?? [], rel = mk.includes("Golden Flow V1 released"), relE = mk.includes("Release E");
  const m = mk.find((x) => SKIP_RULES.has(x) && !(rel && x === "Golden Flow") && !(relE && x === "Golden Pulse")); if (m) return m;
  const t = String(r.exit ?? "").split(/ \((?:paper|if taken)/)[0].split(" / ")[0].replace(/\bADX\s*[\d.]+/g, "").replace(/\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}/g, "").replace(/\s+/g, " ").trim();
  // an open bracket cut by the " / " split: "SESSION PAUSE (02:45-04:15 PKT" -> "SESSION PAUSE"
  const u = (t.match(/\(/g)?.length ?? 0) > (t.match(/\)/g)?.length ?? 0) ? t.slice(0, t.lastIndexOf("(")).trim() : t;
  if (u) return u;
  return r.rl ? r.rl.marks[0] ?? null : r.res === "notraded" ? "not traded" : null;
};
// 11 Dec evening: the New York first hour (08:00-09:00) and the late hours (16:00-19:00), New York time (summer time by itself)
// New York hour and weekday of a moment, worked out once per UTC hour (New York's offset is a whole number of hours, so the
// minute is the UTC minute) - the same values as NY_FMT, without calling Intl for every row
const NY_HW = new Map<number, [number, string]>();
const nyHourDay = (ms: number): [number, number, string] => {
  if (!Number.isFinite(ms)) { const p = Object.fromEntries(NY_FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return [Number(p.hour), Number(p.minute), p.weekday]; }
  const hk = Math.floor(ms / 3600000);
  let c = NY_HW.get(hk);
  if (!c) { const p = Object.fromEntries(NY_FMT.formatToParts(new Date(hk * 3600000)).map((x) => [x.type, x.value])); c = [Number(p.hour), p.weekday]; NY_HW.set(hk, c); }
  return [c[0], new Date(ms).getUTCMinutes(), c[1]];
};
export const nyMinOf = (ms: number) => { const [h, m] = nyHourDay(ms); return h * 60 + m; };
export const nyFirst = (iso: string) => { const ms = Date.parse(iso); if (!Number.isFinite(ms)) return false; const m = nyMinOf(ms); return m >= 480 && m < 540; };
export const lateHours = (iso: string) => { const ms = Date.parse(iso); if (!Number.isFinite(ms)) return false; const m = nyMinOf(ms); return m >= 960 && m < 1140; };
// 12 Dec Part K, read at the entry from closed candles (scratchpad kread.py on 1-minute candles: OANDA exports + the M1 feed):
// [M15 EMA50 vs EMA200 with the trade 1/0, H4 Supertrend (10, 3, candles from 22:00 UTC) with the trade 1/0, range position of the
// last 1,440 1-minute candles, EMA 50 cell 1/0 ('' = not used), clear 15-minute trend 1/0, its direction 1 up / -1 down]
export const KM = (KMOVE as unknown as { to: number; v: Record<string, (number | string)[]> }).v;
const KM_BASE = new Set(Object.keys(KM));
// a stored copy of the data (/api/golden-data): its Part K readings join the ones here (a key already here is kept, as in loadGolden)
export const addKm = (km?: Record<string, (number | string)[]>, seen?: Record<string, number>) => { addSeen(seen); for (const [k, v] of Object.entries(km ?? {})) if (!(k in KM)) KM[k] = v; };
export type KInfo = { t15: boolean; s4: boolean; pos: number; gh: boolean; ms: number; cell: boolean | null; lot: number; clear: boolean; kdir: string; k3: boolean };
export const kOf = (key: string, side: string, play: number): KInfo | null => {
  const v = KM[key.replace("XAUUSD|", "")]; if (!v) return null;
  const dir = side.toLowerCase() === "buy" ? 1 : -1, t15 = v[0] === 1, s4 = v[1] === 1, pos = Number(v[2]), gh = (pos - 0.5) * dir > 0, ms = +t15 + +s4 + +gh;
  const cell = play === 0 || play === 2 ? v[3] === 1 : null, lot = cell && ms >= 2 ? 2 : cell || ms >= 2 ? 1.5 : 1;
  return { t15, s4, pos, gh, ms, cell, lot, clear: v[4] === 1, kdir: v[5] === 1 ? "up" : "down", k3: play === 0 && v[4] === 1 && v[5] === -dir };
};
// the gate's reason of a Break zone (script v1.42 field 40; older rows: from the ADX / trend / session at the touch, the same test)
export function brGate(p: string[]) {
  if (p.length >= 42) return { ga: p[38] ?? "", gb: p[39] ?? "", gw: p[40] ?? "" };
  const a = num(p[17]), t = Number(p[18]), asia = (p[24] ?? "") === "ASIA";
  if (a == null || !t) return { ga: "", gb: "", gw: "" };
  const sa = t === -1 && a >= 25, sb = t === 1 && a >= 20 && a < 25 && !asia;
  return { ga: sa ? "1" : "0", gb: sb ? "1" : "0", gw: a < 20 ? "SKIP RANGING" : sa ? "SKIP DONT FIGHT IT" : t === 1 && a > 40 ? "SKIP OVEREXTENDED" : `P4 ${sb ? `NOT IN ${p[24]}` : "ASIA"}` };
}
// rl: the rules of one row. inS = taken for the Golden Signals (the rules, but the clear-15-minute-trend skip ignored), inR = taken with the rules, raw = really traded, pl = its result (or paper result), t0 = entry time
export type RowRules = { lh: boolean; inS: boolean; inR: boolean; raw: boolean; pl: number | null; marks: Rule[]; t0: string; sk: number | null; sp: number | null; gd: number | null; k: KInfo | null };   // sk/sp/gd = Strike / Split / Guard (or paper)
// the trading day (15 Dec: to 17:00 New York, named by the date it ends on) of a time and the Monday of its week
export const nyDayOf = tradingDayOf;
export const nyWeekOf = (day: string) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
// news of the scripts (FOMC 28 Oct / 9 Dec, CPI 10 Nov / 10 Dec, NFP 6 Nov / 4 Dec): 60 min before to 30 min after, FOMC to 16:45 NY
export const NEWS_MS: [number, number][] = [["2026-10-28T18:00:00Z", 165], ["2026-11-06T13:30:00Z", 30], ["2026-11-10T13:30:00Z", 30], ["2026-12-04T13:30:00Z", 30], ["2026-12-09T19:00:00Z", 165], ["2026-12-10T13:30:00Z", 30]]
  .map(([t, a]) => [Date.parse(t as string) - 3600000, Date.parse(t as string) + (a as number) * 60000]);
export const newsAt = (ms: number) => NEWS_MS.some(([a, b]) => ms >= a && ms < b);
export const NY_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
// the Bounce session pause: 16:45-18:15 New York, Friday 16:45 to Sunday 19:00
export const pauseAt = (ms: number) => { const [hh, mm, wd] = nyHourDay(ms); const m = hh * 60 + mm;
  const eve = (wd === "Sun" && m >= 19 * 60) || (["Mon", "Tue", "Wed", "Thu"].includes(wd) && m >= 18 * 60 + 15); const day = !["Sat", "Sun"].includes(wd) && m < 16 * 60 + 45; return !(eve || day); };
// 11 Dec C2 moving day: a Bounce RANGING skip (no other block, Rule 1 applies) is taken when E1 lies 2.0 x H1 ATR(14) or more
// beyond the day's open in its direction. Golden_Bounce v1.41 logs the distance (gate log field 5); older rows: moving.json
// (day's open = the script's, H1 ATR from OANDA 1-minute candles).
export const MD_V = MOVING as unknown as Record<string, [number, number]>;
export function sweepOf(key: string, p: string[]) {
  if (p[10] !== "1") return { hs: null, ls: null, sw: "", swSrc: "" };
  if (p.length >= 36 && p[33] !== "") return { hs: p[33] === "1", ls: p[34] === "1", sw: p[35], swSrc: "script" };
  const v = SWEEP_V[key];
  if (!v) return { hs: null, ls: null, sw: "", swSrc: "" };
  const hs = v[0] === 1, ls = v[1] === 1, buy = p[1] === "1";
  return { hs, ls, sw: (buy ? ls && !hs : hs && !ls) ? "1" : "0", swSrc: "recalculated (OANDA 1-minute)" };
}
export type RrRow = { alone?: boolean; m5x?: string; minFix?: string; t1x?: string; exitT?: string; exitU?: number | null; key: string; tf: string; side: string; trig: string; traded: boolean; why: string; gate: string; lvl: string; stp: string; d: number | null; own: number | null; v: (number | null)[]; mfe: number | null; mae: number | null; m5: boolean; beyond: string; brk: string; touch: string; ginp: string; zid: string; e1: string; sl0: string; strike: number | null; split: number | null; fl: boolean | null; eff: number | null; drr: number | null; pu: boolean | null; fpSrc: string; fed: boolean; nowWhy: string; brkU?: number | null };
export const RR_V = ["own runner (zone stop)", "other runner", "all out 1 zone", "all out 3 zones", "all out 4 zones", "100-pip stop on M5 close", "100-pip stop on touch"];
// Golden Break Script result of one breaker (tv_trades GBRK|...)
export type BrRow = { alone?: boolean; minFix?: string; ny?: string; lh?: string; ga?: string; gb?: string; gw?: string; t1x?: string; fed?: boolean; nowWhy?: string; hs?: boolean | null; ls?: boolean | null; sw?: string; swSrc?: string; paperTrig?: boolean; dop?: string; r2?: string; recalc?: string; recalcGap?: number; key: string; tf: string; side: string; t: string; trig: boolean; why: string; entry: string; stp: string; tp: string; res: number | null; exit: string; size: string; speed: string; adx: string; v100c: number | null; v100t: number | null; mfe: number | null; mae: number | null; beyond: string; sess: string; touch: string; d: number | null; v1: number | null; zid: string; e1: string; sl0: string; exitPx: string; trend: string; strike: number | null; split: number | null; runE4: number | null; m5stop: boolean };
export type Live = { id: string; date: string; created: string; bot: string; play: Play | null; tf: string; side: string; entry: string; result: string; usd: number | null; pips: number | null; golden: string[]; eaKey: string };

export const tfLabel = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);
// "$1,234.56": toFixed(2) rounds the exact value like Intl's en-US format (same text), without Intl for every row
const grp = (a: number) => { const s = a.toFixed(2), i = s.length - 3; return s.slice(0, i).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + s.slice(i); };
export const usd = (v: number) => `${v < 0 ? "-" : ""}$${Number.isFinite(v) && Math.abs(v) < 1e15 ? grp(Math.abs(v)) : Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
// 100 pips (gold: $10) from the entry against the side: the M5-close stop (2b, Golden Break from 7 Dec)
export const stop100 = (entry: string, side: string) => { const e = num(entry); return e == null ? "" : (e - (side.toLowerCase() === "sell" ? -10 : 10)).toFixed(2); };
// Data check 7 Dec (script results rebuilt from OANDA 1-minute candles):
// - M5 charts: TradingView gave the scripts NO 1-minute candles before the week of 16 Nov, the script then used the whole M5 candle
//   (fills at the candle open, no M5-close stop, only the 200-pip emergency stop) -> those results are not shown.
// (scripts v1.31 do this themselves: Break / Rebound / Reclaim do not send such a result, Bounce sends the virtual result "NO 1-MIN DATA")
// - Golden Break charts M5, M10, M12, M15, M20, M30, H1 (an M6 alert ran by mistake); results of the current script only (31 fields, v1.30)
export { BREAK_TFS };
// 17 Dec (A4): ONE time format for every exported / connector time: "2026-12-17T03:16:36+00:00" (UTC, seconds, +00:00)
export const isoT = (s?: string | null) => (s && Number.isFinite(Date.parse(s)) ? `${new Date(s).toISOString().slice(0, 19)}+00:00` : "");
export const utc = (s?: string | null) => (s ? new Date(s).toISOString().slice(0, 19).replace("T", " ") : "");
// 16 Dec: rows sent before the scripts carried the exit time get it recalculated on 1-minute candles (exit-times.json)
const MINS = MIN_FIX as unknown as { bounce: Record<string, number[]>; rr: Record<string, number[]>; brk: Record<string, number[]> };
const EXITS = EXIT_FIX as unknown as { bounce: Record<string, number>; rr: Record<string, number>; tp1: { bounce: Record<string, number>; rr: Record<string, number>; brk?: Record<string, number> }; run: { bounce: Record<string, number> } };
// 16 Dec exit point: TP1 time recalculated on 1-minute candles where the script sent none (or the row's result is recalculated)
export const TP1_FIX_NOTE = "TP1 time recalculated on 1-minute candles";
export const RUN_LATE_NOTE = "time = all parts closed (Run and Split): the script does not send the runner's own exit time";
export const MIN_NOTE = "Minute from the 1-minute candles (the script stamped the chart candle)";
const minNote = (what: string) => `${MIN_NOTE}: ${what}`;
export const NO_EXIT_NOTE = "Exit time and price worked out on the 1-minute candles at once (the script sent the result without an exit minute; same exit prices, the result stays the one stored)";
export const EXIT_FIX_NOTE = "Exit time recalculated on 1-minute candles (the script did not send it for this older row; same rules, the result matches the stored one)";
export const unixUtc = (x?: string) => (x && /^\d{9,11}$/.test(x) ? new Date(Number(x) * 1000).toISOString().slice(0, 19).replace("T", " ") : "");
export const playOf = (bot: string): Play | null => PLAYS.find((p) => bot.includes(p)) ?? null;
// Monday of the week (UTC) of an ISO time
export const weekOf = (iso: string) => { const d = new Date(iso); const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))); return m.toISOString().slice(0, 10); };

// the golden field columns of each play (what the EA sends, "|" separated)
export const GOLDEN_COLS: Record<Play, string[]> = {
  "Golden Bounce": ["exit profile", "TP1 time UTC", "TP1 price", "exit time UTC", "exit price", "exit reason", "P/L first half", "P/L second half", "Run: 2nd half at TP2", "virtual Strike", "virtual Split", "zone depth d", "session", "move for", "move against", "repeat", "virtual Run zone stop", "virtual 100p M5 close", "virtual 100p touch", "stop traded", "M5 close beyond (pips)", "virtual reasons"],
  "Golden Break": ["play", "zone depth d", "session", "entry level", "fill", "slippage", "spread", "exit time UTC", "exit price", "result", "move for", "move against", "repeat", "virtual 100p M5 close", "virtual 100p touch", "virtual reasons", "M5 close beyond (pips)"],
  "Golden Rebound": ["play", "trigger time UTC", "session", "gate", "entry level", "fill", "slippage", "spread", "stop traded", "exit time UTC", "exit price", "exit reason", "lot", "cost", "result", "repeat", "v own runner (zone stop)", "v other runner", "v all out 1 zone", "v all out 3 zones", "v all out 4 zones", "v 100p M5 close", "v 100p touch", "move for", "move against", "v M5 close beyond (pips)", "M5 close beyond (pips)", "virtual reasons", "gate inputs"],
  "Golden Reclaim": [],
};
GOLDEN_COLS["Golden Reclaim"] = GOLDEN_COLS["Golden Rebound"];
// the Golden Break EA v1.30 is the same engine as Rebound / Reclaim (the old Breaker-based build sent the shorter list above)
export const BREAK_OLD = GOLDEN_COLS["Golden Break"];
// + the reopen swap fill log (Golden Break EA v1.50, 8 Dec): "trigger time" = time placed, "gate" = REOPEN SWAP, "entry level" = level asked
GOLDEN_COLS["Golden Break"] = [...GOLDEN_COLS["Golden Rebound"], "fill time UTC", "status"];
export const TIME_COLS = new Set(["TP1 time UTC", "exit time UTC", "trigger time UTC", "fill time UTC"]);
// tags of the reopen window test (8 Dec): Bounce paper trade (script) / Break stop order at the Bounce SL (demo)
export const isSwap = (t: Live) => t.golden[3] === "REOPEN SWAP";
export const tagOf = (t: Live) => (isSwap(t) ? "reopen swap" : "");


// the demo account trades (trade_entries) of the four plays, as the page shows them
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const liveRows = (eaRows: any[]): Live[] => eaRows.map((r: Record<string, unknown>) => ({ id: String(r.id), date: String(r.trade_date ?? ""), created: String(r.created_at ?? ""), bot: String(r.bot_name ?? ""), play: playOf(String(r.bot_name ?? "")),
      tf: String(r.timeframe ?? ""), side: String(r.side ?? ""), entry: String(r.entry ?? ""), result: String(r.result ?? ""), usd: r.profit_usd == null ? null : Number(r.profit_usd), pips: r.pips == null ? null : Number(r.pips),
      golden: r.golden_info ? String(r.golden_info).split("|") : [], eaKey: String(r.ea_key ?? "") }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadLive(supabase: any): Promise<{ live: Live[]; error: string }> {
  const { data, error } = await supabase.from("trade_entries").select("*")
    .or("bot_name.ilike.%Golden Bounce%,bot_name.ilike.%Golden Break%,bot_name.ilike.%Golden Rebound%,bot_name.ilike.%Golden Reclaim%")
    .order("created_at", { ascending: false }).limit(5000);
  return { live: liveRows(data ?? []), error: error ? "Could not load the demo account trades." : "" };
}
// Speed (17 Dec): the page reads the script rows the server already read from Supabase and keeps for a minute
// (/api/golden-data, one compressed answer) and the demo account trades with the visitor's own login. fresh = read again now
// (after new TradingView rows came in). If the stored copy cannot be read, the page reads Supabase itself as before.
let dataVer = "", dataMin = 0;
// c (29 Dec) = the candle minute the next copy must reach (a trade closed with that candle), 0 = any
export const setDataVer = (v: string, c = 0) => { dataVer = /^[0-9a-f]{1,32}$/.test(v) ? v : ""; dataMin = Number.isInteger(c) && c > 0 ? c : 0; };
// 28 Dec: the mark of the rows the copy shown was read for (its X-Mark; "" = not known): tvwatch.ts compares it with the server's last one
let copyMark = "", copyMin = 0;
export const loadedMark = () => copyMark;
/** the newest 1-minute candle (UTC minute) of the copy shown, 0 = not known */
export const loadedMin = () => copyMin;
export const lastCandle = (d: { four?: { px?: string; pb?: number } | null }) => { const p = d.four?.px; if (!p || !d.four?.pb) return 0; let n = 0; for (let i = p.indexOf(";"); i >= 0; i = p.indexOf(";", i + 1)) n++; return d.four.pb + n; };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// today (30 Dec): only the rows the dashboard's Today needs (a sixth of the size); without that copy the whole one is read
export async function loadGoldenFast(supabase: any, fresh = false, today = false): Promise<GoldenData & { today?: boolean }> {
  try {
    // a fresh read after a change names the rows' mark (tvwatch.ts): every page and visitor with the same mark shares ONE server
    // read (cached by Vercel), instead of one each (20 Dec: the site was paused on the Hobby CPU limit)
    const small = today ? await fetch(`/api/golden-data?page=today${fresh && dataVer ? `&v=${dataVer}${dataMin ? `&c=${dataMin}` : ""}` : ""}`, { cache: "no-store" }).catch(() => null) : null;
    if (small?.ok) { const d = (await small.json()) as GoldenData; if (d && Array.isArray(d.script) && !d.error) { addKm(d.km, d.seen); copyMark = small.headers.get("x-mark") ?? ""; copyMin = lastCandle(d); return { ...d, live: [], today: true }; } }
    const [res, lv] = await Promise.all([fetch(fresh ? (dataVer ? `/api/golden-data?v=${dataVer}${dataMin ? `&c=${dataMin}` : ""}` : `/api/golden-data?fresh=${Date.now()}`) : "/api/golden-data", fresh ? {} : { cache: "no-store" }), loadLive(supabase)]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = (await res.json()) as GoldenData;
    if (!d || !Array.isArray(d.script) || d.error) throw new Error(d?.error || "no data");
    addKm(d.km, d.seen); copyMark = res.headers.get("x-mark") ?? ""; copyMin = lastCandle(d);
    return { ...d, live: lv.live, error: lv.error };
  } catch {
    copyMark = ""; copyMin = 0;
    return loadGolden(supabase);
  }
}

// read the four plays from Supabase (the same rows and fixes the page shows); client = any Supabase client with read access
// since / dayApi (28 Dec, the demo feed's light copy): only the rows closed from that time on, and the day readings
// (/api/day-ranges) from the caller instead of a request
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadGolden(supabase: any, opt: { live?: boolean; since?: string; dayApi?: () => Promise<unknown> } = {}): Promise<GoldenData> {
  const errors: string[] = [];
    // Speed (17 Dec): every table is read at the same time, and the pages of 1,000 rows of one table too (the first page
    // gives the row count). Rows with the same time are put in key order, so every page boundary and every load gives the same
    // rows in the same order (the figures do not depend on that order: checked 17 Dec).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const readAll = async (mk: (count: boolean) => any): Promise<{ rows: Record<string, unknown>[]; error: boolean }> => {
      const first = await mk(true).range(0, 999);
      if (first.error) return { rows: [], error: true };
      const out: Record<string, unknown>[] = [...(first.data ?? [])];
      if ((first.data ?? []).length < 1000) return { rows: out, error: false };
      if (typeof first.count === "number") {
        const froms: number[] = [];
        for (let f = 1000; f < first.count; f += 1000) froms.push(f);
        const parts = await Promise.all(froms.map((f) => mk(false).range(f, f + 999)));
        for (const r of parts) { if (r.error) return { rows: out, error: true }; out.push(...(r.data ?? [])); }
        // the last page full (rows added while reading): read on until a short page, as before
        if (parts.length && (parts[parts.length - 1].data ?? []).length < 1000) return { rows: out, error: false };
      }
      for (let from = out.length; ; from += 1000) {
        const r = await mk(false).range(from, from + 999);
        if (r.error) return { rows: out, error: true };
        out.push(...(r.data ?? []));
        if ((r.data ?? []).length < 1000) break;
      }
      return { rows: out, error: false };
    };
    const host = typeof window !== "undefined" ? "" : process.env.SITE_URL ? process.env.SITE_URL.replace(/\/+$/, "") : process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";   // SITE_URL: own server (20 Dec)
    const canFetch = typeof window !== "undefined" || !!host;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sinceQ = (q: any) => (opt.since ? q.gte("closed_at", opt.since) : q);
    const [bRes, eaRes, rrRes, brRes, kRes, kApi, dayApi] = await Promise.all([
      readAll((c) => supabase.from("tv_trades").select("*", c ? { count: "exact" } : undefined).like("key", "BGXI|%").gte("closed_at", opt.since ?? "2026-10-01").order("closed_at", { ascending: true }).order("key", { ascending: true })),
      opt.live === false ? Promise.resolve({ data: [], error: null }) : supabase.from("trade_entries").select("*")
        .or("bot_name.ilike.%Golden Bounce%,bot_name.ilike.%Golden Break%,bot_name.ilike.%Golden Rebound%,bot_name.ilike.%Golden Reclaim%")
        .order("created_at", { ascending: false }).limit(5000),
      readAll((c) => sinceQ(supabase.from("tv_trades").select("key, tf, side, closed_at, created_at, virtual_info", c ? { count: "exact" } : undefined).or("key.like.GRB|%,key.like.GRC|%")).order("closed_at", { ascending: true }).order("key", { ascending: true })),
      readAll((c) => sinceQ(supabase.from("tv_trades").select("key, tf, side, opened_at, closed_at, created_at, virtual_info, from_history", c ? { count: "exact" } : undefined).like("key", "GBRK|%")).order("opened_at", { ascending: true }).order("key", { ascending: true })),
      readAll((c) => supabase.from("k_readings").select("key, v", c ? { count: "exact" } : undefined).neq("v", "").order("key")).catch(() => ({ rows: [], error: true })),
      canFetch ? fetch(`${host}/api/k-readings`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null),
      // one more try when it fails (a database statement timeout while the server is busy, 21 Dec)
      opt.dayApi ? opt.dayApi() : canFetch ? (async () => { for (let k = 0; k < 2; k++) { const j = await fetch(`${host}/api/day-ranges`).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (j) return j; } return null; })() : Promise.resolve(null),
    ]);
    // 28 Dec (late entries): a Bounce written at its live fill, the script's trade still running: only with its Part K reading and the
    // 1-minute candle before its entry (its lot needs both), and no longer than a day (the script reports every trade by its day's end)
    const kNow = new Set([...(kRes.rows as { key: string }[]).map((x) => x.key), ...Object.keys((kApi as { v?: Record<string, unknown> } | null)?.v ?? {})]);
    const f4 = (dayApi as { four?: FourData } | null)?.four, pxEnd = f4?.px && f4.pb != null ? f4.pb + f4.px.split(";").length - 1 : -1;
    const liveOk = (r: Record<string, unknown>, days = false) => { const t = Date.parse(String(r.opened_at)); return kNow.has(String(r.key).replace("XAUUSD|", "")) && pxEnd >= Math.floor(t / 60000) - 1 && (days || Date.now() - t < 26 * 3600000); };
    // and the rows the site wrote itself in the minute the level was reached (site-rows.ts), until the script's own row replaces them
    const rows: Record<string, unknown>[] = (bRes.rows as Record<string, unknown>[]).filter((r) => (r.reason !== LIVE_FILL && !isSiteRow(r)) || liveOk(r, isBackup(r)));
    if (bRes.error) errors.push("Could not load the TradingView history.");
    const toZone = (r: Record<string, unknown>): ScriptZone => {
      const v = String(r.virtual_info ?? "").split("|");
      return { key: String(r.key), tf: String(r.tf), side: String(r.side), touch: String(r.opened_at ?? r.closed_at), result: String(r.result), entry: String(r.entry ?? "").split(",")[0] ?? "", sl: String(r.stop_loss ?? ""), tp: String(r.take_profit ?? ""),
        vres: v[1] ?? "", strike: num(v[2]), split: num(v[3]), run: num(v[4]), candle: unixUtc(v[0]), exitT: unixUtc(v[5]), guard: num(v[6]), guardT: unixUtc(v[7]), t1x: unixUtc(v[8]), d100: String(r.gate_info ?? "").split("~")[6] === "1",
        closed: String(r.closed_at ?? ""), limits: r.entry ? String(r.entry).split(/\s*,\s*/) : [], filled: r.filled == null ? null : Number(r.filled), runs: String(r.runs ?? ""), maxMove: r.max_move == null ? null : Number(r.max_move), maxAgainst: r.max_against == null ? null : Number(r.max_against),
        trend: String(r.trend ?? ""), market: String(r.market ?? ""), adx: r.adx == null ? null : Number(r.adx), pot: String(r.pot ?? ""), gate: String(r.gate_info ?? ""), tpHit: r.tp_hit == null ? null : Number(r.tp_hit), exitPx: r.exit_price == null ? null : Number(r.exit_price), reason: r.reason === "REOPEN SKIP" && String(r.opened_at ?? r.closed_at) < "2026-12-08T23:00" ? "" : String(r.reason ?? ""),
        vinfo: String(r.virtual_info ?? ""), oldVer: olderVersion(r.virtual_info == null ? null : String(r.virtual_info)) };
    };
    // 17 Dec (data fixes item 3): a closed Bounce with a result but no exit time from the script (old script version: the
    // M10-M15 Bounces of 26-29 Oct, the H1 chart before v1.43): its exit time = the row's closed time (the chart candle it closed in)
    const toZoneX = (z: ScriptZone): ScriptZone => {
      const c = Date.parse(z.closed);
      return !z.exitT && z.result !== "open" && z.run != null && Number.isFinite(c) ? { ...z, exitT: new Date(c).toISOString().slice(0, 19).replace("T", " "), exitClosed: true } : z;
    };
    const fixZone = (z: ScriptZone): ScriptZone => {
      // only where the script has no result of its own (recalc-data.ts): no 1-minute candles, blank, CLOSED 02:45 = $0, old script row
      const rc = bounceRecalc(z.key, z.tf, z.touch, `${z.candle}|${z.vres}|${z.strike ?? ""}`);
      if (!rc) {
        const g = bounceGuard(z.key, z.tf, z.vinfo ?? null);
        if (!g) return z;
        const w = g.v.split("|");
        return { ...z, exitT: z.exitT || unixUtc(w[5]), guard: num(w[6]), guardT: unixUtc(w[7]), guardSrc: g.src };
      }
      const v = rc.v.split("|");
      return { ...z, touch: rc.touch, vres: v[1] ?? "", strike: num(v[2]), split: num(v[3]), run: num(v[4]), candle: unixUtc(v[0]), exitT: unixUtc(v[5]), guard: num(v[6]), guardT: unixUtc(v[7]), recalc: rc.src, recalcGap: rc.gap };
    };
    const szFix: ScriptZone[] = rows.filter((r) => String(r.result) !== "blocked").map(toZone).map(fixZone).map(toZoneX);
    // 9 Dec: the zones the gate skipped, with their paper results (own sheet in the export)
    const skFix: ScriptZone[] = rows.filter((r) => String(r.result) === "blocked").map(toZone).map(fixZone).filter((z) => !no1min(z.tf, z.touch, z.vres) || z.recalc);
    const hideB = (z: ScriptZone) => !z.recalc && no1min(z.tf, z.touch, z.vres);
    const bOld = szFix.filter((z) => !z.recalc && bounceOld(z.tf, z.touch, z.vres, z.strike)).length;
    const bNo1 = szFix.filter((z) => !(!z.recalc && bounceOld(z.tf, z.touch, z.vres, z.strike)) && hideB(z)).length;
    const bRec = szFix.filter((z) => z.recalc).length;
    const sz = szFix.filter((z) => (z.recalc || !bounceOld(z.tf, z.touch, z.vres, z.strike)) && !hideB(z));
    // 18 Dec reply, D2: the 14 M1 Bounce zones of 9-13 Nov the script lost to the same-candle bug (fixed 16 Nov), rebuilt
    // (d2-rows.json): levels from the Touch & Go row of the same zone, the result on the 1-minute candles with the Golden_Bounce
    // v1.31 / v1.39 rules (Strike / Split / Run / Guard, as recalc.json), the gate decision of the nearest Bounce M1 row of the same
    // side, the session pause and one setup at a time. Counted only with the page switch d2 (off by default)
    for (const x of D2_ROWS as { row: Record<string, unknown>; v: string; gateFrom: string; gateGap: number }[]) {
      if (szFix.some((z) => z.key === x.row.key) || skFix.some((z) => z.key === x.row.key)) continue;   // the script has its own row
      const z0 = toZone(x.row), v = x.v.split("|");
      const z: ScriptZone = { ...z0, vres: v[1] ?? "", strike: num(v[2]), split: num(v[3]), run: num(v[4]), candle: unixUtc(v[0]), exitT: unixUtc(v[5]), guard: num(v[6]), guardT: unixUtc(v[7]), t1x: unixUtc(v[8]), recalc: "O",
        d2: `REBUILT (same-candle bug, 9-13 Nov): the script lost this zone (touched and mitigated in the same minute); result on the 1-minute candles with the script's rules, gate decision of ${x.gateFrom} (${Math.abs(x.gateGap)} min ${x.gateGap < 0 ? "before" : "after"})` };
      (String(x.row.result) === "blocked" ? skFix : sz).push(z);
    }
    const { data: eaRows, error: eaErr } = eaRes;
    if (eaErr) errors.push("Could not load the demo account trades.");
    const lv: Live[] = liveRows(eaRows ?? []);
    // Golden Rebound / Reclaim script results
    const rrRows: Record<string, unknown>[] = (rrRes.rows as Record<string, unknown>[]).filter((r) => !isSiteRow(r) || liveOk(r));
    const toRr = (r: Record<string, unknown>): RrRow => {
      const cur = String(r.virtual_info ?? ""), orig = ORIG_V[String(r.key)];
      const p = (orig ?? cur).split("|");
      return { key: String(r.key), tf: String(r.tf), side: String(r.side), trig: String(r.closed_at), traded: p[9] === "1", why: p[10] ?? "", gate: p[11] ?? "", lvl: p[7] ?? "", stp: p[8] ?? "", d: num(p[6]), own: num(p[12]),
        v: [13, 14, 15, 16, 17, 18, 19].map((i) => num(p[i])), mfe: num(p[20]), mae: num(p[21]), brk: unixUtc(p[22]), brkU: num(p[22]), touch: unixUtc(p[23]), m5: p[24] === "1", beyond: p[25] ?? "", ginp: p[26] ?? "", zid: p[3] ?? "", e1: p[4] ?? "", sl0: p[5] ?? "", strike: num(p[27]), split: num(p[28]), exitT: unixUtc(p[29] || cur.split("|")[29]), exitU: num(p[29] || cur.split("|")[29]), t1x: unixUtc(p[34]), ...flowPulse(String(r.key), String(r.side), p), fed: fedMark(num(p[0])), nowWhy: orig ? cur.split("|")[10] ?? "" : "" };
    };
    // (a Golden Break of the site has no end: over a holiday the script's rows came four days later)
    const brRows: Record<string, unknown>[] = (brRes.rows as Record<string, unknown>[]).filter((r) => !isSiteRow(r) || liveOk(r, true));
    const toBr = (r: Record<string, unknown>): BrRow => {
      const cur = String(r.virtual_info ?? ""), orig = ORIG_V[String(r.key)];
      const p = (orig ?? cur).split("|");
      return { key: String(r.key), tf: String(r.tf), side: String(r.side), t: String(r.opened_at ?? r.closed_at), trig: p[10] === "1" && [32, 35, 36, 37, 38, 39].every((i) => p[i] !== "2"), paperTrig: p[10] === "1", ny: p[36] ?? "", lh: p[37] ?? "", ...brGate(p), t1x: unixUtc(p[41]), ...sweepOf(String(r.key), p), fed: p[10] === "1" && fedMark(num(p[0])), nowWhy: orig ? (cur.split("|")[10] === "1" ? "traded" : cur.split("|")[11] ?? "") : "", dop: p[31] ?? "", r2: p[32] ?? "", why: p[11] ?? "", entry: p[7] ?? "", stp: p[8] ?? "", tp: p[9] ?? "", res: num(p[12]), exit: unixUtc(p[13]), size: p[15] ?? "", speed: p[16] ?? "", adx: p[17] ?? "",
        v100c: num(p[19]), v100t: num(p[20]), mfe: num(p[21]), mae: num(p[22]), beyond: p[23] ?? "", sess: p[24] ?? "", touch: unixUtc(p[25]), d: num(p[6]), v1: num(p[26]), zid: p[2] ?? "", e1: p[4] ?? "", sl0: p[5] ?? "", exitPx: p[14] ?? "", trend: p[18] ?? "", strike: num(p[27]), split: num(p[28]), runE4: num(p[29]), m5stop: p[30] === "M5" };
    };
    const brAll = brRows.map((r) => {
      const n = String(r.virtual_info ?? "").split("|").length, rc = RECALC.break[String(r.key)];
      const use = !!rc && BREAK_TFS.has(String(r.tf)) && n >= 31 && no1min(String(r.tf), String(r.opened_at ?? r.closed_at));
      const r2 = use ? { ...r, virtual_info: rc.v, opened_at: new Date(Number(rc.v.split("|")[0]) * 1000).toISOString() } : r;
      return { row: { ...toBr(r2), recalc: use ? rc.src : undefined, recalcGap: use ? rc.gap : undefined }, n };
    });
    const brBad = (x: { row: BrRow; n: number }) => !BREAK_TFS.has(x.row.tf) || x.n < 31;
    const hideK = (x: { row: BrRow; n: number }) => !x.row.recalc && no1min(x.row.tf, x.row.t);
    const kOld = brAll.filter(brBad).length, kNo1 = brAll.filter((x) => !brBad(x) && hideK(x)).length, kRec = brAll.filter((x) => x.row.recalc).length;
    const brkOut: BrRow[] = (brAll.filter((x) => !brBad(x) && !hideK(x)).map((x) => x.row));
    // only the results that cannot be exact are worth a note; old-version / wrong-chart rows are simply replaced or left out
    const hiddenOut: string[] = ([
      bRec + kRec ? `${bRec + kRec} results were recalculated on 1-minute candles (Bounce ${bRec}, Break ${kRec}): TradingView gives the script 1-minute candles only from 16 Nov. Same rules as the script (checked: same result to the cent where both exist). They are marked in the row details.` : "",
      bNo1 + kNo1 ? `${bNo1 + kNo1} results are not counted yet (Bounce ${bNo1}, Break ${kNo1}): no 1-minute candles to recalculate them.` : "",
      kOld + bOld ? `${kOld + bOld} results of old script versions or of a chart the play does not use are left out (Break ${kOld}, Bounce ${bOld}).` : "",
    ].filter(Boolean));
    // Part K readings of the rows after kmove.json, read on the site (k_readings, filled by /api/tv-sync)
    // (the table's readings first, then the ones /api/k-readings works out now - a key already there is kept, as before)
    for (const x of kRes.rows as { key: string; v: string }[]) if (!(x.key in KM)) { try { KM[x.key] = JSON.parse(x.v); } catch { /* skip a bad row */ } }
    for (const [k, v] of Object.entries((kApi as { v?: Record<string, (number | string)[]> } | null)?.v ?? {})) if (!(k in KM)) KM[k] = v;
    // the quiet days of the Selected exit (Bounce M1-M6), from the site's own gold 1-minute candles
    // h4: UTC 4-hour ADX by bar start (unix s), DEMO V1; c1: C1 trend-day H1 bars
    const dj = dayApi as { days?: Record<string, DayRange>; h4?: Record<string, number>; c1?: Record<string, number>; sh?: Record<string, number>; four?: FourData; d1?: GoldenData["d1"]; bo?: BoCand[] } | null;
    const quiet: Record<string, DayRange> = dj?.days ?? {}, h4: Record<string, number> = dj?.h4 ?? {}, c1: Record<string, number> = dj?.c1 ?? {};
    const rrOut = ({ rb: rrRows.filter((r) => String(r.key).startsWith("GRB|")).map(toRr), rc: rrRows.filter((r) => String(r.key).startsWith("GRC|")).map(toRr) });
    // km: the Part K readings read here beyond kmove.json (a stored copy of the data carries them to the page)
    const km = Object.fromEntries(Object.entries(KM).filter(([k]) => !KM_BASE.has(k)));
    const seen = { ...seenOf(rows, (r) => r.opened_at ?? r.closed_at), ...seenOf(rrRows, (r) => r.closed_at), ...seenOf(brRows, (r) => r.opened_at ?? r.closed_at) };
    addSeen(seen);
    return { seen, readAt: new Date().toISOString(), bo: dj?.bo, four: dj?.four, d1: dj?.d1, h4, c1, sh: dj?.sh ?? {}, km, script: sz, skipped: skFix, live: lv, brk: brkOut, rr: rrOut, hidden: hiddenOut, quiet, error: errors[0] ?? "" };
}

// gold's trading-day ranges and the quiet day (/api/day-ranges): q = quiet, y = yesterday's range, a = the 20-day average
export type DayRange = { r: number; y: number | null; a: number | null; q: boolean | null; t?: number; e20?: number; e50?: number; n?: number };   // n = 1-minute candles of the day   // t = daily trend reading (1 bullish, -1 bearish, 0 equal)
// bo = the Golden Breakout signals (/api/day-ranges); gt = the taken Golden Grid trades [entry (unix s), side] for its Golden Grid
// point, worked out once on the server (golden-snapshot.ts) so every page and the connector use the same breakouts
// qsw = the positions of the quarter switch, qt = the highest day result of each closed trading day (Day guard), qtOn = use qt (a
// copy with only the rows of the last days)
// 30 Dec (app/day-starts.ts): product -> trading day -> the demo account line's closed balance at its start (b) and the highest before it (h)
export type DayStarts = Partial<Record<"grid" | "signals" | "harvest" | "breakout", Record<string, { b: number; h: number }>>>;
// asBooked (31 Dec) = each trade with the switches of its own minute (the demo accounts), else every trade with those of now; qn = the day
// tops as qt with the switches of now (the pages; qt = the demo accounts')
export type GoldenData = { asBooked?: boolean; qn?: Record<string, number>; starts?: DayStarts; swl?: SwChange[]; pc?: PageClose[]; qsw?: QSw; qt?: Record<string, number>; qtOn?: boolean; seen?: Record<string, number>; readAt?: string; bo?: BoCand[]; gt?: [number, number][]; gb?: [number, number][]; bk?: BoKeep; four?: FourData; d1?: Record<string, [number, number, number, number]>; km?: Record<string, (number | string)[]>; h4?: Record<string, number>; c1?: Record<string, number>; sh?: Record<string, number>; script: ScriptZone[]; skipped: ScriptZone[]; live: Live[]; brk: BrRow[]; rr: { rb: RrRow[]; rc: RrRow[] }; hidden: string[]; quiet: Record<string, DayRange>; error: string };
// a trade closed by hand on the page: its row's key, the time (unix ms) and the price
export type PageClose = { key: string; at: number; px: number; p?: "grid" | "harvest" };   // p = on that product only (without it: everywhere)
export const EMPTY_GOLDEN: GoldenData = { script: [], skipped: [], live: [], brk: [], rr: { rb: [], rc: [] }, hidden: [], quiet: {}, error: "" };
// the period of a "days" choice: [from, to) in ms on the trading day (shared by the Golden Grid page and the Golden Dashboard)
export function periodRange(days: DayMode, dFrom = "", dTo = "") {
  const tdNow = tradingDayOf(Date.now()), today = tradingDayStart(tdNow);
  const monthStart = (back: number) => { const d = new Date(`${tdNow}T12:00:00Z`); return tradingDayStart(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)).toISOString().slice(0, 10)); };
  // 17 Dec page layout: This year / Last year (from the trading day of 1 January)
  const yearStart = (back: number) => tradingDayStart(`${Number(tdNow.slice(0, 4)) - back}-01-01`);
  // trading week: from Sunday 17:00 New York, named by its Monday
  const wk = tradingWeekOf(tdNow);
  const [from, to] = days === "today" ? [today, Infinity] : days === "yesterday" ? [tradingDayStart(addDay(tdNow, -1)), today]
    : days === "week" ? [tradingDayStart(wk), Infinity] : days === "lastweek" ? [tradingDayStart(addDay(wk, -7)), tradingDayStart(wk)]
    : days === "all" ? [0, Infinity] : days === "since" ? [tradingDayStart("2026-11-02"), Infinity] : days === "month" ? [monthStart(0), Infinity] : days === "lastmonth" ? [monthStart(1), monthStart(0)]
    : days === "year" ? [yearStart(0), Infinity] : days === "lastyear" ? [yearStart(1), yearStart(0)]
    : days === "custom" ? [dFrom ? tradingDayStart(dFrom) : 0, dTo ? tradingDayStart(addDay(dTo, 1)) : Infinity] : [tradingDayStart(addDay(tdNow, -(Number(days) - 1))), Infinity];
  const dayLabel = days === "custom" ? `${dFrom || "…"} to ${dTo || "…"}` : DAY_OPTIONS.find((d) => d.value === days)?.label ?? days;
  return { from, to, today, dayLabel };
}
export type DtMode = "clear" | "4h";
// 23 Dec: the state of a trading day, read once at its start (paper lines T2 / RM / TG): lab = the daily label (1 up, -1 down,
// 0 equal), h4 = H4 EMA 20 / EMA 50 of the last closed H4 candle, state from the two, tg = the Turn guard light and its readings
export type DayState = "BULL" | "CORRECTION" | "BEAR" | "REBOUND";
export type PpDay = { lab: number | null; e20: number | null; e50: number | null; h4: number | null; state: DayState | null; tg: { on: boolean; pct: number | null; n: number; hit: number; days: string[] } };
// 24 Dec (team, compounding option): the lots of an account line (Fixed / Ladder / Weekly) for the whole page. lot = the trade's
// lot on that line (key = tk ?? key); skip = a trade the line does not place, with its reason (7% side limit / Account stop).
// Worked out from the page's own trades (acct-lines.ts lotPlan); the gates keep the page lots (they scale with the line's factor)
export type LotPlan = { id: string; mode: "fixed" | "ladder" | "weekly"; acct: number; lot: Map<string, number>; skip: Map<string, string>; vals?: Map<string, number> };   // vals (2 Jan 2027): the whole result of a trade kept over 16:45 New York, a lot, after the cost
export type GoldenFilters = { r24?: boolean; bo3?: boolean; m4l?: boolean; gx?: boolean; omd?: boolean; room?: boolean; bsz?: boolean; hv?: boolean; tl?: SwTl | null; rw?: boolean; mt?: boolean; qz?: QZ | null; bo2?: boolean; af?: boolean; day4?: boolean; qt?: boolean; qtP?: boolean; sch?: boolean; schP?: boolean; schH?: boolean; schO?: boolean; lp?: LotPlan | null; hl?: boolean; ss?: boolean; t2?: boolean; rm?: boolean; tg?: boolean; md?: boolean; mdP?: boolean; mdLn?: number; mdU?: number; mdS?: number; mdE?: number; gm?: boolean; gmP?: boolean; gmU?: number; gmS?: number; rtc?: boolean; rtcN?: number; rtcE?: number; nyl?: boolean; nylD?: number; nylK?: number; qa?: boolean; qa4?: boolean; qb?: boolean; qc?: boolean; qd?: boolean; qe?: boolean; sc?: boolean; scT?: ScScope | "4"; scN?: number; sc15?: boolean; scF?: boolean; bt?: boolean; btU?: number; btT?: "4" | "all"; btL?: boolean; rt?: boolean; rtU?: number; rtL?: number; wsw?: boolean; na11?: boolean; d2?: boolean; b24?: boolean; dtm?: DtMode; bba?: boolean; nyr?: boolean; a1s?: boolean; dtp?: boolean; dtN?: number; gbl?: boolean; s6c?: boolean; t4r?: boolean; v1s?: boolean; n1?: boolean; q1?: boolean; s1?: boolean; s2?: boolean; s3?: boolean; s4?: boolean; s5a?: boolean; s5b?: boolean; s6a?: boolean; s6b?: boolean; c1?: boolean; zl?: boolean; sw?: boolean; days: DayMode; dFrom: string; dTo: string; tf: string[]; session: "all" | Session; side: "all" | "buy" | "sell"; res: "all" | "skip" | Res; strat: number; demo: boolean; loading: boolean; v1?: boolean };   // v1 = Golden Flow V1 (15 Dec), on unless false
// the order-block labels depend on the data only (not the filters): worked out once per data set
const LAB_CACHE = new WeakMap<GoldenData, Map<string, unknown>>();
// 24 Dec (switch cards): after one switch setting, keep only the readings that no switch changes (H1 bars, ADX, turns, the
// switch hits) and drop the rest (the rows, the paper days and the labels of that setting: a run of every switch the other way
// would keep ~50 copies of every row, gigabytes)
const KEEP_KEY = (k: string) => k === "h1bars" || k === "h1adx" || k.startsWith("h1turns|") || k.startsWith("sw|");
export function dropRowCache(data: GoldenData) { const m = LAB_CACHE.get(data); if (m) for (const k of [...m.keys()]) if (!KEEP_KEY(k)) m.delete(k); }
function labCached<T>(data: GoldenData, key: string, make: () => T): T { const m = LAB_CACHE.get(data) ?? new Map<string, unknown>(); LAB_CACHE.set(data, m); if (!m.has(key)) m.set(key, make()); return m.get(key) as T; }
// everything the page works out from the data and its filters (the cards, tables, rules, labels, export)
export function computeGolden(data: GoldenData, f: GoldenFilters) {
  const { live } = data;
  // 17 Dec (data fixes item 6): the real entry / exit minute where the script stamped the chart candle (entry-exit-minutes.json),
  // before anything reads the times, so every clock rule (pause, Fed window, sessions, New York first hour ...) uses the real minute
  const mIso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "+00:00"), mSp = (s: number) => new Date(s * 1000).toISOString().slice(0, 19).replace("T", " ");
  const mTag = (f?: number[]) => (f ? [f[0] ? "entry" : "", f[1] ? "exit" : ""].filter(Boolean).join(" and ") : "");
  // 18 Dec reply, D2: the rebuilt zones only with the switch (off by default)
  const d2On = f.d2 === true;
  // 22 Dec evening, item 6: the rows the list above does not hold (23-27 Nov, 17-18 Dec and every new one), the same rule worked
  // out here on the 1-minute candles: the time is the start of the trade's own chart candle and the entry price is not inside that
  // minute -> the first minute of that chart candle that reaches the price (none found = the script's time stays)
  const PX0 = minutePx(data.four);
  const realMin = (iso: string, tf: string, price: string | number | null | undefined): number | null => {
    const t = Date.parse(iso), n = Number(tf), px = typeof price === "number" ? price : num(String(price ?? ""));
    if (!PX0 || px == null || !Number.isFinite(t) || !(n >= 2) || t % 60000) return null;
    const m0 = t / 60000; if (m0 % n) return null;
    const at = (m: number) => { const i = m - PX0.pb; return i >= 0 && i < PX0.c.length && !Number.isNaN(PX0.c[i]) ? i : -1; };
    const inM = (i: number) => PX0.l[i] - 0.005 <= px && px <= PX0.h[i] + 0.005;
    const i0 = at(m0); if (i0 < 0 || inM(i0)) return null;
    for (let m = m0 + 1; m < m0 + n; m++) { const i = at(m); if (i >= 0 && inM(i)) return m * 60; }
    return null;
  };
  const script = data.script.filter((z) => d2On || !z.d2).map((z) => { const f = MINS.bounce[z.key + z.touch] ?? (() => { const s = realMin(z.touch, z.tf, z.entry); return s ? [s, 0] : undefined; })(); return f ? { ...z, touch: f[0] ? mIso(f[0]) : z.touch, exitT: f[1] ? mSp(f[1]) : z.exitT, exitClosed: f[1] ? false : z.exitClosed, minFix: mTag(f) } : z; });
  const skipped = data.skipped.filter((z) => d2On || !z.d2).map((z) => { const f = MINS.bounce[z.key + z.touch] ?? (() => { const s = realMin(z.touch, z.tf, z.entry); return s ? [s, 0] : undefined; })(); return f ? { ...z, touch: f[0] ? mIso(f[0]) : z.touch, exitT: f[1] ? mSp(f[1]) : z.exitT, minFix: mTag(f) } : z; });
  const brk = data.brk.map((x) => { const f = MINS.brk[x.key] ?? (() => { const s = realMin(x.t, x.tf, x.entry); return s ? [s, 0] : undefined; })(); return f ? { ...x, t: f[0] ? mIso(f[0]) : x.t, exit: f[1] ? mSp(f[1]) : x.exit, minFix: mTag(f) } : x; });
  const rrM = (x: RrRow) => { const f = MINS.rr[x.key] ?? (() => { const s = realMin(x.trig, x.tf, x.lvl); return s ? [s, 0] : undefined; })(); return f ? { ...x, trig: f[0] ? mIso(f[0]) : x.trig, exitT: f[1] ? mSp(f[1]) : x.exitT, minFix: mTag(f) } : x; };
  const rr = { ...data.rr, rb: data.rr.rb.map(rrM), rc: data.rr.rc.map(rrM) };
  const quiet = data.quiet ?? {};
  const { days, dFrom, dTo, tf, session, side, res, strat, demo, loading } = f, v1 = f.v1 !== false, swOn = f.sw !== false, zlOn = f.zl === true, c1On = f.c1 === true, tl = f.tl ?? null, tlK = tl ? `|tl${JSON.stringify(tl)}` : "";
  // 17 Dec four switches, each its own on / off, on unless false: 1 no Reclaim H1-H4, 2 lot x1.3 on aligned Bounce / Reclaim,
  // 3 pause Bounce / Reclaim after a big move has stalled, 4 no Rebound 01:00-01:59 UTC
  // 17 Dec switch 5 (Fed rule): 5a Fed day New York on unless false, 5b Day after Fed off unless true
  let s1 = f.s1 !== false, s2 = f.s2 !== false, s3 = f.s3 !== false, s4 = f.s4 !== false, s5a = f.s5a !== false, s5b = f.s5b === true;
  // 17 Dec switch 6 (tide, version 2): 6a no Reclaim at tide 0, 6b lot x1.13 at tide 4; both off unless true
  let s6a = f.s6a === true, s6b = f.s6b === true;
  const fourKey = `${+s1}${+s2}${+s3}${+s4}${+s5a}${+s5b}${+s6a}${+s6b}`;
  // 17 Dec (switches note): 6c = 6a only when the day ran 2 H1 ATR against the trade (on unless false); t4r = Tide 4 release;
  // v1s = V1 Shanghai volume skip; n1 = N1 New York lock; q1 = Q1 quiet day holds Strike (each off unless true)
  let s6c = f.s6c !== false, t4r = f.t4r === true, v1s = f.v1s === true, n1 = f.n1 === true, q1 = f.q1 === true;
  // 18 Dec: dtp = Double turn pause (on unless false) with dtN H1 candles (8), gbl = Give-back lock (off unless true)
  let dtp = f.dtp !== false, gbl = f.gbl === true; const dtN = Math.max(2, Math.min(48, Math.round(f.dtN ?? 8)));
  // 18 Dec v2: dtm = how long the pause lasts ("clear" = until clear, the default; "4h"); bba = Bull→Bear Asia only (on unless
  // false); nyr = NY first hour release (on unless false); a1s = Rebound 3-zone target (on unless false)
  const dtm: DtMode = f.dtm === "4h" ? "4h" : "clear"; let bba = f.bba !== false, nyr = f.nyr !== false, a1s = f.a1s !== false;
  // 18 Dec v4: b24 = Bounce lot with the 24-hour move (on unless false, on trial; Golden Grid only)
  const b24 = f.b24 !== false;
  // 24 Dec (team, Part 3): hl = Hour lots (a trade's lot x1.25 entered 01:00-10:59 New York, else x0.75; Golden Break unchanged),
  // ss = Side stop (Golden Grid only); both off unless true (the Golden Grid page and the dashboard turn them on, GRID_SW)
  const hl = f.hl === true; let ss = f.ss === true;
  // 28 Dec setup (team, points 2A / 2B), off unless true: bo2 = Two breakouts open (x1.25 when 2 or more taken Golden Breakouts on
  // the trade's side, entered in an earlier minute, exit later than its entry minute); afl = Afternoon lots (from 13:00 PKT to the
  // day's end x1.5 when the day's five readings all point to the trade's side, else x0.75). One more factor each: every factor
  // multiplied first, then rounded to the nearest 0.01 (at least 0.01); the gates, the Side stop and the 7% side limit read the lot
  // without the Afternoon lots
  const bo2 = f.bo2 === true, afl = f.af === true, day4 = f.day4 === true;
  // 24 Dec (team, message 1), off unless true: qt = Quiet Tide (gate), qtP = on paper; sch = Second chance (event; not booked yet,
  // so on = paper), schP = on paper, schH = the half lot (else the full lot), schO = the Side stop obeyed (else ignored)
  let qt = f.qt === true; const qtP = qt || f.qtP === true, schOn = f.sch === true, schP = schOn || f.schP === true, schH = f.schH === true, schO = f.schO === true;
  // 22 Dec part 1 (on unless false): the quiet-day lines Q1a (with its tide-4 line qa4), Q1b-Q1e; sc = second close (scT tides
  // "4" / "34", scN closes 2 / 3, sc15 the 150-pip line, scF "further against", off unless true); bt = Bounce target at tide 4 (btU $12
  // / $10, btT tides "4" / "all", btL the lock at $7). Off unless true: wsw = W (Reclaim against the daily trend 00:45-01:15 UTC skipped),
  // na11 = NA 11 (no new tide 4 trade while the same side's open trades stand $11 against on average)
  let qa = f.qa !== false, qa4 = f.qa4 !== false, qb = f.qb !== false, qc = f.qc !== false, qdl = f.qd !== false, qe = f.qe !== false;
  let sc = f.sc !== false, sc15 = f.sc15 !== false, scF = f.scF === true; const scT: ScScope = f.scT === "ball" ? "ball" : f.scT === "t4" || f.scT === "4" ? "t4" : "i1", scN = f.scN === 3 ? 3 : 2;
  let bt = f.bt !== false, btL = f.btL !== false; const btU = f.btU === 10 ? 10 : 12, btT: "4" | "all" = f.btT === "all" ? "all" : "4";
  let rt = f.rt !== false; const rtU = f.rtU === 16 ? 16 : 20, rtL = f.rtL === 7 ? 7 : 9;
  let wsw = f.wsw === true, na11 = f.na11 === true;
  // 22 Dec note 1 Rebound two-close stop (off unless true): rtcN closes in a row 1 / 2 / 3, rtcE the emergency 1.5 / 2.0 x the zone distance
  let rtc = f.rtc === true; const rtcN = f.rtcN === 1 || f.rtcN === 3 ? f.rtcN : 2, rtcE = f.rtcE === 2 ? 2 : 1.5;
  // 22 Dec (decided) New York lock (off unless true): nylD the day line 60,000 / 50,000 / 80,000 at the full lot (= 6,000 / 5,000 / 8,000 at the base lot 0.1), nylK the ATR 1.5 / 1.25 / 1.0
  let nyl = f.nyl === true; const nylD = f.nylD === 50000 || f.nylD === 80000 ? f.nylD : 60000, nylK = f.nylK === 1.25 || f.nylK === 1 ? f.nylK : 1.5;
  // 23 Dec notes 3 / 5 (off unless true): md / gm = traded; mdP / gmP = worked out on paper; mdLn the score line 0.2 (0.1 /
  // 0.3), mdU / gmU the first target $25 ($20 / $30; Move-day also $28, 28 Dec), mdS / gmS the step to the entry $9 ($7 / $11; Move-day also $12), mdE entries before 18:00 PKT (16:00 / 20:00)
  let md = f.md === true; const mdP = md || f.mdP === true, mdLn = f.mdLn === 0.1 || f.mdLn === 0.3 ? f.mdLn : 0.2, mdU = f.mdU === 20 || f.mdU === 28 || f.mdU === 30 ? f.mdU : 25,
    mdS = f.mdS === 7 || f.mdS === 11 || f.mdS === 12 ? f.mdS : 9, mdE = f.mdE === 660 || f.mdE === 900 ? f.mdE : 780;
  let gm = f.gm === true; const gmP = gm || f.gmP === true, gmU = f.gmU === 20 || f.gmU === 30 ? f.gmU : 25, gmS = f.gmS === 7 || f.gmS === 11 ? f.gmS : 9;
  // 23 Dec paper lines (off unless true; on paper on every product): t2 = T2 (a taken Reclaim against the daily label at tide 2),
  // rm = RM (while the label is up, a taken Bounce / Reclaim sell at tide 0-2), tg = TG (no new trade on a day the Turn guard light is on)
  let t2 = f.t2 === true, rm = f.rm === true, tg = f.tg === true;
  // 28 Dec note, part 2: hold a quarter (null = off); worked out once the rows of every play are built (quarterPass)
  const qz = f.qz ?? null;
  // 30 Dec (team note): rw = Wait for the retracement, mt = Market turn (both off unless true)
  let rw = f.rw === true, mt = f.mt === true;
  // 30 Dec: the history of the switches (tl, switch-log.ts): every rule reads its switch as it was at the entry minute of the trade it
  // looks at. at(ms) sets them for the row in hand (only while the rows are built, back to now at the end); on1 = one switch at a row
  const NOW = { s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, gbl, bba, nyr, a1s, ss, qt, qa, qa4, qb, qc, qd: qdl, qe, sc, sc15, scF, bt, btL, rt, wsw, na11, rtc, nyl, md, gm, t2, rm, tg, rw, mt };
  const tlT = tl ? [...new Set(Object.values(tl).flatMap((l) => l.map(([t]) => t)))].sort((a, b) => a - b) : null;
  let tlSeg = -1;
  const at = (ms: number) => {
    if (!tl || !tlT || Number.isNaN(ms)) return;
    let g = 0; while (g < tlT.length && tlT[g] <= ms) g++;
    if (g === tlSeg) return; tlSeg = g;
    ({ s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, gbl, bba, nyr, a1s, ss, qt, qa, qa4, qb, qc, qd: qdl, qe, sc, sc15, scF, bt, btL, rt, wsw, na11, rtc, nyl, md, gm, t2, rm, tg, rw, mt } = swAt(NOW, tl, ms));
  };
  const atR = (r: Row) => { if (tl) at(Date.parse(r.rl?.t0 ?? r.t)); };
  const on1 = (k: string, now: boolean, iso: string | undefined) => (tl?.[k] ? tlAt(tl[k], Date.parse(iso ?? "")) : now);
  const newKey = `|${+schOn}${+(schOn && schH)}${+(schOn && schO)}|${+t2}${+rm}${+tg}|${+md}${+mdP}${mdLn}${mdU}${mdS}${mdE}|${+gm}${+gmP}${gmU}${gmS}|${+rtc}${rtcN}${rtcE}|${+nyl}${nylD}${nylK}|${+s6c}${+t4r}${+v1s}${+n1}${+q1}${+zlOn}${+dtp}|${dtN}|${+gbl}|${dtm}${+bba}${+nyr}${+a1s}${+b24}${d2On ? "|d2" : ""}|${+qa}${+qa4}${+qb}${+qc}${+qdl}${+qe}|${+sc}${scT}${scN}${+sc15}${+scF}|${+bt}${btU}${btT}${+btL}|${+rt}${rtU}${rtL}|${+wsw}${+na11}|${+hl}${+ss}|${+qt}|${+bo2}${+afl}|${qz?.id ?? ""}|${+rw}${+mt}${tlK}`;
  // filters shared by everything on the page (time, chart, session, side)
  // 15 Dec: the day filters use the trading day (to 17:00 New York, named by the date it ends on)
  const { from, to, today, dayLabel } = periodRange(days, dFrom, dTo);
  const tdNow = tradingDayOf(Date.now());
  const pass = (iso: string, rowTf: string, rowSide: string) => {
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && ms >= from && ms < to && (tf.length === 0 || tf.includes(rowTf)) && (session === "all" || sessionOf(iso) === session) && (side === "all" || rowSide.toLowerCase() === side);
  };
  const demoTf = (s: string) => { const m = /^([MH])(\d+)$/i.exec(s.trim()); return m ? String(m[1].toUpperCase() === "H" ? Number(m[2]) * 60 : Number(m[2])) : s; };
  const sShown = script.filter((z) => pass(z.touch, z.tf, z.side));
  const skShown = skipped.filter((z) => pass(z.touch, z.tf, z.side));
  const lShown = live.filter((t) => pass(t.created || t.date, demoTf(t.tf), t.side));
  const brShown = brk.filter((x) => pass(x.t, x.tf, x.side));
  const rrOf = (which: "rbs" | "rcs") => (which === "rbs" ? rr.rb : rr.rc).filter((x) => pass(x.trig, x.tf, x.side));

  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
  const sRun = sum(sShown.map((z) => z.run)), sStrike = sum(sShown.map((z) => z.strike)), sSplit = sum(sShown.map((z) => z.split));
  // Golden Guard (M1-M6): compared with the other three exits on the SAME zones (the ones that have a Guard result)
  const gShown = sShown.filter((z) => z.guard != null);
  const sGuard = { n: gShown.length, guard: sum(gShown.map((z) => z.guard ?? null)), run: sum(gShown.map((z) => z.run)), strike: sum(gShown.map((z) => z.strike)), split: sum(gShown.map((z) => z.split)) };
  const weeks = (() => {
    const m = new Map<string, { n: number; run: number; strike: number; split: number; gn: number; guard: number; grun: number }>();
    for (const z of sShown) { const w = tradingWeekOf(tradingDayOf(Date.parse(z.touch))); const o = m.get(w) ?? { n: 0, run: 0, strike: 0, split: 0, gn: 0, guard: 0, grun: 0 }; o.n++; o.run += z.run ?? 0; o.strike += z.strike ?? 0; o.split += z.split ?? 0; if (z.guard != null) { o.gn++; o.guard += z.guard; o.grun += z.run ?? 0; } m.set(w, o); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  })();
  const rrSum = (which: "rbs" | "rcs") => { const xs = rrOf(which), t = xs.filter((x) => x.traded); return { n: xs.length, traded: t.length, wins: t.filter((x) => (x.own ?? 0) > 0).length, usd: sum(t.map((x) => x.own)) }; };
  const rbS = rrSum("rbs"), rcS = rrSum("rcs");
  const brT = brShown.filter((x) => x.trig);
  const brS = { n: brShown.length, traded: brT.length, wins: brT.filter((x) => (x.res ?? 0) > 0).length, usd: sum(brT.map((x) => x.res)) };
  // 11 Dec: the rule marks of one row (see RULES above)
  const r1Yes = (z: ScriptZone) => z.reason.includes("MONDAY START") || z.gate.split("~")[3] === "1";
  // Golden_Bounce.pine v1.43: switch B / C released the zone in the script itself (gate log '~' field 8 = B / C)
  const relTagOf = (z: ScriptZone) => { const t = z.gate.split("~")[7] ?? ""; return t === "B" || t === "C" ? t : ""; };
  const mdLive = (z: ScriptZone) => { const g = z.gate.split("~"); return g[0].split(",")[31] === "SKIP" && (g[4] ?? "").includes(".") && Number(g[4]) >= 2; };
  const mdOf = (z: ScriptZone): { dist: number | null; take: boolean } => {
    if (!z.reason.startsWith("SKIP RANGING")) return { dist: null, take: false };
    const g = z.gate.split("~"), sd = g[4] ?? "";
    if (sd.includes(".")) { const dist = Number(sd), ms = Date.parse(z.touch), own = z.reason.includes(" / ") && !z.reason.split(" / ")[1].includes("FLIP");
      return { dist, take: dist >= 2 && !own && !newsAt(ms) && !pauseAt(ms) && g[3] !== "1" }; }
    const v = MD_V[z.key]; return v ? { dist: v[0], take: v[1] === 1 } : { dist: null, take: false };
  };
  const oldH = (x: RrRow) => (x.brkU == null || !Number.isFinite(Date.parse(x.trig)) ? null : Math.round((Date.parse(x.trig) - x.brkU * 1000) / 360000) / 10);
  // lh (Golden Signals Night, 15 Dec): taken but for the late-hours pause alone (the clear-15-minute-trend skip ignored, as in
  // Golden Signals); pauseBase = a row the script itself paused ("PAUSE: LATE HOURS", paper result kept)
  const rlMake = (marks: (Rule | false)[], raw: boolean, inBase: boolean, pl: number | null, t0: string, ex: (number | null)[] = [], k: KInfo | null = null, pauseBase = false): RowRules => {
    const m = marks.filter(Boolean) as Rule[], rel = m.includes("Golden Flow V1 released"), relE = m.includes("Release E"), skips = (r: Rule) => SKIP_RULES.has(r) && !(rel && r === "Golden Flow") && !(relE && r === "Golden Pulse"); return { lh: (inBase || pauseBase) && m.includes("Late hours") && m.every((r) => r === "Late hours" || r === "Clear 15-minute trend"), marks: m, raw, pl, t0, inR: inBase && !m.some(skips), inS: inBase && !m.some((r) => skips(r) && r !== "Clear 15-minute trend"), sk: pl == null ? null : ex[0] ?? null, sp: pl == null ? null : ex[1] ?? null, gd: pl == null ? null : ex[2] ?? null, k };
  };
  const per = (p: Play) => { const t = lShown.filter((x) => x.play === p); const closed = t.filter((x) => x.result !== "open"); return { n: t.length, open: t.length - closed.length, wins: closed.filter((x) => (x.usd ?? 0) > 0).length, closed: closed.length, usd: sum(closed.map((x) => x.usd)) }; };

  // the rows of one strategy, from the script or from its demo account
  const mv = (a: number | null, b: number | null) => (a == null && b == null ? "" : `+${a ?? "—"} / -${Math.abs(b ?? 0) || "—"}`);
  const fx = (v: number) => v.toFixed(2);
  const isoUtc = (u: string) => (u ? new Date(`${u.replace(" ", "T")}${u.length <= 16 ? ":00" : ""}Z`).toISOString() : "");   // "2026-12-05 02:05[:00]" (UTC) -> ISO
  const money = (v: number | null) => (v == null ? "—" : usd(v));
  // 23 Dec: the row texts give the paper results at the base lot 0.1 (the rows table shows 0.1 lot)
  const m01 = (v: number | null) => money(v == null ? null : v * ONE);
  // gate inputs of Rebound / Reclaim: base, gap14, gap50, struct M30, struct H1, fast M15, fast H1, fast, M30 EMA, zone break, rule, trend used, pot, session, H1 ADX
  const gin = (s: string) => { const f = s.split(","); return { rule: f[10] ?? "", trend: Number(f[11]), pot: f[12] ?? "", sess: f[13] ?? "", adx: f[14] ?? "", zoneBreak: f[9] ?? "" }; };
  const rrTps = (x: RrRow, i: number) => { const l = num(x.lvl), d = x.d, dir = x.side.toLowerCase() === "buy" ? 1 : -1; if (l == null || d == null) return [];
    return [`TP1 (half) ${fx(l + dir * (i === 2 ? 0.5 : 1) * d)}`, `1 zone ${fx(l + dir * d)}`, `3 zones ${fx(l + dir * 3 * d)}`, `4 zones ${fx(l + dir * 4 * d)}`]; };
  // 16 Dec "exit point": the time and price of each exit, from the script's own results at 1 lot from E1 / the entry level
  // (USD = price move x 100). Strike: TP1 (its time from the script) or, stopped before TP1, the same exit as Run. Run: half at TP1,
  // the rest at its exit -> price = entry + (2 x Run - TP1 move); without TP1 = entry + Run. Guard (Bounce M1-M6): 30 % at TP1, the
  // rest at its exit -> price = entry + (Guard - 0.3 x TP1 move) / 0.7; out before TP1 (or a loss) = entry + Guard.
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const nearU = (a: number | null | undefined, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.15;   // prices to 3 decimals, results to the cent
  const ptsOf = (e: number | null, dir: number, t1: number | null, hit: boolean | null, runT: string, t1T: string, run: number | null | undefined, strike: number | null | undefined): ExitPts => {
    if (e == null) return {};
    const at = (u: number) => r3(e + (dir * u) / 100), tpU = t1 == null ? null : (t1 - e) * dir * 100;
    const out: ExitPts = { t1: { px: t1, t: hit ? t1T : "", hit } };
    if (run != null) out.run = { t: runT, px: hit == null ? null : hit ? (tpU == null ? null : at(2 * run - tpU)) : at(run) };
    if (strike != null) out.strike = hit ? { t: t1T, px: t1 } : { t: runT, px: at(strike) };
    return out;
  };
  // 17 Dec D5 / 18 Dec item 11: a runner without its own exit time (the script sends the all-parts time) - the M5 close it
  // left on, found on the 1-minute candles: the first M5 candle after the first target (to the all-parts time) that closed beyond
  // its EMA50 against the trade at the runner's price (to the cent); its close minute is the runner's exit. None = stays "late".
  const PXr = minutePx(data.four);
  const m5RunAt = (dir: number, X: number, fromIso: string, toIso: string) => {
    const f = data.four; if (!PXr || !f?.m5) return null;
    const a = Math.floor(Date.parse(fromIso) / 60000), z = Math.floor(Date.parse(toIso) / 60000);
    if (!Number.isFinite(a) || !Number.isFinite(z)) return null;
    for (let m = a; m < z; m++) {
      if ((m + 1) % 5) continue;
      const i = m - PXr.pb, c = i >= 0 && i < PXr.c.length ? PXr.c[i] : NaN;
      if (!(Math.abs(c - X) <= 0.0101)) continue;
      const sg = f.m5[m + 1 - f.base / 60];
      if (dir === 1 ? sg === "-" : sg === "+") return (m + 1) * 60000;
    }
    return null;
  };
  const bounceXp = (z: ScriptZone, runT: string): ExitPts => {
    const e = num(z.entry), dir = z.side.toLowerCase() === "buy" ? 1 : -1, tp1 = num(String(z.tp).split("/")[0]?.trim());
    if (e == null) return {};
    // the script's first target: M1-M6 with the 100-pip M5-close stop E1 + 70 pips, otherwise TP1 (the one the Strike result shows)
    const cands = [...(low6(z.tf) ? [r3(e + dir * 7)] : []), ...(tp1 != null ? [tp1] : [])];
    const hitT1 = cands.find((t) => nearU(z.strike, (t - e) * dir * 100));
    const t1 = hitT1 ?? cands[0] ?? null;
    // the TP1 time: the script's own; a recalculated row (its result from 1-minute candles) or a row without it: tp1 fix
    const fx = EXITS.tp1.bounce[z.key], t1u = z.recalc ? "" : z.t1x ?? "", t1Fix = !t1u && hitT1 != null && fx != null;
    const hit = hitT1 != null || t1u ? true : z.strike == null ? null : false;
    const gT = z.guardT ? isoUtc(z.guardT) : "", t1T = t1u ? isoUtc(t1u) : t1Fix ? new Date(fx * 1000).toISOString() : "";
    // Guard out before TP1 (its exit came before the TP1 minute, or a loss): all out at the Guard exit
    const gHit = hit == null ? null : hit && !(t1T && gT && gT < t1T);
    const p = ptsOf(e, dir, t1, hit, runT, t1T, z.run, z.strike);
    if (p.strike && hit && t1Fix) p.strike.fix = true;
    // the Run's own exit time: the script's exit time is when ALL parts closed (Run and Split). When the runner closed on an M5 close
    // beyond the EMA50 apart from the Split's second half, its own time is the Guard's (M1-M6: the Guard's rest closes with the
    // runner), else recalculated on 1-minute candles (exit-times.json run), else the all-parts time, marked
    if (p.run && hit && t1 != null && p.run.px != null) {
      const tpU = (t1 - e) * dir * 100, Y = z.split != null ? r3(e + (dir * (2 * z.split - tpU)) / 100) : null, X = p.run.px;
      const apart = Math.abs(X - r3(e + dir * 1.0)) >= 0.02 && z.vres !== "CLOSED 02:45" && !(Y != null && Math.abs(Y - X) < 0.02);
      const rf = EXITS.run.bounce[z.key];
      const m5t = !apart || rf != null || !t1T ? null : m5RunAt(dir, X, t1T, runT);
      if (apart) p.run = gHit && z.guard != null && z.guard > 0 && gT ? { ...p.run, t: gT } : rf != null ? { ...p.run, t: new Date(rf * 1000).toISOString(), fix: true } : m5t != null ? { ...p.run, t: new Date(m5t).toISOString(), fix: true } : { ...p.run, late: true };
    }
    if (z.guard != null) p.guard = { t: gT, px: gHit == null ? null : gHit && z.guard > 0 && t1 != null ? r3(e + (dir * (z.guard - 0.3 * (t1 - e) * dir * 100)) / 70) : r3(e + (dir * z.guard) / 100) };
    return p;
  };
  // 18 Dec item 5: the 100-pip stop on the M5 close (Rebound / Reclaim M1-M6). On M2-M4 the script builds the M5 closes from
  // the 1-minute bars of its own chart; when the last of them was not in the realtime list yet, that M5 close was missed and the trade
  // stayed open to a later close. Checked here on the 1-minute candles: the first M5 close after the entry, before the first target,
  // at or beyond level -/+ $10; when it came before the script's exit, the trade (all parts: before the first target nothing is out)
  // exits there at that close. Only from 16 Nov (before it the M5 charts had no 1-minute data on TradingView and our older candles may
  // differ by a few cents) and only for a close at least 5 cents beyond the stop (a cent of feed difference changes nothing).
  const RR_M5_FROM = Date.UTC(2026, 10, 16);
  const rrM5 = (x: RrRow): RrRow => {
    const l = num(x.lvl), f = data.four;
    const xu = x.exitU ?? EXITS.rr[x.key] ?? null;
    if (!x.m5 || l == null || !PXr || !f || xu == null || !(Date.parse(x.trig) >= RR_M5_FROM)) return x;
    const dir = x.side.toLowerCase() === "buy" ? 1 : -1, s100 = l - dir * 10;
    const a = Math.floor(Date.parse(x.trig) / 60000), z = Math.floor(xu / 60);
    const fx = EXITS.tp1.rr[x.key], t1s = x.t1x ? Date.parse(isoUtc(x.t1x)) / 1000 : fx ?? null;
    if (t1s == null && x.strike != null && x.strike > 0) return x;   // first target reached, its minute not known: left as sent
    const t1 = t1s == null ? Infinity : Math.floor(t1s / 60);
    if (!Number.isFinite(a) || !Number.isFinite(z)) return x;
    for (let m = a; m + 1 < Math.min(z, t1); m++) {
      if ((m + 1) % 5) continue;
      const i = m - PXr.pb, c = i >= 0 && i < PXr.c.length ? PXr.c[i] : NaN;
      if (!Number.isFinite(c)) continue;
      if ((s100 - c) * dir < 0.05) continue;
      const pl = Math.round((c - l) * dir * 100 * 100) / 100, t = new Date((m + 1) * 60000).toISOString();
      const v = [...x.v]; v[5] = pl;
      return { ...x, own: pl, v, strike: x.strike == null ? null : pl, split: x.split == null ? null : pl, exitT: t.slice(0, 19).replace("T", " "), exitU: (m + 1) * 60,
        m5x: `Exit on the 1-minute candles: the M5 candle closed at ${t.slice(11, 16)} UTC at ${c.toFixed(3)}, beyond the 100-pip stop ${s100.toFixed(3)}; the script missed that M5 close and closed at ${new Date(xu * 1000).toISOString().slice(11, 16)} UTC (was ${m01(x.own)}, now ${m01(pl)} at 0.1 lot)` };
    }
    return x;
  };
  const rrXp = (x: RrRow, i: number, runT: string): ExitPts => {
    const l = num(x.lvl), dir = x.side.toLowerCase() === "buy" ? 1 : -1;
    // 17 Dec (data fixes item 5): d is sent to 2 decimals; the exact zone size is |level - stop| (3 decimals). The first target
    // is the one whose Strike matches: the rounded d missed the Strike by a few cents on some rows (first target hit, not marked)
    const f1 = i === 2 ? 0.5 : 1, sp = num(x.stp), dX = l != null && sp != null && !x.m5 ? Math.abs(l - sp) : null;
    const tA = l == null ? null : x.m5 ? r3(l + dir * 7) : x.d == null ? null : r3(l + dir * f1 * x.d), tB = l != null && dX != null ? r3(l + dir * f1 * dX) : null;
    const okA = x.strike != null && tA != null && l != null && nearU(x.strike, (tA - l) * dir * 100), okB = x.strike != null && tB != null && l != null && nearU(x.strike, (tB - l) * dir * 100);
    const t1 = !okA && okB ? tB : tA;
    const hit = x.t1x ? true : x.strike != null && t1 != null && l != null ? okA || okB : null;
    const fx = x.t1x ? undefined : EXITS.tp1.rr[x.key];
    const p = ptsOf(l, dir, t1, hit, runT, x.t1x ? isoUtc(x.t1x) : fx != null ? new Date(fx * 1000).toISOString() : "", x.m5 ? x.v[5] : x.v[0], x.strike);
    if (p.strike && hit && fx != null) p.strike.fix = true;
    return p;
  };
  const trendOf = (side: string, t: number) => (!Number.isFinite(t) || t === 0 ? null : (side.toLowerCase() === "buy" ? 1 : -1) * t > 0 ? "with" as const : "against" as const);
  const bounceRow = (z: ScriptZone): Row => {
    const n = Math.max(1, Math.min(4, z.filled ?? 1)), obIso = isoOfUnix(z.key.split("|").pop()?.split("_")[0]), bxFix = z.exitT ? undefined : EXITS.bounce[z.key];
    const runT = z.exitT ? isoUtc(z.exitT) : bxFix ? isoUtc(unixUtc(String(bxFix))) : "";
    return { ...BLANK, ...(z.alone ? { alone: true } : {}), xp: bounceXp(z, runT), tk: z.key, key: z.key + z.touch, play: 0, tf: z.tf, side: z.side, t: z.closed || z.touch, res: resOf(z.run), usd: z.run, entry: z.entry, stop: low6(z.tf) ? `${stop100(z.entry, z.side)} (100p M5 close)` : z.sl, exit: z.vres || z.result,
      strike: z.strike, split: z.split, guard: z.guard ?? null, other: [], move: "", tps: z.tp ? z.tp.split(/\s*\/\s*/).map((p, k) => `TP${k + 1} ${p}`) : [],
      times: [["Opened (E1 filled)", z.touch], ["Closed", z.exitT ? isoUtc(z.exitT) : bxFix ? isoUtc(unixUtc(String(bxFix))) : ""], ["OB", obIso]], trend: z.trend === "with" || z.trend === "against" ? z.trend : null, market: z.market ? `${z.market[0].toUpperCase()}${z.market.slice(1)} market${z.adx != null ? ` · ADX ${z.adx.toFixed(1)}` : ""}` : z.adx != null ? `H1 ADX ${z.adx.toFixed(1)}` : "",
      pot: z.pot, gate: z.gate ? `Gate ${z.gate.split(",")[29] || "NONE"} · ${z.gate.split(",")[32] || ""}` : "",
      levels: [...z.limits.map((p, k) => [`E${k + 1}`, p, k < n] as [string, string, boolean]), ...(low6(z.tf) ? [["Stop 100p (M5 close)", stop100(z.entry, z.side), false] as [string, string, boolean]] : []), [low6(z.tf) ? "Zone SL" : "SL", z.sl, false]],
      exitSub: [`Script: ${z.reason === LIVE_FILL ? (z.gate.includes(",SITE,~") ? "alert silent, written by the site" : "running") : z.result}${z.tpHit ? ` · TP hit ${z.tpHit}` : ""}`, ...(z.exitPx != null ? [`Exit ${z.exitPx}`] : []), ...(z.reason ? [z.reason] : [])],
      moveFor: z.maxMove == null ? "" : `+${z.maxMove.toFixed(1)}p`, moveAgainst: z.maxAgainst == null ? "" : `-${Math.abs(z.maxAgainst).toFixed(1)}p`, details: [...(z.d2 ? [z.d2] : []), ...(z.minFix ? [minNote(z.minFix)] : []), ...(z.recalc ? [recalcNote(z.recalc, z.recalcGap)] : []), ...(bxFix ? [EXIT_FIX_NOTE] : []), ...(z.exitClosed ? ["Exit time = the row's closed time (the chart candle it closed in): this script version did not send its exit minute"] : []), ...(z.runs ? [`Runs: ${z.runs}`] : [])], zid: (z.key.split("|").pop() ?? "").split("_")[0],
      rl: rlMake([r1Yes(z) && "Rule 1", fedMark(Date.parse(z.touch) / 1000) && "News rule", mdLive(z) && "Moving day", nyFirst(z.touch) && "New York first hour", lateHours(z.touch) && "Late hours", !!kOf(z.key, z.side, 0)?.k3 && "Clear 15-minute trend"], !(relTagOf(z) && !on1("sw", swOn, z.touch)), !(relTagOf(z) && !on1("sw", swOn, z.touch)), z.run, z.touch, [z.strike, z.split, z.guard ?? null], kOf(z.key, z.side, 0)) };   // switches off: a zone the script released (B / C) = the gate's skip, as in DEMO V1
  };
  // a zone the gate skipped that a rule concerns: Rule 1 skipped it (live) or the moving day takes it (paper result until it is on)
  // a MISS (17 Dec, data fixes item 4): only NOT TRIGGERED and NOT PLACED (a Break whose stop entry never filled). The
  // Bounces "ANOTHER OB HAD THE LIMITS" / "ANOTHER TRADE RUNNING" (a miss from 15 Dec) are rule skips with a paper result.
  const MISS_RE = /^$^/;
  const bounceSkRow = (z: ScriptZone): Row[] => {
    const md = mdOf(z), r1 = z.reason.includes("MONDAY START"), pz = z.reason.startsWith("PAUSE:");
    const b = bounceRow(z);
    // every other zone the gate skipped (user 15 Dec: all skips on the page): not traded, its paper result, no rule, outside every total
    if (!md.take && !r1 && !pz) return [{ ...b, ms: MISS_RE.test(z.reason), res: "notraded", usd: null, strike: null, split: null, guard: null, tLabel: "Touch",
      exit: `${z.reason || "GATE SKIP"} (if taken ${m01(z.run)}, 0.1 lot)`, rl: rlMake([], false, false, z.run, z.touch, [z.strike, z.split, z.guard ?? null], kOf(z.key, z.side, 0)) }];
    return [{ ...b, res: "notraded", usd: null, strike: null, split: null, guard: null, tLabel: "Touch",
      exit: md.take ? `MOVING DAY TAKES IT: E1 ${md.dist?.toFixed(2)} x H1 ATR beyond the day's open (if taken ${m01(z.run)}, 0.1 lot)` : `${z.reason} (if taken ${m01(z.run)}, 0.1 lot)`,
      rl: rlMake([r1 && "Rule 1", md.take && "Moving day", (md.take || pz) && nyFirst(z.touch) && "New York first hour", (md.take || pz) && lateHours(z.touch) && "Late hours", (md.take || pz) && !!kOf(z.key, z.side, 0)?.k3 && "Clear 15-minute trend"], false, md.take, z.run, z.touch, [z.strike, z.split, z.guard ?? null], kOf(z.key, z.side, 0), pz && z.reason.startsWith("PAUSE: LATE")) }];
  };
  // 17 Dec (data fixes item 3): the Break's first target = its TP1 (reached when the Strike result is TP1); the script does
  // not send its TP1 time: recalculated on 1-minute candles (exit-times.json tp1.brk, same rule as the other plays)
  const brkT1 = (x: BrRow): NonNullable<ExitPts["t1"]> | undefined => {
    const e = num(x.entry), t1 = num(x.tp), dir = x.side.toLowerCase() === "buy" ? 1 : -1;
    if (e == null || t1 == null) return undefined;
    const hit = x.strike == null ? null : nearU(x.strike, (t1 - e) * dir * 100), fx = EXITS.tp1.brk?.[x.key];
    return { px: t1, t: hit && x.t1x ? isoUtc(x.t1x) : hit && fx != null ? new Date(fx * 1000).toISOString() : "", hit };
  };
  const breakRow = (x: BrRow): Row => ({ ...BLANK, ...(x.alone ? { alone: true } : {}), xp: { ...(x.exit ? { run: { t: isoUtc(x.exit), px: num(x.exitPx) } } : {}), ...(brkT1(x) ? { t1: brkT1(x) } : {}) }, ms: !x.trig && !x.paperTrig, tk: x.key, key: x.key, play: 1, tf: x.tf, side: x.side, t: x.t, res: x.trig ? resOf(x.res) : "notraded", usd: x.trig ? x.res : null, entry: x.entry, stop: x.m5stop ? `${stop100(x.entry, x.side)} (100p M5 close)` : x.stp, exit: x.r2 === "2" ? `NOT PLACED: WRONG SIDE OF DAY'S OPEN ${x.dop} (if taken ${x.res ?? "—"})` : x.sw === "2" ? `SKIP: GOLDEN SWEEP (high swept ${x.hs ? "yes" : "no"}, low swept ${x.ls ? "yes" : "no"}; if taken ${x.res ?? "—"})` : x.why,
    strike: x.trig ? x.strike : null, split: x.trig ? x.split : null, other: [...(x.m5stop ? [["Runner with the zone stop E4", x.runE4] as [string, number | null]] : []), ["Version 1 (TP / E4 / 4 h)", x.v1], ["100p stop M5 close", x.v100c], ["100p stop touch", x.v100t]], move: mv(x.mfe, x.mae), tps: x.tp ? [`TP1 (half) ${x.tp}`, "rest: runner"] : [],
    tLabel: x.trig ? "Opened" : x.paperTrig ? "Filled (not traded)" : "Touch", times: [[x.trig ? "Closed" : "Closed (not traded)", isoUtc(x.exit)], ["First touch", isoUtc(x.touch)], ["Zone", isoOfUnix(x.zid)]],
    trend: trendOf(x.side, Number(x.trend)), market: x.adx ? `H1 ADX ${x.adx}` : "", pot: "", gate: "Gate SKIP zone (Break)",
    levels: [["Zone E1", x.e1, false], ["Zone SL", x.sl0, false], ["d", x.d == null ? "" : `$${x.d}`, false], ["Stop entry", x.entry, x.trig], ...(x.m5stop ? [["Stop 100p (M5 close)", stop100(x.entry, x.side), false] as [string, string, boolean]] : []), ["SL (E4)", x.stp, false]],
    exitSub: [...(x.exitPx ? [`Exit ${x.exitPx}`] : []), ...(x.size ? [`Size ${x.size}`] : []), ...(x.speed ? [`Speed15 ${x.speed}`] : [])],
    moveFor: x.mfe == null ? "" : `+$${x.mfe}`, moveAgainst: x.mae == null ? "" : `-$${Math.abs(x.mae)}`, details: [...(x.minFix ? [minNote(x.minFix)] : []), ...(x.recalc ? [recalcNote(x.recalc, x.recalcGap)] : []), ...(x.beyond ? [`M5 close beyond the stop: ${x.beyond}p`] : []), `Session: ${x.sess}`], zid: x.zid,
    rl: rlMake(x.paperTrig ? [(x.sw === "1" || x.sw === "2") && "Golden Sweep", !!x.fed && "News rule", nyFirst(x.t) && "New York first hour", lateHours(x.t) && "Late hours",
      (x.ga === "1" || x.ga === "2") && "Break switch A", (x.gb === "1" || x.gb === "2") && "Break switch B"] : [], x.trig, x.trig, x.paperTrig ? x.res : null, x.t, [x.strike, x.split], kOf(x.key, x.side, 1)) });
  // 15 Dec Golden Flow V1: a Reclaim Golden Flow marks goes on when it goes WITH the daily trend (the reading of its trading
  // day: EMA 20 vs EMA 50 of the daily closes, last completed day); any other rule that stops it still stops it. The script's own
  // "SKIP: GOLDEN FLOW" rows (Flow came first in the script, their paper result kept) are then taken with their paper result.
  const dayTrend = (iso: string) => quiet[tradingDayOf(Date.parse(iso))];
  const rrRow = (x0: RrRow, i: number): Row => { const x = rrM5(x0), g = gin(x.ginp);
    const dt = i === 3 ? dayTrend(x.trig) : undefined, dtr = dt?.t == null ? "" : `Daily trend ${dt.t > 0 ? "bullish" : dt.t < 0 ? "bearish" : "equal"} (EMA 20 ${dt.e20} / EMA 50 ${dt.e50})`;
    const rlive = x.traded || /^(SKIP|PAUSE): /.test(x.why);
    const rxFix = x.exitT ? undefined : EXITS.rr[x.key];
    // 16 Dec: the zones with no result before (Reclaim GATE TRADE, Rebound DEPTH FLOOR, BLOCKED TIME) get their paper result
    // like the other skipped zones: the script's own exit at 1 lot (the 100-pip M5 close stop when that stop is used, else own runner)
    // 17 Dec (the 277 skips without a result): the zones the script's own News block stopped get their paper result the same
    // way, whatever the gate said (it is in the stored data; it was used only when the gate said SKIP)
    const nores = !x.traded && /^(GATE TRADE|DEPTH FLOOR|BLOCKED TIME|NEWS)/.test(x.why);
    const paper = !x.traded && ((x.gate === "SKIP" && i === 2) || nores) ? (x.m5 ? x.v[5] : x.v[0]) ?? null : null;
    const rel = on1("v1", v1, x.trig) && i === 3 && rlive && !!x.fl && dt?.t != null && dt.t !== 0 && dt.t === (x.side.toLowerCase() === "buy" ? 1 : -1);
    return { ...BLANK, ...(x.alone ? { alone: true } : {}), xp: rrXp(x, i, isoUtc(x.exitT || (rxFix ? unixUtc(String(rxFix)) : ""))), dtr, v1: rel, hadx: g.adx !== "" && Number.isFinite(Number(g.adx)) ? Number(g.adx) : null, tk: x.key, key: x.key, play: i, tf: x.tf, side: x.side, t: x.trig, res: x.traded ? resOf(x.own) : "notraded", usd: x.traded ? x.own : null, entry: x.lvl, stop: x.stp, exit: x.why ? `${x.why}${!x.traded && (x.gate === "SKIP" || nores) && (x.m5 ? x.v[5] : x.v[0]) != null ? ` (if taken ${m01((x.m5 ? x.v[5] : x.v[0]) ?? null)}, own exit, 0.1 lot)` : ""}` : (x.m5 ? "M5 close 100p stop" : "zone stop"),
      strike: x.traded ? x.strike : null, split: x.traded ? x.split : null, other: RR_V.map((v, k) => [v, x.v[k]] as [string, number | null]), move: mv(x.mfe, x.mae), tps: rrTps(x, i),
      tLabel: x.traded ? "Opened" : "Trigger", times: [[x.traded ? "Closed" : "Closed (not traded)", isoUtc(x.exitT || (rxFix ? unixUtc(String(rxFix)) : ""))], ["First touch", isoUtc(x.touch)], ["Zone broke", isoUtc(x.brk)], ["Zone", isoOfUnix(x.zid)]],
      trend: trendOf(x.side, g.trend), market: g.adx ? `H1 ADX ${g.adx}` : "", pot: g.pot, gate: `Gate ${x.gate || "—"}${g.rule && g.rule !== "NONE" ? ` · rule ${g.rule}` : ""}`,
      levels: [["Zone E1", x.e1, false], ["Zone SL", x.sl0, false], ["d", x.d == null ? "" : `$${x.d}`, false], [i === 2 ? "Limit (125%)" : "Stop entry (75%)", x.lvl, x.traded], ["Stop", x.stp, false]],
      exitSub: [x.m5 ? "Stop: 100p on M5 close (M1-M6)" : "Stop: zone stop"], moveFor: x.mfe == null ? "" : `+$${x.mfe}`, moveAgainst: x.mae == null ? "" : `-$${Math.abs(x.mae)}`,
      details: [...(x.m5x ? [x.m5x] : []), ...(x.minFix ? [minNote(x.minFix)] : []), ...(rxFix && !x.m5x ? [EXIT_FIX_NOTE] : []), ...(x.beyond ? [`M5 close beyond the stop: ${x.beyond}p`] : []), ...(g.sess ? [`Session (script): ${g.sess}`] : []), ...(x.ginp ? [`Gate inputs: ${x.ginp}`] : [])], zid: x.zid,
      rl: (() => { const live = x.traded || /^(SKIP|PAUSE): /.test(x.why), h = i === 3 ? oldH(x) : null, rc = i === 3;
        return rlMake([(x.traded || x.why.startsWith("NEWS")) && x.fed && "News rule", rc && live && !!x.fl && "Golden Flow", rel && "Golden Flow V1 released", rc && live && !!x.pu && "Golden Pulse", rc && live && h != null && h > 72 && "Old trigger",
          rc && live && nyFirst(x.trig) && "New York first hour", !rc && live && lateHours(x.trig) && "Late hours"], x.traded, x.traded || (rel && x.why === "SKIP: GOLDEN FLOW"), live ? x.own : paper, x.trig, [x.strike, x.split], kOf(x.key, x.side, i), x.why.startsWith("PAUSE: LATE")); })() };
  };
  // 15 Dec "Selected exit" (paper, 1 lot): Rebound / Break Run; Reclaim M10-M15 Strike, other charts Run; Bounce M10+ Run,
  // M1-M6 Strike after a quiet day (yesterday's trading-day range < 0.9 x the 20-day average, read at the restart), otherwise Guard
  const selOf = (r: Row): Row => {
    const x = r.rl;
    if (!x || x.pl == null) return { ...r, sel: null, selHow: "" };
    const tf = Number(r.tf);
    if (r.play === 3 && (tf === 10 || tf === 12 || tf === 15)) return { ...r, sel: x.sk, selHow: "Strike" };
    if (r.play === 0 && tf <= 6) {
      const q = quiet[tradingDayOf(Date.parse(x.t0))]?.q;
      return q == null ? { ...r, sel: null, selHow: "quiet day not known" } : q ? { ...r, sel: x.sk, selHow: "Strike (quiet day)" } : { ...r, sel: x.gd, selHow: "Guard" };
    }
    return { ...r, sel: x.pl, selHow: "Run" };
  };
  // 15 Dec "Golden Map" (display only, the bots keep their exits): one exit per taken trade - Bounce M1-M6 Strike after a
  // quiet day, otherwise Guard (Run without a Guard result); Bounce M10+ Run; Reclaim M10-M15 Strike; Reclaim M1-M6 Strike after a
  // quiet day AND H1 ADX (the script's, last gate input) from 15 to below 25, otherwise Run; Reclaim M20+, Rebound, Break Run;
  // moving-day trades their paper value (Run)
  const c1At = (ms: number, side: string) => Number.isFinite(ms) && data.c1?.[String(Math.floor(ms / 3600000) * 3600 - 3600)] === (side.toLowerCase() === "buy" ? 1 : -1);
  // 28 Dec (open trades): the choice needs only what is known at the entry, so an open trade carries it from its entry (its result
  // stays empty). Before, an open trade had no choice: it stayed open past its Strike target until the script's runner closed
  const mapHowOf = (r: Row): string => {
    const x = r.rl!, tf = Number(r.tf), q = quiet[tradingDayOf(Date.parse(x.t0))]?.q;
    if (x.marks.includes("Moving day")) return "Run (moving day, result if taken)";
    if (r.play === 0 && tf <= 6) return q ? "Strike (quiet day)" : `Guard${q == null ? " (quiet day not known)" : ""}`;
    if (r.play === 3 && tf >= 10 && tf <= 15) return "Strike";
    if (r.play === 3 && tf <= 6) {
      const a = r.hadx ?? null;
      // 17 Dec C1 TREND DAY (switch c1): that Strike becomes Run when the last closed H1 bar at the entry is a trend-day bar of
      // the trade's side (/api/day-ranges c1: the day's extreme H1 close, 3+ H1 candles closed, 1 x H1 ATR beyond the day's open)
      if (q && a != null && a >= 15 && a < 25 && on1("c1", c1On, x.t0) && c1At(Date.parse(x.t0), r.side)) return "Run (C1 trend day)";
      if (q && a != null && a >= 15 && a < 25) return `Strike (quiet day, H1 ADX ${a})`;
      return `Run (${q == null ? "quiet day not known" : !q ? "not a quiet day" : a == null ? "H1 ADX not known" : `H1 ADX ${a}`})`;
    }
    return "Run";
  };
  const mapOf = (r: Row): Row => {
    const x = r.rl;
    if (!x) return { ...r, map: null, mapHow: "" };
    const how = mapHowOf(r);
    if (x.pl == null) return { ...r, map: null, mapHow: how };
    if (how.startsWith("Strike")) return x.sk != null ? { ...r, map: x.sk, mapHow: how } : { ...r, map: x.pl, mapHow: "Run (no Strike result)" };
    if (how.startsWith("Guard")) return x.gd != null ? { ...r, map: x.gd, mapHow: how } : { ...r, map: x.pl, mapHow: `Run (no Guard result)${how.slice(5)}` };
    return { ...r, map: x.pl, mapHow: how };
  };
  // 16 Dec "exit point": the exit point (time and price) of each row is the exit the Golden Map chose (Run, Strike or Guard);
  // a row without a Golden Map choice uses the Run exit, marked on the row
  const mxOf = (r: Row): Row => {
    const p = r.xp ?? {}, h = r.mapHow ?? "", k = r.map == null ? null : h.startsWith("Strike") ? "strike" : h.startsWith("Guard") ? "guard" : "run";
    const pt = p[k ?? "run"];
    if (!pt || !pt.t) return r;
    return { ...r, mx: { ...pt, fix: !!pt.fix || (r.details.includes(EXIT_FIX_NOTE) && pt.t === p.run?.t), used: k == null ? "Run (no Golden Map choice)" : k === "strike" ? "Strike" : k === "guard" ? "Guard" : "Run" } };
  };
  // DEMO V1 addendum: every Reclaim row carries its stop distance, zone-size lot and the lot used it replaces; the lot of a
  // row (lotOf) is the zone-size lot when the switch is on (zl), else the lot used (Move score / EMA 50 cell)
  const zlOf = (r: Row): Row => { if (r.play !== 3) return r; const z = zoneLotOf(r.entry, r.stop); return z ? { ...r, zl: { ...z, was: r.rl?.k?.lot ?? 1 } } : r; };
  // the lot: the trade's normal lot (lot used, or the zone-size lot for Reclaims), then x1.3 when switch 2 applies (0.01 steps, down;
  // no cap at 3: an aligned zone-size Reclaim can be 3.9)
  const lotBase = (r: Row) => (on1("zl", zlOn, r.rl?.t0) && r.zl ? r.zl.lot : r.rl?.k?.lot ?? 1);
  // switch 2 x1.3 (rounded down), then switch 6b x1.13 at tide 4 (rounded down, cap 3.9)
  const lot6 = (r: Row) => (r.f4?.x13 ? lotDown(lotBase(r) * 1.3) : lotBase(r));
  const x113 = (l: number) => Math.min(3.9, lotDown(l * 1.13));
  const lot7 = (r: Row) => (r.f4?.x113 ? x113(lot6(r)) : lot6(r));
  // 18 Dec v4: a Bounce's lot x1.15 with the 24-hour move (position 0.5 or more), x0.69 against it, after every other lot
  // rule, rounded down to 0.01
  const lotFull = (r: Row) => (on1("b24", b24, r.rl?.t0) && r.b24 && !preLive(r) ? lotDown(lot7(r) * r.b24.m) : lot7(r));
  // 23 Dec: the lot of a trade on the Golden Grid = the full lot x the base lot 0.1 (rounded down, at least 0.01)
  const lotNoH = (r: Row) => gridLot(lotFull(r));
  // 24 Dec (team, Part 3 A): Hour lots = that lot x the hour factor of the entry minute (New York clock), rounded to the nearest
  // 0.01, at least 0.01; the gates and locks keep reading the lot without it (lotFull)
  const lotH = (r: Row) => { const h = hourF(r); return h === 1 ? lotNoH(r) : Math.max(0.01, Math.round(lotNoH(r) * h * 100 + 1e-6) / 100); };
  const lotPage = (r: Row) => (r.sch2 ? r.sch2.lot : on1("hl", hl, r.rl?.t0) ? lotH(r) : lotNoH(r));
  // 28 Dec setup (2A / 2B): the taken Golden Breakouts [entry minute, exit minute (Infinity = open), side], and the taken Golden
  // Grid rows the Afternoon readings count (set once the rows are built, afBase)
  let boOpenL: [number, number, number][] | null = null, afBase: Row[] | null = null;
  const boOpen = () => boOpenL ??= (data.bo?.length ? boRows(data.bo, data.gb ?? data.gt ?? gridTaken(afBase ?? []), data.bk ?? null) : [])
    .filter((b) => b.taken && b.e != null).map((b): [number, number, number] => [Math.floor(b.t / 60), b.x == null ? Infinity : Math.floor(b.x / 60), b.s]);
  const boRaw = (r: Row) => { if (!r.rl) return 1; const t = Date.parse(r.rl.t0); if (!Number.isFinite(t)) return 1; const m = Math.floor(t / 60000), d = r.side.toLowerCase() === "buy" ? 1 : -1;
    let n = 0; for (const [s0, x, s] of boOpen()) if (s === d && s0 < m && x > m && ++n >= 2) return 1.25; return 1; };
  const boF = (r: Row) => (on1("bo2", bo2, r.rl?.t0) ? boRaw(r) : 1);
  // 2 Jan 2027 (team note): what the lot cards of Golden Harvest read at a trade's entry (lot-cards.ts): the place of a Reclaim in the last 1,440
  // 1-minute candles before the entry minute (the last closed price; the newest candle may still be on its way, at most 5 minutes), the
  // Golden Breakouts open on its side, the newest turn of the 4-hour MACD
  const lotRead = (r: Row): Omit<LotCards, "b2"> | null => { const t = Date.parse(r.rl?.t0 ?? ""); if (!Number.isFinite(t)) return null; const m = Math.floor(t / 60000), d = r.side.toLowerCase() === "buy" ? 1 : -1;
    let n = 0, p: number | null = null; for (const [s0, x, s] of boOpen()) if (s === d && s0 < m && x > m) n++;
    if (r.play === 3 && PX0) { let i = m - PX0.pb - 1, k = 0, hi = -Infinity, lo = Infinity, c = NaN; if (i >= PX0.c.length && i < PX0.c.length + 5) i = PX0.c.length - 1;
      if (i < PX0.c.length) for (; i >= 0 && k < 1440; i--) { if (Number.isNaN(PX0.c[i])) continue; if (!k++) c = PX0.c[i]; if (PX0.h[i] > hi) hi = PX0.h[i]; if (PX0.l[i] < lo) lo = PX0.l[i]; }
      if (k === 1440 && hi > lo) p = d === 1 ? (c - lo) / (hi - lo) : (hi - c) / (hi - lo); }
    return { p, n, ...turnAt(data.four?.mc, m) }; };
  const afMap = new Map<string, AfDay>();
  // reading 5 counts the Golden Grid's taken trades: the server's list (data.gt, the same for every product and switch what-if),
  // else this run's own taken rows
  const afTakenList = () => data.gt?.length ? data.gt.map(([sec, d]) => ({ side: d === 1 ? "buy" : "sell", t0: sec * 1000 })) : (afBase ?? []).filter((r) => r.rl && (r.rl.inR || (lp && lp.skip.has(r.tk ?? r.key)))).map((r) => ({ side: r.side, t0: Date.parse(r.rl!.t0) })).filter((x) => Number.isFinite(x.t0));
  let afTk: { side: string; t0: number }[] | null = null;
  const afDayOf = (day: string) => { let a = afMap.get(day); if (!a) { a = afReadings(day, data.four, data.d1, afTk ??= afTakenList()); afMap.set(day, a); } return a; };
  const afRaw = (r: Row) => { if (!r.rl || !afBase) return 1; const t = Date.parse(r.rl.t0); if (!Number.isFinite(t)) return 1; const day = tradingDayOf(t);
    if (t < Date.parse(`${day}T13:00:00Z`) - PKT) return 1; const a = afDayOf(day); return a.dir !== 0 && a.dir === (r.side.toLowerCase() === "buy" ? 1 : -1) ? AF_MULT.with : AF_MULT.against; };
  const afF = (r: Row) => (on1("af", afl, r.rl?.t0) ? afRaw(r) : 1);
  // the lot with the new factors: every factor multiplied first (the trade's full lot x the base lot x the hour factor x 2A x 2B),
  // then rounded to the nearest 0.01; a trade without a new factor keeps its lot of today; a second-chance row keeps its own lot
  const lotX = (r: Row, x: number) => (r.sch2 || x === 1 ? lotPage(r) : Math.max(0.01, Math.round(lotFull(r) * GRID_BASE_LOT * (on1("hl", hl, r.rl?.t0) ? hourF(r) : 1) * x * 100 + 1e-6) / 100));
  const lotPre0 = (r: Row) => lotX(r, boF(r) * afF(r));
  // 2 Jan 2027 (team note): the lot card "Fourth day" (fourth-day.ts): the late side of the day from the three finished trading days before it, x0.5
  // on a trade of that side entered 05:00-09:59 PKT. The page's own lot = the lot of before x the factor, rounded down; the account lines take
  // the lot of before with the factor beside it (lotPre, fdF), multiply everything and round down once
  const lateMap = new Map<string, Late>(), lateOf = (day: string) => { let a = lateMap.get(day); if (!a) { a = lateSide(data.d1, day); lateMap.set(day, a); } return a; };
  const fdRaw = (r: Row) => { const t = Date.parse(r.rl?.t0 ?? ""); return Number.isFinite(t) && inFdHours(t) && lateOf(tradingDayOf(t)).side === (r.side.toLowerCase() === "buy" ? 1 : -1) ? FD_SET.x : 1; };
  const fd1 = (r: Row) => (!r.sch2 && on1("day4", day4, r.rl?.t0) ? fdRaw(r) : 1);
  const lotNew = (r: Row) => { const l = lotPre0(r), x = fd1(r); return x === 1 ? l : Math.max(0.01, lotDown(l * x)); };
  // the lot the 7% side limit of the account lines reads (without the Afternoon lots)
  const lotLc = (r: Row) => lotX(r, boF(r));
  // 24 Dec (compounding option): with an account line the lot of a placed trade is that line's (the rest keep the page lot)
  const lp = f.lp ?? null;
  const lotOf = (r: Row) => { if (lp) { const v = lp.lot.get(r.tk ?? r.key); if (v != null) return v; } return lotNew(r); };
  // for the account lines: the lot without the Fourth day and its factor (with a line's own lots in place, those and no factor)
  const lotPre = (r: Row) => { if (lp) { const v = lp.lot.get(r.tk ?? r.key); if (v != null) return v; } return lotPre0(r); };
  const acctOn = (k: (typeof GRID_ACCT_SW)[number], ms: number) => (tl?.[k] ? tlAt(tl[k], ms) : f[k] === true);
  const fdF = (r: Row) => (lp?.lot.has(r.tk ?? r.key) ? 1 : fd1(r));
  const planRow = (r: Row): Row => { if (!lp || !r.rl?.inR) return r; const why = lp.skip.get(r.tk ?? r.key); return why ? { ...r, rl: { ...r.rl, marks: [...r.rl.marks, why as Rule], inR: false, inS: false, lh: false } } : r; };
  // DEMO V1 (16 Dec) part B: the 4 new switches (toggle "New switches", on unless sw === false), worked out once over every row:
  // H1 ADX = the row's own (Bounce: the gate's, Break: the script's, Reclaim: gate input 15); H4 ADX = ADX(14, Wilder) of the UTC
  // 4-hour bars (00/04/08/12/16/20) from the 1-minute candles, last closed bar (/api/day-ranges h4); daily reading = the row's
  // trading-day reading (EMA 20 vs EMA 50 of the daily closes). B / C: a Bounce zone whose ONLY stop is the ranging skip (skip text
  // "SKIP RANGING ADX x" with no second verdict, no clock-rule window, no clear 15-minute trend, no Rule 1, not in the session
  // pause) - B when its label is TOP and inside (labels of the trades taken without the switches), C on M20 / M30 with H4 ADX under 20.
  // D: a Break taken with the rules, H1 and H4 ADX under 20, against the daily reading -> skipped. E: a Reclaim released by Golden Flow
  // V1 whose only other stop is Golden Pulse, H1 and H4 ADX under 20 -> taken. Released Bounces count toward the bot's own limit of one
  // trade a chart: a Bounce taken while a released one still runs on that chart is "Held by release"; a release while another trade runs
  // on that chart is not taken.
  const h4At = (ms: number) => { const v = data.h4?.[String(Math.floor(ms / 14400000) * 14400 - 14400)]; return v == null ? null : Math.round(v * 100) / 100; };
  // 17 Dec (data fixes item 3): the H4 ADX shown on a row; at the Sunday open there is no H4 bar just before the trade, so the
  // last closed H4 bar before it (Friday's last, at most 3 days back) is used. Display only: the switches keep h4At (empty there)
  const h4Show = (ms: number) => { const b = Math.floor(ms / 14400000) * 14400; for (let k = 1; k <= 19; k++) { const v = data.h4?.[String(b - k * 14400)]; if (v != null) return Math.round(v * 100) / 100; } return null; };
  const dReading = (t: number | null | undefined) => (t == null ? "daily not known" : t > 0 ? "daily bullish" : t < 0 ? "daily bearish" : "daily equal");
  const rowExit = (r: Row) => Date.parse(r.times.find(([k]) => k.startsWith("Closed"))?.[1] || "");
  type SwHit = { add: Rule[]; tag: string };
  const swInfo = (): Map<string, SwHit> => labCached(data, `sw|${v1}${tl?.v1 ? tlK : ""}${d2On ? "|d2" : ""}`, () => {
    const out = new Map<string, SwHit>(), zk = new Map(skipped.map((z) => [z.key + z.touch, z]));   // a Bounce row key = zone key + touch
    const zr = new Map(script.filter((z) => relTagOf(z)).map((z) => [z.key + z.touch, z]));          // zones the script released (Golden_Bounce v1.43)
    const base = [0, 1, 2, 3].flatMap((i) => rowsBy0(i, () => true)).filter((r) => r.rl && Number.isFinite(Date.parse(r.rl.t0)));
    const T = (r: Row) => Date.parse(r.rl!.t0), sd = (r: Row) => r.side.toLowerCase();
    // TOP / inside of the labels (as lab below, on the trades taken without the switches)
    const taken = base.filter((r) => r.rl!.inR).sort((a, b) => T(a) - T(b));
    const bySide = new Map<string, number[]>();
    for (const r of taken) { const k = `${r.play}|${sd(r)}`; if (!bySide.has(k)) bySide.set(k, []); bySide.get(k)!.push(T(r)); }
    const lbd = (a: number[], x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };
    const blockStart = (play: number, s: string, t: number) => { const ts = bySide.get(`${play}|${s}`) ?? []; let cur = t; for (let j = lbd(ts, t) - 1; j >= 0 && cur - ts[j] <= 300000; j--) cur = ts[j]; return cur; };
    const qual = taken.filter((r) => (r.play === 0 && Number(r.tf) >= 10) || (r.play === 2 && Number(r.tf) >= 15)), qT = qual.map(T);
    const dblOf = (r: Row) => { const t = T(r), s = sd(r), b0 = blockStart(r.play, s, t);
      for (let j = lbd(qT, t) - 1; j >= 0 && qT[j] >= t - 900000; j--) { const q = qual[j]; if (sd(q) === s && !(q.play === r.play && qT[j] >= b0)) return true; } return false; };
    const rel = new Set<string>();
    for (const r of base) {
      const x = r.rl!, ms = T(r), h4 = h4At(ms), dt = dayTrend(x.t0)?.t, dir = sd(r) === "buy" ? 1 : -1, id = `${r.play}|${r.key}`;
      const info = (sw: string, h1: number | null) => `${sw} · H1 ADX ${h1 ?? "?"} · H4 ADX ${h4 ?? "not known"} · ${dReading(dt)}`;
      const zs = r.play === 0 ? zr.get(r.key) : undefined;
      if (zs && x.inR) { const sw = `Release ${relTagOf(zs)}` as Rule; out.set(id, { add: [sw], tag: `${info(sw, zs.adx)} · released by the script` }); rel.add(id); continue; }
      if (r.play === 0 && !x.inR && x.marks.length === 0 && x.pl != null) {
        const z = zk.get(r.key); if (!z || !/^SKIP RANGING ADX [\d.]+$/.test(z.reason) || !(z.adx != null && z.adx < 20)) continue;
        const k = kOf(z.key, z.side, 0), g3 = z.gate.split("~")[3] === "1";
        if (newsAt(ms) || pauseAt(ms) || nyFirst(z.touch) || lateHours(z.touch) || !!k?.k3 || g3) continue;
        const tfm = Number(r.tf), top = tfm >= 20 || dblOf(r), inside = new Date(ms).getUTCHours() < 13;
        if (top && inside) { out.set(id, { add: ["Release B"], tag: info("Release B", z.adx) }); rel.add(id); }
        else if ((tfm === 20 || tfm === 30) && h4 != null && h4 < 20) { out.set(id, { add: ["Release C"], tag: info("Release C", z.adx) }); rel.add(id); }
      } else if (r.play === 1 && x.inR) {
        const h1 = Number(/H1 ADX ([\d.]+)/.exec(r.market)?.[1] ?? NaN);
        if (h1 < 20 && h4 != null && h4 < 20 && dt != null && dt === -dir) out.set(id, { add: ["Skip D"], tag: info("Skip D", h1) });
      } else if (r.play === 3 && !x.inR && x.pl != null && x.marks.includes("Golden Flow V1 released") && x.marks.includes("Golden Pulse")
        && x.marks.every((m) => m === "Golden Flow" || m === "Golden Flow V1 released" || m === "Golden Pulse" || !SKIP_RULES.has(m))) {
        const h1 = r.hadx;
        if (h1 != null && h1 < 20 && h4 != null && h4 < 20) out.set(id, { add: ["Release E"], tag: info("Release E", h1) });
      }
    }
    // the bot's own limit (Bounce: one trade a chart at a time) with the released Bounces
    const ch = new Map<string, Row[]>();
    for (const r of base) { if (r.play !== 0) continue; const id = `0|${r.key}`; if (!r.rl!.inR && !rel.has(id)) continue; const k = r.tf; if (!ch.has(k)) ch.set(k, []); ch.get(k)!.push(r); }
    for (const rs of ch.values()) {
      rs.sort((a, b) => T(a) - T(b));
      let until = -Infinity, byRel = false;
      for (const r of rs) {
        const id = `0|${r.key}`, isRel = rel.has(id), t = T(r);
        if (t < until) {
          if (isRel) { out.delete(id); rel.delete(id); continue; }                       // another trade runs on the chart: not released
          if (byRel) { out.set(id, { add: ["Held by release"], tag: "Held by release (a released trade was running on this chart)" }); continue; }
        }
        const ex = rowExit(r);
        if (Number.isFinite(ex) && ex > until) { until = ex; byRel = isRel; }
      }
    }
    return out;
  });
  // 17 Dec four switches (after switches B-E): the skip switches add their rule to the row (it stays with its paper result);
  // switch 2 marks an aligned Bounce / Reclaim, whose lot is x1.3 (lotOf). Readings: golden-demos/four.ts, last closed candles.
  // 18 Dec Double turn pause: H1 candles (UTC hours) from the 1-minute candles; per candle count N the structure state after
  // each H1 close (1 UP, -1 DOWN, 0 not yet), the turns and the pause windows [start, end) in ms
  // 18 Dec v2: the H1 candles from 1 Oct (/api/day-ranges four.hb, so the ADX and the structure are warmed up before 26 Oct);
  // an older load without them: built from the 1-minute candles (from 25 Oct)
  const h1Bars = () => labCached(data, "h1bars", () => {
    const hb = hourBars(data.four); if (hb && hb.length) return hb;
    const P = minutePx(data.four), out: { t: number; h: number; l: number; c: number }[] = [];
    if (!P) return out;
    for (let i = 0; i < P.c.length; i++) { if (Number.isNaN(P.c[i])) continue; const m = P.pb + i, t = m - (m % 60), b = out[out.length - 1];
      if (!b || b.t !== t) out.push({ t, h: P.h[i], l: P.l[i], c: P.c[i] }); else { if (P.h[i] > b.h) b.h = P.h[i]; if (P.l[i] < b.l) b.l = P.l[i]; b.c = P.c[i]; } }
    // the newest bar is still open unless its hour is over
    const now = Math.floor(Date.now() / 60000); if (out.length && out[out.length - 1].t + 60 > now) out.pop();
    return out;
  });
  // H1 ADX 14 (Wilder: smoothed TR / +DM / -DM, first ADX = the average of the first 14 DX), by bar (null until known)
  const h1Adx = () => labCached(data, "h1adx", () => {
    const B = h1Bars(), N = 14, out: (number | null)[] = B.map(() => null); let tr = 0, pd = 0, nd = 0, k = 0, adx: number | null = null; const dxs: number[] = [];
    for (let i = 1; i < B.length; i++) {
      const b = B[i], p = B[i - 1], t = Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c)), up = b.h - p.h, dn = p.l - b.l;
      const pp = up > dn && up > 0 ? up : 0, nn = dn > up && dn > 0 ? dn : 0; k++;
      if (k <= N) { tr += t; pd += pp; nd += nn; } else { tr = tr - tr / N + t; pd = pd - pd / N + pp; nd = nd - nd / N + nn; }
      if (k >= N && tr > 0) { const pdi = (100 * pd) / tr, ndi = (100 * nd) / tr, dx = pdi + ndi > 0 ? (100 * Math.abs(pdi - ndi)) / (pdi + ndi) : 0;
        if (adx == null) { dxs.push(dx); if (dxs.length === N) adx = dxs.reduce((x, y) => x + y, 0) / N; } else adx = (adx * (N - 1) + dx) / N; }
      out[i] = adx;
    }
    return out;
  });
  // per H1 candle count N: the structure state after each H1 close (1 UP, -1 DOWN, 0 not yet), the dot (18 Dec v2: base =
  // Range when ADX < 20, else Bull / Bear by the structure; "X->Y" when one of the 6 candles before has another base, X = the latest
  // such base), the turns, and the pause windows [start, end) in ms of both lengths: "4h" = 4 hours from the double turn; "clear" =
  // to the close of the first H1 candle after the double-turn candle whose dot has no arrow, at least 4 hours, at most 24 hours.
  // A double turn inside a pause starts it again.
  const BASE = ["Bear", "Range", "Bull"];
  const h1Turns = (N: number) => labCached(data, `h1turns|${N}`, () => {
    const B = h1Bars(), A = h1Adx(), st: { e: number; s: number; dot: string; adx: number | null }[] = [], turns: { e: number; d: number }[] = [], starts: number[] = [], dti: number[] = [];
    let cur = 0;
    const base: (number | null)[] = [];
    for (let i = 0; i < B.length; i++) {
      let nx = cur;
      if (i >= N) { let hh = -Infinity, ll = Infinity; for (let k = i - N; k < i; k++) { if (B[k].h > hh) hh = B[k].h; if (B[k].l < ll) ll = B[k].l; } nx = B[i].c > hh ? 1 : B[i].c < ll ? -1 : cur; }
      const e = (B[i].t + 60) * 60000;
      if (nx !== cur) { if (cur !== 0) { const pv = turns[turns.length - 1]; turns.push({ e, d: nx }); if (pv && e - pv.e <= 6 * 3600000) { starts.push(e); dti.push(st.length); } } cur = nx; }
      const a = A[i], bs = a == null ? null : a < 20 ? 0 : cur;
      base.push(bs);
      let dot = bs == null ? "" : BASE[bs + 1];
      if (bs != null) for (let k = i - 1; k >= Math.max(0, i - 6); k--) if (base[k] != null && base[k] !== bs) { dot = `${BASE[base[k]! + 1]}→${BASE[bs + 1]}`; break; }
      st.push({ e, s: cur, dot, adx: a });
    }
    const mk = (end: (k: number) => number) => { const win: [number, number][] = [];
      dti.forEach((k) => { const e = st[k].e, x = end(k), w = win[win.length - 1]; if (w && e <= w[1]) w[1] = Math.max(w[1], x); else win.push([e, x]); });
      return win; };
    const win4 = mk((k) => st[k].e + 4 * 3600000);
    const winC = mk((k) => { const e = st[k].e; let x = e + 24 * 3600000;
      for (let j = k + 1; j < st.length && st[j].e < x; j++) if (st[j].dot && !st[j].dot.includes("→")) { x = st[j].e; break; }
      return Math.min(e + 24 * 3600000, Math.max(x, e + 4 * 3600000)); });
    return { st, turns, win: { "4h": win4, clear: winC } as Record<DtMode, [number, number][]>, starts };
  });
  const lastLE = <T extends { e: number }>(a: T[], x: number): T | null => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].e <= x) lo = m + 1; else hi = m; } return lo > 0 ? a[lo - 1] : null; };
  const inPause = (N: number, ms: number, mode: DtMode = dtm) => { const w = h1Turns(N).win[mode]; let lo = 0, hi = w.length; while (lo < hi) { const m = (lo + hi) >> 1; if (w[m][0] <= ms) lo = m + 1; else hi = m; } return lo > 0 && ms < w[lo - 1][1]; };
  // the H1 reading at an entry: the last H1 candle closed at or before it
  const h1At = (N: number, ms: number) => { if (!Number.isFinite(ms)) return undefined; const T = h1Turns(N), s0 = lastLE(T.st, ms), tn = lastLE(T.turns, ms);
    return { st: s0?.s ?? 0, dot: s0?.dot ?? "", adx: s0?.adx == null ? null : Math.round(s0.adx * 100) / 100, turnT: tn ? new Date(tn.e).toISOString() : "", turnDir: tn?.d ?? 0 }; };
  // 18 Dec v4: the 24-hour position of a Bounce: the 1,440 1-minute candles before the entry minute (the entry minute not
  // included), p = (entry - their low) / (high - low); a buy = p, a sell = 1 - p; m = 1.15 at 0.5 or more, else 0.69 (PX0 above)
  const pos24 = (r: Row, ms: number): { p: number; m: number } | null => {
    const e = num(r.entry); if (!PX0 || e == null || !Number.isFinite(ms)) return null;
    let i = Math.floor(ms / 60000) - PX0.pb - 1, n = 0, hi = -Infinity, lo = Infinity;
    if (i >= PX0.c.length) return null;
    for (; i >= 0 && n < 1440; i--) { if (Number.isNaN(PX0.c[i])) continue; n++; if (PX0.h[i] > hi) hi = PX0.h[i]; if (PX0.l[i] < lo) lo = PX0.l[i]; }
    if (n < 1440 || !(hi > lo)) return null;
    const p0 = (e - lo) / (hi - lo), p = r.side.toLowerCase() === "buy" ? p0 : 1 - p0;
    return { p: Math.round(p * 10000) / 10000, m: p >= 0.5 ? 1.15 : 0.69 };
  };
  const fourOf = (r: Row): Row => {
    if (!r.rl) return r;
    atR(r);
    const x = r.rl, ms = Date.parse(x.t0), tfm = Number(r.tf);
    const al = r.play === 0 || r.play === 3 ? alignedAt(data.four, ms, r.side) : { n: null, m5: null };
    const st = r.play === 0 || r.play === 3 ? stallAt(data.four, ms, r.side) : { move: null, mins: null, stall: false };
    // would = every skip switch this row meets (on or off: the off ones are shown as paper); hit = the ones switched on
    const would: Rule[] = [];
    if (r.play === 3 && tfm >= 60 && tfm <= 240) would.push("Reclaim H1-H4");
    if (st.stall) would.push("Pause: move stalled");
    if (r.play === 2 && Number.isFinite(ms) && new Date(ms).getUTCHours() === 1) would.push("Rebound 06:00 PKT");
    const fed = fedSwitchAt(ms); if (fed) would.push(fed);    // switch 5: every play
    // switch 6: the tide at the entry, every play (daily trend = the trading day's reading, last completed daily candle)
    const tdr = tideAt(data.four, ms, r.side), dtd = Number.isFinite(ms) ? quiet[tradingDayOf(ms)] : undefined;
    const daily = dtd?.t == null ? null : dtd.t !== 0 && dtd.t === (r.side.toLowerCase() === "buy" ? 1 : -1);
    const tide: Tide = { daily, dayRun: tdr.dayRun, h1: tdr.h1, m15: tdr.m15, m15c: tdr.m15c, run: tdr.run, n: [daily, tdr.dayRun, tdr.h1, tdr.m15].filter((v) => v === true).length };
    // 6a; with 6c only when the day's run is 2.0 H1 ATR or more against the trade (run x side <= -2.0; t0x = tide 0 but not that)
    const dirS = r.side.toLowerCase() === "buy" ? 1 : -1, ranAgainst = tide.run != null && tide.run * dirS <= -2.0, t0x = r.play === 3 && tide.n === 0 && !ranAgainst;
    if (r.play === 3 && tide.n === 0 && (!s6c || ranAgainst)) would.push("Tide 0 Reclaim");
    // V1 Shanghai volume: a Bounce M1-M5 entered 01:15-02:14 UTC against the sign of the 01:00-01:14 UTC signed tick volume
    if (r.play === 0 && tfm <= 5 && Number.isFinite(ms)) { const um = Math.floor(ms / 60000) % 1440, sh = data.sh?.[new Date(ms).toISOString().slice(0, 10)];
      if (um >= 75 && um < 135 && sh && sh === -dirS) would.push("V1 Shanghai volume"); }
    // 18 Dec v2: the dot switches that act on every trade taken, also the ones the releases take (the team's check figures: the
    // pause holds back 150 of the 4,081 trades of the live set) - kept in dw and applied in crossRows after Tide 4 release
    const dw: Rule[] = [];
    if (Number.isFinite(ms) && inPause(dtN, ms)) dw.push("Double turn pause");
    // Bull→Bear Asia only: the dot at the entry is Bull→Bear and the entry is 05:00-21:00 UTC
    const hs = h1At(dtN, ms), um = Number.isFinite(ms) ? Math.floor(ms / 60000) % 1440 : -1;
    const b24v = r.play === 0 ? pos24(r, ms) : null;
    if (hs?.dot === "Bull→Bear" && um >= 300 && um < 1260) dw.push("Bull→Bear Asia only");
    const hit = would.filter((m) => (m === "Reclaim H1-H4" ? s1 : m === "Pause: move stalled" ? s3 : m === "Rebound 06:00 PKT" ? s4 : m === "Fed day New York" ? s5a : m === "Day after Fed" ? s5b : m === "V1 Shanghai volume" ? v1s : s6a));
    const aligned = r.play === 0 ? al.n != null && al.n >= 9 : r.play === 3 ? al.m5 === true : false;
    // a skip switch only acts on a row the rules take (otherwise another rule already skipped it): hit = the switches that skip it
    // 5a safety close: a taken trade opened before the Fed window and still open 10 minutes before the decision (label only)
    const ex = rowExit(r), fedClose = s5a && x.inR ? fedCloseAt(ms, ex) : null;
    const f4: Four4 = { dw, w0: hit, t0x, tide, x113: s6b && x.inR && tide.n === 4 && !hit.length, fedClose, pre: x.inR, hit: x.inR ? hit : [], would: x.inR ? would : [], al: al.n, m5: al.m5, aligned, x13: s2 && aligned, move: st.move, mins: st.mins };
    if (!f4.hit.length) return { ...r, f4, h1s: hs, ...(b24v ? { b24: b24v } : {}) };
    // a skip rule added to the marks: the row is no longer taken (as rlMake with the row's own base)
    const marks = [...x.marks, ...f4.hit.filter((m) => !x.marks.includes(m))];
    return { ...r, f4, h1s: hs, ...(b24v ? { b24: b24v } : {}), rl: { ...x, marks, inR: false, inS: false, lh: false } };
  };
  const swOf = (r: Row): Row => {
    if (!r.rl || !on1("sw", swOn, r.rl.t0)) return r;
    const h = swInfo().get(`${r.play}|${r.key}`); if (!h) return r;
    const x = r.rl, add = h.add.filter((m) => !x.marks.includes(m));
    return { ...r, swTag: h.tag, rl: rlMake([...x.marks, ...add], x.raw, true, x.pl, x.t0, [x.sk, x.sp, x.gd], x.k) };
  };
  // Speed (17 Dec): a row's result does not depend on the filters, only on the stored data and the switches. Every row of a
  // play is built once per load and switch setting and kept; a filter then only picks the rows (same rows, same order, same numbers).
  type Built = { t: string; tf: string; side: string; row: Row };
  const built = labCached(data, `rows|${v1}|${swOn}|${c1On}|${fourKey}|${newKey}`, () => new Map<number, Built[]>());
  // 17 Dec (Golden Guard card): the Guard exit worked out on the 1-minute candles for every row that has no Guard from the
  // script (the script sends it on Bounce M1-M6 only), with the Guard rules of Golden_Bounce v1.39: before the first target a
  // hard stop $15 against the entry; once $4 in profit (the entry minute on its close, later minutes on the high / low) the stop
  // moves to $2 against the entry (this minute counts, the stop is checked after the move); 30 % out at the first target (its hit
  // minute), the rest closes like the Run (the play's own Run exit price); the Run out before the first target = all out with the
  // Run. 1 lot, USD. Display only: the Golden Map keeps the script's Guard (Bounce M1-M6), so no Golden Map result changes.
  const PX = minutePx(data.four);
  // 23 Dec notes 3 / 5: the daily trend (EMA 20 against EMA 50 of the trading-day closes up to and with yesterday: +1 above, else
  // -1), the last 1-minute close in [a, b) (unix minutes), and each trading day's 09:00 PKT reading
  const trendOfDay = (d: string) => { const t = quiet[d]?.t; return t == null ? null : t === 1 ? 1 : -1; };
  const lastCloseIn = (a: number, b: number) => { if (!PX) return null; for (let m = b - 1; m >= a; m--) { const i = m - PX.pb; if (i < 0) break; if (i >= PX.c.length) continue; if (!Number.isNaN(PX.c[i])) return PX.c[i]; } return null; };
  const qDays = Object.keys(quiet).sort(), mdCache = new Map<string, MdMorning>(), gmCache = new Map<string, GmMorning>();
  // Move day: morning move = the last close before 09:00 PKT less the last close before 05:00 PKT, both on the PKT date of the trading
  // day (from 00:00 PKT = 19:00 UTC the day before); size = the mean high - low of the 20 trading days before (days with fewer than
  // 300 one-minute candles left out); score = move x trend / size; a move day when the score is above the line
  const mvdOf = (d: string): MdMorning => { const hit = mdCache.get(d); if (hit) return hit;
    const d0 = Math.floor(Date.parse(`${d}T00:00:00Z`) / 60000), a = lastCloseIn(d0 - 300, d0), b = lastCloseIn(d0 - 300, d0 + 240), trend = trendOfDay(d);
    const prev = qDays.filter((x) => x < d && (quiet[x].n == null || quiet[x].n! >= 300)).slice(-20), size = prev.length === 20 ? prev.reduce((t, x) => t + quiet[x].r, 0) / 20 : null;
    const move = a != null && b != null ? b - a : null, score = move != null && trend != null && size != null && size > 0 ? (move * trend) / size : null;
    const why = a == null || b == null ? "no 1-minute close before 05:00 / 09:00 PKT" : trend == null ? "no daily trend" : size == null ? "fewer than 20 trading days before" : "";
    const o: MdMorning = { day: d, a, b, move: move == null ? null : Math.round(move * 100) / 100, trend, size: size == null ? null : Math.round(size * 100) / 100, score: score == null ? null : Math.round(score * 1000) / 1000, ok: score != null && score > mdLn, why };
    mdCache.set(d, o); return o; };
  // Good morning: box = high / low of the 1-minute candles 06:00-06:59 PKT (01:00-01:59 UTC, 30 candles at least); the first M5 candle
  // closing from 07:05 to 09:00 PKT above the box (trend +1) / below it (trend -1); a close out of the box against the trend does not count
  const gmOf = (d: string): GmMorning => { const hit = gmCache.get(d); if (hit) return hit;
    const d0 = Math.floor(Date.parse(`${d}T00:00:00Z`) / 60000), trend = trendOfDay(d); let hi = -Infinity, lo = Infinity, n = 0;
    if (PX) for (let m = d0 + 60; m < d0 + 120; m++) { const i = m - PX.pb; if (i < 0 || i >= PX.c.length || Number.isNaN(PX.c[i])) continue; n++; if (PX.h[i] > hi) hi = PX.h[i]; if (PX.l[i] < lo) lo = PX.l[i]; }
    let o: GmMorning = { day: d, hi: n ? hi : null, lo: n ? lo : null, n, trend, ok: false, t: "", px: null, why: n < 30 ? `${n} candles 06:00-06:59 PKT (30 needed)` : trend == null ? "no daily trend" : "no M5 close out of the box with the trend by 09:00 PKT" };
    if (n >= 30 && trend != null) for (let e = d0 + 125; e <= d0 + 240; e += 5) { const c = lastCloseIn(e - 5, e); if (c == null) continue;
      if (trend === 1 ? c > hi : c < lo) { o = { ...o, ok: true, t: new Date(e * 60000).toISOString(), px: c, why: "" }; break; } }
    gmCache.set(d, o); return o; };
  // the trades each one changes (taken, before its exit is worked out): Move day = Bounce / Reclaim M1-M6 with the daily trend, tide 2-4,
  // entered 09:00 PKT to the line (18:00 PKT); Good morning = Bounce M1-M6 at tide 4 with the daily trend, entered from 09:00 PKT
  const mgDay = (r: Row) => { const t = Date.parse(r.rl?.t0 ?? ""); if (!Number.isFinite(t)) return null; const d = tradingDayOf(t); return new Date(t).toISOString().slice(0, 10) === d ? { d, um: Math.floor(t / 60000) % 1440 } : null; };
  const mdIn = (r: Row) => { if (!mdP || (r.play !== 0 && r.play !== 3)) return false; const tf = Number(r.tf), tide = r.f4?.tide?.n ?? -1, x = mgDay(r); if (!(tf >= 1 && tf <= 6) || tide < 2 || !x || x.um < 240 || x.um >= mdE) return false;
    return trendOfDay(x.d) === (r.side.toLowerCase() === "buy" ? 1 : -1) && mvdOf(x.d).ok; };
  const gmIn = (r: Row) => { if (!gmP || r.play !== 0) return false; const tf = Number(r.tf), x = mgDay(r); if (!(tf >= 1 && tf <= 6) || r.f4?.tide?.n !== 4 || !x || x.um < 240) return false;
    return trendOfDay(x.d) === (r.side.toLowerCase() === "buy" ? 1 : -1) && gmOf(x.d).ok; };
  // the first minute (from the trigger minute s0 to `to`) whose price reached the target px (the trigger minute: on its close);
  // the script says it was hit, so when our 1-minute feed stops a few cents short, the minute that came closest to it
  const t1Min = (s0: number, to: number, e: number, dir: number, px: number): number | null => {
    if (!PX || !Number.isFinite(to) || s0 < PX.pb) return null;
    let best = -Infinity, bm: number | null = null;
    for (let m = s0; m <= to && m - PX.pb < PX.c.length; m++) {
      const i = m - PX.pb, c = PX.c[i]; if (Number.isNaN(c)) continue;
      const fav = (m === s0 ? c : dir === 1 ? PX.h[i] : PX.l[i]) * dir;
      if (fav >= px * dir) return m;
      if (fav > best) { best = fav; bm = m; }
    }
    return bm;
  };
  // 17 Dec evening, item 2: the Golden Split of a Rebound / Reclaim row the script sent before its second half closed
  // (the live row goes out when the own exit closes): half at TP1 (the script's), the second half worked out on the 1-minute
  // candles as in the script: from the minute after TP1, stop at entry + 10 pips (checked first), target TP2 (M1-M9: 80 pips
  // from the entry when TP1 is nearer, else 2 x the TP1 distance), else the last close before the daily close (16:45 New York);
  // still running = no value
  const spOf = (r: Row): Row => {
    const x = r.rl; if (!x || x.sp != null || x.pl == null || !PX || (r.play !== 2 && r.play !== 3)) return r;
    const e = num(r.entry), dir = r.side.toLowerCase() === "buy" ? 1 : -1, t1 = r.xp?.t1, s0 = Math.floor(Date.parse(x.t0) / 60000);
    if (e == null || !t1?.hit || t1.px == null || !Number.isFinite(s0)) return { ...r, spx: null };
    const dEnd = Math.floor(dayCutMs(tradingDayOf(s0 * 60000)) / 60000);
    const tp = t1.t ? Math.floor(Date.parse(t1.t) / 60000) : t1Min(s0, dEnd - 1, e, dir, t1.px);
    if (tp == null || !Number.isFinite(tp)) return { ...r, spx: null };
    const d1 = Math.abs(t1.px - e), d2 = Number(r.tf) < 10 && 8 > d1 ? 8 : d1 * 2, be = e + dir * 1, t2 = e + dir * d2, half = 0.5 * (t1.px - e) * dir * 100;
    const out = (px: number, m: number) => ({ ...r, spx: { v: Math.round((half + 0.5 * (px - e) * dir * 100) * 100) / 100, t: new Date(m * 60000).toISOString() } });
    let last = NaN, lastM = 0;
    for (let m = tp + 1; m < dEnd; m++) {
      const i = m - PX.pb; if (i < 0) continue; if (i >= PX.c.length) return { ...r, spx: null };
      const h = PX.h[i], l = PX.l[i], c = PX.c[i]; if (Number.isNaN(c)) continue;
      if (dir === 1 ? l <= be : h >= be) return out(be, m);
      if (dir === 1 ? h >= t2 : l <= t2) return out(t2, m);
      last = c; lastM = m;
    }
    return dEnd - PX.pb <= PX.c.length && Number.isFinite(last) ? out(last, lastM) : { ...r, spx: null };
  };
  const gdOf = (r: Row): Row => {
    const x = r.rl; if (!x || x.gd != null || x.pl == null || !PX) return r;
    const e = num(r.entry), dir = r.side.toLowerCase() === "buy" ? 1 : -1, run = r.xp?.run, t1 = r.xp?.t1;
    const s0 = Math.floor(Date.parse(x.t0) / 60000), rEnd = run?.t ? Math.floor(Date.parse(run.t) / 60000) : NaN;
    if (e == null || !Number.isFinite(s0) || !Number.isFinite(rEnd) || rEnd < s0) return { ...r, gdx: null };
    // the first target's minute: the script's, else (17 Dec evening, item 2) the first 1-minute candle that reached it
    const tp = t1?.hit && t1.px != null ? (t1.t ? Math.floor(Date.parse(t1.t) / 60000) : t1Min(s0, rEnd, e, dir, t1.px)) : null;
    if (t1?.hit && tp == null) return { ...r, gdx: null };   // first target hit, its minute not known
    // the Run out first: its exit minute counts (the Guard's stop is checked first in a minute, as in the script), except an M5-close
    // exit, stamped at the M5 close (the minute after, at the close of the minute before)
    const n = PX.c.length, iE = rEnd - 1 - PX.pb, m5x = rEnd % 5 === 0 && run?.px != null && iE >= 0 && iE < n && Math.abs(PX.c[iE] - run.px) < 0.006;
    const end = tp != null && tp <= rEnd ? tp : m5x ? rEnd - 1 : rEnd;
    if (end - PX.pb >= n || s0 < PX.pb) return { ...r, gdx: null };
    let gl = e - dir * 15;
    for (let m = s0; m <= end; m++) {
      const i = m - PX.pb, h = PX.h[i], l = PX.l[i], c = PX.c[i]; if (Number.isNaN(c)) continue;
      if (m === s0 ? (c - e) * dir >= 4 : (dir === 1 ? h - e : e - l) >= 4) gl = dir === 1 ? Math.max(gl, e - 2) : Math.min(gl, e + 2);
      if (dir === 1 ? l <= gl : h >= gl) return { ...r, gdx: { v: Math.round((gl - e) * dir * 10000) / 100, t: new Date(m * 60000).toISOString() } };
    }
    if (tp != null && tp <= rEnd) {
      const rest = run?.px != null ? (run.px - e) * dir * 100 : x.pl;
      return { ...r, gdx: { v: Math.round((0.3 * (t1!.px! - e) * dir * 100 + 0.7 * rest) * 100) / 100, t: run!.t } };
    }
    return { ...r, gdx: { v: x.pl, t: run!.t } };
  };
  // the Guard of a row for the cards: the script's (Bounce M1-M6) else the one worked out on the 1-minute candles
  const gdAll = (r: Row) => r.rl?.gd ?? r.gdx?.v ?? null;
  // the Split of a row for the cards: the script's, else worked out on the 1-minute candles (Rebound / Reclaim live rows)
  const spAll = (r: Row) => r.rl?.sp ?? r.spx?.v ?? null;
  // 18 Dec (open trades window, item 9): the first minute from the entry minute s0 whose price reached px (the entry minute
  // on its close, later minutes on the high / low), on the stored 1-minute candles, then on the live ones that came after them
  const firstReach = (s0: number, dir: number, px: number, live: LiveBar[] = []): number | null => {
    if (PX && s0 >= PX.pb) for (let m = s0; m - PX.pb < PX.c.length; m++) {
      const i = m - PX.pb, c = PX.c[i]; if (Number.isNaN(c)) continue;
      if ((m === s0 ? c : dir === 1 ? PX.h[i] : PX.l[i]) * dir >= px * dir) return m;
    }
    const end = PX ? PX.pb + PX.c.length : -Infinity;
    for (const b of live) { if (b.m < s0 || b.m < end) continue; if ((b.m === s0 ? b.c : dir === 1 ? b.h : b.l) * dir >= px * dir) return b.m; }
    return null;
  };
  // an open trade (no result yet) whose first target was reached on the 1-minute candles: hit, at that minute (the script sends
  // the hit with the result only, so first_target_hit stayed empty on the open trades)
  const t1f = (r: Row): Row => {
    const x = r.rl, t1 = r.xp?.t1; if (!x || x.pl != null || !t1 || t1.px == null || t1.hit) return r;
    const e = num(r.entry), s0 = Math.floor(Date.parse(x.t0) / 60000); if (e == null || !Number.isFinite(s0)) return r;
    const dir = r.side.toLowerCase() === "buy" ? 1 : -1;
    // 22 Dec evening, item 7: a skipped row (a paper trade) counts its first target only when it came before its stop
    if (!x.inR) {
      const m5 = /M5 close/.test(r.stop) || r.exitSub.some((t) => /100p on M5 close/.test(t)), st = m5 ? e - dir * 20 : num(r.stop);
      const m = PX ? t1BeforeStop(PX, s0, PX.pb + PX.c.length - 1, dir, e, t1.px, st, m5) : null;
      return m == null ? r : { ...r, xp: { ...r.xp, t1: { ...t1, hit: true, t: new Date(m * 60000).toISOString(), fill: true } } };
    }
    const m = firstReach(s0, dir, t1.px);
    return m == null ? r : { ...r, xp: { ...r.xp, t1: { ...t1, hit: true, t: new Date(m * 60000).toISOString(), fill: true } } };
  };
  // 23 Dec fixes 3-4: a first-target minute before the entry is found again from the entry. An exit minute whose 1-minute
  // candle (that minute or the one before) is more than $0.50 from the exit price, on the old rows whose exit time is the chart
  // candle's closed time (the fix-3 rows),
  // is found again on the 1-minute candles: from the first target (an exit back towards the entry, e.g. the runner stop) or from
  // the entry (a stop or a target beyond the first target), to the end of that day - the M5 close at that price first, else the
  // first minute that traded it. An exit back towards the entry with no first-target minute is left as it is (no start known).
  // Only the times move; prices and results stay as they are.
  const mOf = (iso: string) => Math.floor(Date.parse(iso) / 60000);
  const near = (m: number, px: number, tol: number) => { if (!PX) return true; const i = m - PX.pb; if (i < 0 || i >= PX.c.length || Number.isNaN(PX.c[i])) return true; return PX.l[i] - tol <= px && px <= PX.h[i] + tol; };
  const tFix = (r: Row): Row => {
    const x = r.rl; if (!PX || !x || !r.xp) return r;
    const s0 = mOf(x.t0), dir = r.side.toLowerCase() === "buy" ? 1 : -1, e = num(r.entry); if (!Number.isFinite(s0) || e == null) return r;
    let xp: ExitPts = r.xp, ch = false;
    const t1 = xp.t1;
    if (t1?.hit && t1.t && t1.px != null && mOf(t1.t) < s0) {
      const m = firstReach(s0, dir, t1.px);
      if (m != null) { const t = new Date(m * 60000).toISOString(), old = t1.t; xp = { ...xp, t1: { ...t1, t } }; if (xp.strike?.t === old) xp = { ...xp, strike: { ...xp.strike, t } }; ch = true; }
    }
    // 24 Dec (point 2): a closed row with a result but no exit minute of its own (an older script version, e.g. the released
    // SKIP RANGING Bounce H1 of 23 Dec 05:56 UTC): its first-target minute from the entry, then each part at its price (below),
    // on the 1-minute candles at once, so the day's minute line has its exit; the row's closed time = the last part out
    let nx = false;
    if (x.pl != null && xp.t1?.hit && !xp.t1.t && xp.t1.px != null) {
      const m = firstReach(s0, dir, xp.t1.px);
      if (m != null) { const t = new Date(m * 60000).toISOString(), t1o = xp.t1; xp = { ...xp, t1: { ...t1o, t } }; if (xp.strike && !xp.strike.t && xp.strike.px === t1o.px) xp = { ...xp, strike: { ...xp.strike, t, fix: true } }; ch = nx = true; }
    }
    const tp = xp.t1?.px ?? null, tHit = xp.t1?.hit && xp.t1.t ? mOf(xp.t1.t) : null, end = PX.pb + PX.c.length - 1;
    if (x.pl != null) for (const k of ["run", "strike", "guard"] as const) {
      const p = xp[k]; if (!p || p.t || p.px == null) continue;
      const back = tp != null && (p.px - tp) * dir < -0.0101 && (p.px - e) * dir > -1.5;   // between the entry and the first target: after the target
      if (back && tHit == null) continue;
      const a = back ? tHit! + 1 : s0, b = Math.min(end, s0 + 7 * 1440), m5 = m5RunAt(dir, p.px, new Date(a * 60000).toISOString(), new Date(b * 60000).toISOString());
      let m: number | null = m5 == null ? null : m5 / 60000;
      if (m == null) for (let q = a; q <= b; q++) if (near(q, p.px, 0.0101)) { m = q; break; }
      if (m != null) { xp = { ...xp, [k]: { ...p, t: new Date(m * 60000).toISOString(), fix: true, late: false } }; ch = nx = true; }
    }
    if (nx) {
      const ci = r.times.findIndex(([l]) => l === "Closed");
      const last = [xp.run?.t, xp.strike?.t, xp.guard?.t].filter((t): t is string => !!t).sort().pop() ?? "";
      if (ci >= 0 && !r.times[ci][1] && last) { const nt = [...r.times] as [string, string][]; nt[ci] = ["Closed", last]; return { ...r, xp, times: nt, details: [NO_EXIT_NOTE, ...r.details] }; }
      return { ...r, xp, details: [NO_EXIT_NOTE, ...r.details] };
    }
    // the exit part only for the rows whose exit time is the chart candle's closed time (old script rows, the team's fix 3)
    if (r.details.some((d) => d.startsWith("Exit time = the row's closed time"))) for (const k of ["run", "strike", "guard"] as const) {
      const p = xp[k]; if (!p?.t || p.px == null) continue;
      const z = mOf(p.t); if (!Number.isFinite(z) || z < s0 || near(z, p.px, 0.5) || near(z - 1, p.px, 0.5)) continue;
      const back = tp != null && (p.px - tp) * dir < -0.0101 && (p.px - e) * dir > -1.5;   // between the entry and the first target: after the target
      if (back && tHit == null) continue;
      const a = back ? tHit! + 1 : s0, b = Math.min(end, z + 1440), m5 = m5RunAt(dir, p.px, new Date(a * 60000).toISOString(), new Date(b * 60000).toISOString());
      let m: number | null = m5 == null ? null : m5 / 60000;
      if (m == null) for (let q = a; q <= b; q++) if (near(q, p.px, 0.0101)) { m = q; break; }
      if (m != null && m !== z) { xp = { ...xp, [k]: { ...p, t: new Date(m * 60000).toISOString(), fix: true } }; ch = true; }
    }
    if (!ch) return r;
    // the row's closed time follows when it was the runner's old time (all parts closed with the runner)
    const ci = r.times.findIndex(([l]) => l === "Closed"), ct = ci >= 0 ? r.times[ci][1] : "";
    if (ci >= 0 && ct && r.xp.run?.t && xp.run?.t !== r.xp.run.t && mOf(ct) === mOf(r.xp.run.t)) {
      const nt = [...r.times] as [string, string][]; nt[ci] = ["Closed", xp.run!.t];
      return { ...r, xp, times: nt, details: [EXIT_FIX_NOTE, ...r.details.filter((d) => !d.startsWith("Exit time = the row's closed time"))] };
    }
    return { ...r, xp };
  };
  const fin = (r: Row) => t1f(spOf(gdOf(zlOf(mxOf(mapOf(selOf(fourOf(swOf(tFix(r))))))))));
  const rowsAll = (i: number): Built[] => {
    if (!built.has(i)) {
      const P = [0, 1, 2, 3].map((k) => k === 0 ? [...script.map((z) => ({ t: z.touch, tf: z.tf, side: z.side, row: fin(bounceRow(z)) })), ...skipped.flatMap((z) => bounceSkRow(z).map((r) => ({ t: z.touch, tf: z.tf, side: z.side, row: fin(r) })))]
        : k === 1 ? brk.map((x) => ({ t: x.t, tf: x.tf, side: x.side, row: fin(breakRow(x)) })) : (k === 2 ? rr.rb : rr.rc).map((x) => ({ t: x.trig, tf: x.tf, side: x.side, row: fin(rrRow(x, k)) })));
      crossRows(P.flat());
      at(Infinity);
      P.forEach((b, k) => built.set(k, b));
    }
    return built.get(i)!;
  };
  // 17 Dec (switches note): the switches that look at several rows together, over every row of the four plays, in this
  // order - Q1 (the Golden Map exit), Tide 4 release (takes skipped rows), N1 New York lock (skips taken rows). Each one also
  // marks what it would do when it is off (paper), for the switch lines.
  const T0 = (r: Row) => Date.parse(r.rl!.t0);
  const exitMsOf = (r: Row) => { const m = Date.parse(r.mx?.t || ""); if (Number.isFinite(m)) return m; const e = Date.parse(r.times.find(([k]) => k.startsWith("Closed"))?.[1] || ""); if (Number.isFinite(e)) return e;
    return dayCutMs(tradingDayOf(T0(r))); };
  const zidOf = (r: Row) => (r.key.split("|")[3] ?? "").replace(/\d{4}-\d{2}-\d{2}T.*$/, "");
  // 24 Dec (point 1b): only a row of the same chart and order block taken before the entry or in the same minute holds the
  // release back (a bot knows only what was taken before); until 23 Dec one taken at any time, also later, held it back
  const T4_WHY = /^(SKIP RANGING|New York first hour|.*SKIP \(pot closed\))$/i;
  // the exit worked out on the 1-minute candles from the minute after the entry: target k x the stop distance, the stop (checked
  // first in a minute; trail: moved to entry + $0.20 once 2 x the distance was reached, from the next minute), closed at the close
  // of the last minute before `mins` minutes; undefined = no stop or entry; null = still running
  const simExit = (r: Row, k: number, trail: boolean, mins: number): { v: number; t: string; px: number; why: string } | null | undefined => {
    const e = num(r.entry), st0 = num(r.stop), dir = r.side.toLowerCase() === "buy" ? 1 : -1, s0 = Math.floor(T0(r) / 60000);
    if (!PX || e == null || st0 == null || !Number.isFinite(s0) || s0 < PX.pb) return undefined;
    const d = Math.abs(e - st0); if (!(d > 0)) return undefined;
    const tg = e + dir * k * d; let sl = st0, last = NaN, lastM = 0;
    const out = (px: number, m: number, why: string) => ({ v: Math.round((px - e) * dir * 10000) / 100, t: new Date(m * 60000).toISOString(), px: Math.round(px * 1000) / 1000, why });
    for (let m = s0 + 1; m < s0 + mins; m++) {
      const i = m - PX.pb; if (i >= PX.c.length) return null;
      const h = PX.h[i], l = PX.l[i], c = PX.c[i]; if (Number.isNaN(c)) continue;
      if (dir === 1 ? l <= sl : h >= sl) return out(sl, m, sl === st0 ? "stop" : "stop at entry + $0.20");
      if (dir === 1 ? h >= tg : l <= tg) return out(tg, m, "target");
      if (trail && (dir === 1 ? h - e : e - l) >= 2 * d) sl = dir === 1 ? Math.max(sl, e + 0.2) : Math.min(sl, e - 0.2);
      last = c; lastM = m;
    }
    if (s0 + mins - 1 - PX.pb >= PX.c.length) return null;
    return Number.isFinite(last) ? { ...out(last, lastM, "time"), t: new Date((s0 + mins) * 60000).toISOString(), why: `closed at ${mins / 60} hours` } : null;
  };
  // 30 Dec (team) Market turn: the two signs (dw) in one switch - at tide 0 to 3 one sign is enough, at tide 4 both are needed
  const mtHit = (r: Row) => { const d = r.f4?.dw; return !!d?.length && (r.f4!.tide?.n !== 4 || d.length >= 2); };
  const dwOn = (m: Rule) => (m === "Double turn pause" ? dtp : m === "Bull→Bear Asia only" ? bba : false);
  // filled with the rows below (kept with them: the same key as the rows cache)
  const ppDays = labCached(data, `pp|${v1}|${swOn}|${c1On}|${fourKey}|${newKey}`, () => ({} as Record<string, PpDay>));
  // the last gates again with the quarters' money in the Side stop (set by crossRows, used by quarterPass)
  let lastGates: ((q: Map<Built, QTag>) => void) | null = null;
  const crossRows = (B: Built[]) => {
    const rows = B.filter((e) => e.row.rl && Number.isFinite(Date.parse(e.row.rl.t0))).sort((a, b) => T0(a.row) - T0(b.row));
    // Q1: on a quiet day, once a taken Reclaim M1-M6 got "Strike (quiet day, H1 ADX ...)", every later Reclaim M1-M6 of that trading
    // day keeps Strike when the Map would turn to "Run (H1 ADX ...)"; d = Strike - Run (1 lot)
    const latch = new Set<string>();
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (r.play !== 3 || Number(r.tf) > 6) continue;
      const day = tradingDayOf(T0(r)), h = r.mapHow ?? "";
      if (h.startsWith("Strike (quiet day, H1 ADX")) { if (x.inR) latch.add(day); continue; }
      if (x.pl == null) { if (q1 && latch.has(day) && h.startsWith("Run (H1 ADX")) e.row = { ...r, mapHow: "Strike (Q1 quiet day holds)" }; continue; }
      if (latch.has(day) && h.startsWith("Run (H1 ADX") && x.sk != null) {
        const d = x.sk - x.pl;
        e.row = q1 ? mxOf({ ...r, map: x.sk, mapHow: "Strike (Q1 quiet day holds)", mx: undefined, q1: { on: true, d } }) : { ...r, q1: { on: false, d } };
      }
    }
    // Tide 4 release: a row skipped with SKIP RANGING, New York first hour or SKIP (pot closed), tide 4, no switch skipping it, no
    // row of the same chart and order block taken by the live rules before it, outside the Fed window of an on Fed switch -> taken
    // (its lot, its Golden Map exit), marked "Tide 4 release". 24 Dec (point 1a): decided at the entry: a row still running (no
    // result yet) is taken and open from its entry minute, so it is in the open lots, the open profit and the money at the stops
    // the first entry of a taken row on each chart and order block: a row is held back when one was taken at or before its entry
    const live = new Map<string, number>();
    for (const e of rows) if (e.row.rl!.inR) { const k = `${e.row.tf}|${zidOf(e.row)}`; if (!live.has(k)) live.set(k, T0(e.row)); }
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!;
      if (x.inR || (x.pl != null && r.map == null) || r.ms || r.f4?.tide?.n !== 4) continue;
      const why = reasonOf(r); if (!why || !T4_WHY.test(why)) continue;
      const fw = fedSwitchAt(T0(r)); if ((fw === "Fed day New York" && s5a) || (fw === "Day after Fed" && s5b)) continue;
      const lt = live.get(`${r.tf}|${zidOf(r)}`); if (lt != null && Math.floor(lt / 60000) <= Math.floor(T0(r) / 60000)) continue;
      e.row = t4r ? { ...r, t4: "rel", f4: { ...r.f4, x113: s6b }, rl: { ...x, marks: [...x.marks, "Tide 4 release"], inR: true, inS: true, lh: false } } : { ...r, t4: "would" };
    }
    // 18 Dec v2: the dot switches (Double turn pause, Bull→Bear Asia only) on every trade taken so far (would = paper when off)
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, f = r.f4; if (!x.inR || !f?.dw?.length) continue;
      const on: Rule[] = preLive(r) && x.raw ? [] : [...f.dw.filter(dwOn), ...(mt && mtHit(r) ? ["Market turn" as const] : [])];
      e.row = { ...r, f4: { ...f, would: [...f.would, ...f.dw, ...(mtHit(r) ? ["Market turn" as const] : [])], hit: [...f.hit, ...on] }, ...(on.length ? { rl: { ...x, marks: [...x.marks, ...on.filter((m) => !x.marks.includes(m))], inR: false, inS: false, lh: false } } : {}) };
    }
    // 18 Dec v2 NY first hour release: in the dot Bull→Range a Reclaim M1-M6 whose skip reason is New York first hour is taken.
    // 31 Dec (team note): in the dot Bear→Range too (the demo accounts: a trade entered from NYR31_LIVE on)
    // 31 Dec: decided at the entry, as the Tide 4 release: a row still running (no result yet) is taken and open from its entry minute. Before,
    // it was let through only once the script's result was there: too late for every demo account, and no order could wait at its level
    const nyrDot = (r: Row) => r.h1s?.dot === "Bull→Range" || (r.h1s?.dot === "Bear→Range" && (!data.asBooked || T0(r) >= Date.parse(NYR31_LIVE)));
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, tf = Number(r.tf);
      if (r.play !== 3 || !(tf >= 1 && tf <= 6) || x.inR || (x.pl != null && r.map == null) || r.ms || !nyrDot(r) || r.f4?.dw?.some(dwOn) || (mt && mtHit(r))) continue;
      if (!/^New York first hour$/i.test(reasonOf(r) ?? "")) continue;
      e.row = nyr && !preLive(r) ? { ...r, nyr: "rel", rl: { ...x, marks: [...x.marks, "NY first hour release"], inR: true, inS: true, lh: false } } : { ...r, nyr: "would" };
    }
    // 18 Dec v2 Rebound 3-zone target ("A1s"): a taken Rebound with H4 ADX 20 or more at the entry, the highest chart of the
    // taken Rebounds on its side whose entries fall in the same 5 minutes: target = entry + 3 x the stop distance, the stop where it
    // is, else closed at the 4-hour mark (1-minute candles from the minute after the entry; stop first inside a minute). A1b (paper,
    // every Rebound chart, H4 ADX 20 or more): target 3.5 x, stop to entry + $0.20 once 2 x the distance was reached, closed after 2 hours
    // 29 Dec: a level that only waits (golden-demos/waiting.ts, `alone`) is not in that group yet: it is looked at as if it alone were
    // reached now, next to the trades really there. Before, all waiting Rebounds counted as entered together and only the highest chart
    // got this target and its wider stop. Another one reached with it only makes the stop closer, which an account can follow
    const best = new Map<string, number>();
    // 24 Dec (team, message 2, point 2): an open Rebound (no result from the script yet) gets the 3-zone target too, so the whole lot
    // runs to it while it is open (nothing banked at the first target), as it does when it closes
    const rbOk = (r: Row) => r.play === 2 && r.rl!.inR && (h4Show(T0(r)) ?? 0) >= 20;
    for (const e of rows) { atR(e.row); const r = e.row; if (r.alone || !rbOk(r)) continue; const k = `${r.side.toLowerCase()}|${Math.floor(T0(r) / 300000)}`; best.set(k, Math.max(best.get(k) ?? 0, Number(r.tf))); }
    for (const e of rows) { atR(e.row);
      const r = e.row; if (!rbOk(r)) continue;
      const b = r.rl!.pl != null ? simExit(r, 3.5, true, 120) : null; if (b) e.row = { ...e.row, a1b: { v: b.v, t: b.t } };
      if (Math.max(r.alone ? Number(r.tf) : 0, best.get(`${r.side.toLowerCase()}|${Math.floor(T0(r) / 300000)}`) ?? 0) !== Number(r.tf)) continue;
      const a = simExit(r, 3, false, 240); if (a === undefined) continue;
      const a1 = { on: a1s && !preLive(r), v: a?.v ?? null, t: a?.t ?? "", px: a?.px ?? null, why: a?.why ?? "still open", was: r.map ?? null };
      e.row = a1.on ? { ...e.row, a1, map: a1.v, mapHow: "Rebound 3-zone target", mx: a ? { t: a.t, px: a.px, used: "Rebound 3-zone target" } : undefined, ...(a === null ? { mo: true } : {}) } : { ...e.row, a1 };
    }
    // 22 Dec note 1 "Rebound two-close stop": a taken Rebound with the 3-zone target (as worked out above) or on M10 and up no
    // longer leaves when the zone stop is touched: it leaves at the close of the N-th M5 candle in a row that closes beyond the zone
    // stop (one close back inside starts the count again; M5 candles that close after the entry minute), or at the emergency (E x
    // the distance from the entry to the zone stop, on touch, before a target in the same minute). Targets, the runner (stop at the
    // entry after the first target, the M5 EMA 50 exit), the 4-hour limit of the 3-zone target and the 16:45 New York close stay.
    // Replayed on the 1-minute candles twice, with the old stop and with the new one; the row moves by the difference. A Run trade
    // whose old replay does not give its result (within $1, or the same exit minute, one either way) is kept as it is (nr).
    type RbSim = { v: number; t: string; px: number; why: string } | null;
    const simRb = (r: Row, k3: boolean, two: boolean, N: number, E: number): RbSim | undefined => {
      const e = num(r.entry), st0 = num(r.stop), dir = r.side.toLowerCase() === "buy" ? 1 : -1, s0 = Math.floor(T0(r) / 60000), F = data.four;
      if (!PX || !F?.m5 || e == null || st0 == null || !Number.isFinite(s0) || s0 < PX.pb) return undefined;
      const d = Math.abs(e - st0); if (!(d > 0)) return undefined;
      const tp = k3 ? e + dir * 3 * d : r.xp?.t1?.px ?? null; if (tp == null) return undefined;
      const em = e - dir * E * d, end = k3 ? s0 + 240 : Math.floor(dayCutMs(tradingDayOf(s0 * 60000)) / 60000);
      const r2 = (v: number) => Math.round(v * 100) / 100, out = (v: number, px: number, m: number, why: string): RbSim => ({ v: r2(v), t: new Date(m * 60000).toISOString(), px: Math.round(px * 1000) / 1000, why });
      let bank = 0, half = -1, cnt = 0, last = NaN, lastM = s0;
      for (let m = k3 ? s0 + 1 : s0; m < end; m++) {
        const i = m - PX.pb; if (i >= PX.c.length) return null;
        const h = PX.h[i], l = PX.l[i], c = PX.c[i]; if (Number.isNaN(c)) continue;
        const adv = dir === 1 ? l : h, fav = m === s0 ? c : dir === 1 ? h : l;
        if (half < 0) {
          if (!two && (adv - st0) * dir <= 0) return out((st0 - e) * dir * 100, st0, m, "zone stop");
          if (two && (adv - em) * dir <= 0) return out((em - e) * dir * 100, em, m, `emergency ${E} x the zone distance`);
          if ((fav - tp) * dir >= 0) { if (k3) return out((tp - e) * dir * 100, tp, m, "3-zone target"); bank = 0.5 * (tp - e) * dir * 100; half = m; }
          else if (two && (m + 1) % 5 === 0 && m > s0) { if ((c - st0) * dir < 0) { if (++cnt >= N) return out((c - e) * dir * 100, c, m + 1, `${N === 1 ? "an M5 close" : `${N} M5 closes in a row`} beyond the zone stop`); } else cnt = 0; }
        } else if (m > half) {
          if ((adv - e) * dir <= 0) return out(bank, e, m, "runner stop at the entry");
        }
        if (half >= 0 && (m + 1) % 5 === 0 && m >= half) { const sg = F.m5[m + 1 - F.base / 60]; if (dir === 1 ? sg === "-" : sg === "+") return out(bank + 0.5 * (c - e) * dir * 100, c, m + 1, "runner: M5 close beyond the EMA 50"); }
        last = c; lastM = m;
      }
      if (end - 1 - PX.pb >= PX.c.length) return null;
      if (!Number.isFinite(last)) return null;
      return k3 ? out((last - e) * dir * 100, last, end, "closed at 4 hours") : out(bank + (half >= 0 ? 0.5 : 1) * (last - e) * dir * 100, last, end, "the 16:45 New York close");
    };
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (r.play !== 2 || !x.inR) continue;
      const k3 = !!r.a1?.on, tf = Number(r.tf); if (!k3 && !(tf >= 10)) continue;
      const st0 = num(r.stop), ep = num(r.entry); if (st0 == null || ep == null) continue;
      const ed = Math.round(rtcE * Math.abs(ep - st0) * 100) / 100;
      const vO = simRb(r, k3, false, rtcN, rtcE), vN = simRb(r, k3, true, rtcN, rtcE);
      if (vO === undefined || vN === undefined) continue;
      const base = { k3, ed, t0: vO?.t ?? "", px0: vO?.px ?? null, why0: vO?.why ?? "still open" };
      if (x.pl == null || r.map == null || !vO || !vN) { e.row = { ...r, rtc: { on: rtc, ...base, v0: vO?.v ?? null, v: vN?.v ?? null, t: vN?.t ?? "", px: vN?.px ?? null, why: vN?.why ?? "still open" }, ...(rtc && x.pl != null && vN === null ? { mo: true } : {}) }; continue; }
      const xMin = (iso: string | undefined) => Math.floor(Date.parse(iso ?? "") / 60000);
      const fits = k3 || Math.abs(vO.v - r.map) <= 1 || Math.abs(xMin(vO.t) - xMin(r.mx?.t)) <= 1;
      // 23 Dec (163 trades): a new trade (after the switch went live) is never left on its old exit: the new replay is used as it is
      const fresh = !fits && T0(r) >= Date.parse(RTC_LIVE), o0 = fresh ? r.map : vO.v;
      if (!fits && !fresh) { e.row = { ...r, rtc: { on: rtc, ...base, v0: vO.v, v: null, t: "", px: null, why: `not replayed: the 1-minute replay of today's exit gives ${vO.v.toFixed(2)} at 1 lot (${vO.why}); the row has ${r.map.toFixed(2)}`, nr: true } }; continue; }
      const tag: RtcTag = { on: rtc, ...base, ...(fresh ? { t0: r.mx?.t ?? "", px0: r.mx?.px ?? null, why0: "the row's own exit" } : {}), v0: o0, v: vN.v, t: vN.t, px: vN.px, why: fresh ? `${vN.why} · new trade: replayed from its entry (its old exit is not on the 1-minute feed)` : vN.why };
      const dv = vN.v - o0, ch = Math.abs(dv) >= 0.005 || vN.t !== vO.t;
      e.row = rtc && ch ? { ...r, rtc: tag, map: Math.round((r.map + dv) * 100) / 100, mx: { ...r.mx!, t: vN.t, px: vN.px, fix: true }, ...(k3 && r.a1 ? { a1: { ...r.a1, v: vN.v, t: vN.t, px: vN.px, why: vN.why } } : {}) } : { ...r, rtc: tag };
    }
    // ===== 22 Dec part 1: the new Golden Grid switches, in the team's order: W (skip), the quiet-day lines (the Golden Map label),
    // then the second close and the Bounce target at tide 4 (the exit), then NA 11 (needs the exits); each off switch on paper =====
    const dirOf = (r: Row) => (r.side.toLowerCase() === "buy" ? 1 : -1);
    // W: a taken Reclaim M1-M6 against the daily trend (the daily-trend part of its tide, as the row shows it: not on its side),
    // entered from 00:45:00 up to and with 01:14:59 UTC (05:45-06:14:59 PKT) -> skipped (22 Dec evening, item 4: on)
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (!x.inR || r.play !== 3 || Number(r.tf) > 6) continue;
      const t = T0(r), um = Math.floor(t / 60000) % 1440; if (um < 45 || um >= 75) continue;
      if (r.f4?.tide?.daily !== false) continue;
      e.row = wsw ? { ...r, w: "hit", rl: { ...x, marks: [...x.marks, "W against the daily trend"], inR: false, inS: false, lh: false } } : { ...r, w: "would" };
    }
    // 22 Dec (New York lock note, fault): a Break turned from Run to Strike (Q1b) had no Strike exit point (the Break rows carry
    // the runner's exit only), so its Golden Map exit time and price were empty. Strike = the first target's minute and price when it
    // was reached (found on the 1-minute candles from the entry when the script did not send the minute), else the runner's exit.
    const stkPt = (r: Row): Row => {
      const xp = r.xp; if (!xp || xp.strike) return r;
      const t1 = xp.t1, run = xp.run;
      if (t1?.hit && t1.px != null) { let t = t1.t; if (!t) { const m = firstReach(Math.floor(T0(r) / 60000), dirOf(r), t1.px); t = m == null ? "" : new Date(m * 60000).toISOString(); }
        return { ...r, xp: { ...xp, strike: { t, px: t1.px, ...(t1.t ? {} : { fix: true }) } } }; }
      return t1?.hit === false && run ? { ...r, xp: { ...xp, strike: { ...run } } } : r;
    };
    // the quiet-day lines Q1a-Q1e (they replace Q1, which stays off). Labels = the Golden Map's own, before these lines change them;
    // tide and H1 ADX (the dot's) at the entry. Trigger = the trading day's first taken Reclaim M1-M6 labelled "Strike (quiet day ...";
    // strong = tide 4 with the dot's H1 ADX 25 or more; nothing changes on a Fed decision trading day (the whole day)
    const trig = new Map<string, number>();
    for (const e of rows) { atR(e.row); const r = e.row; if (r.play === 3 && Number(r.tf) <= 6 && r.rl!.inR && (r.mapHow ?? "").startsWith("Strike (quiet day")) { const d = tradingDayOf(T0(r)); if (!trig.has(d)) trig.set(d, T0(r)); } }
    const fedDays = new Set(FOMC_MS.map((f) => tradingDayOf(f)));
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, run = x.pl == null; if (!x.inR || (!run && r.map == null)) continue;
      const t = T0(r), day = tradingDayOf(t); if (fedDays.has(day)) continue;
      const h = r.mapHow ?? "", tf = Number(r.tf), tide = r.f4?.tide?.n ?? null, dotAdx = r.h1s?.adx ?? null, strong = tide === 4 && dotAdx != null && dotAdx >= 25;
      const tr = trig.get(day), after = tr != null && t > tr, before = tr == null || t < tr;
      let line: QdTag["line"] | null = null, to: "Strike" | "Run" | null = null, on = false;
      if (r.play === 3 && tf <= 6 && after && h.startsWith("Run (H1 ADX") && tide !== 0 && !strong) { line = "Q1a"; to = "Strike"; on = qa && (tide !== 4 || qa4); }
      else if (r.play === 1 && after && h === "Run" && tide !== 0 && !strong) { line = "Q1b"; to = "Strike"; on = qb; }
      else if (r.play === 3 && (tf === 20 || tf === 30) && after && h.startsWith("Run") && tide !== 0 && !strong) { line = "Q1c"; to = "Strike"; on = qc; }
      else if (r.play === 3 && tf <= 6 && h.startsWith("Strike (quiet day") && tide === 4 && Math.floor(t / 60000) % 1440 >= 240 && Math.floor(t / 60000) % 1440 < 780) { line = "Q1d"; to = "Run"; on = qdl; }
      else if (r.play === 3 && tf <= 6 && before && h.startsWith("Run (H1 ADX") && r.hadx != null && r.hadx < 15 && r.f4?.tide?.run != null && r.f4.tide.run * dirOf(r) <= -1) { line = "Q1e"; to = "Strike"; on = qe; }
      if (!line || !to) continue;
      if (run) { if (on) e.row = { ...r, mapHow: `${to} (${line} quiet day, was ${h})` }; continue; }
      const nv = to === "Strike" ? x.sk : x.pl; if (nv == null) continue;
      const qd: QdTag = { line, on, d: Math.round((nv - r.map!) * 100) / 100, was: h, t4: tide === 4 };
      e.row = on ? mxOf(stkPt({ ...r, map: nv, mapHow: `${to} (${line} quiet day, was ${h})`, mx: undefined, qd })) : { ...r, qd };
    }
    // the second close and the Bounce target at tide 4: worked out on the 1-minute candles from the entry, once with today's rules and
    // once with the new one; the row's Golden Map result moves by the difference (a trade the rule does not touch keeps its result)
    type Sim = { v: number; t: string; px: number; why: string; t1: string; tp: number } | null;
    type SimO = { sc: boolean; n: number; c15: boolean; far: boolean; tgt: number | null; lk: number };
    const F4 = data.four;
    // simEnd: the last replay ran past the newest 1-minute candle (the trade is still open on it)
    // (simLive: the minute it reached its first target, -1 = not yet, and its stop now)
    let simEnd = false, simLive = { hit: -1, sl: NaN };
    const simGG = (r: Row, o: SimO): Sim => {
      const e = num(r.entry), dir = dirOf(r), s0 = Math.floor(T0(r) / 60000), used = r.mx?.used ?? "Run", own = r.xp?.t1?.px ?? null;
      if (!PX || !F4?.m5 || e == null || !Number.isFinite(s0) || s0 < PX.pb) return null;
      const tg = o.tgt != null ? e + dir * o.tgt : own; if (tg == null) return null;
      const dEnd = Math.floor(dayCutMs(tradingDayOf(s0 * 60000)) / 60000);
      const em = e - dir * (used === "Guard" ? 15 : 20), part = used === "Guard" ? 0.3 : used === "Strike" ? 1 : 0.5;
      const out = (px: number, m: number, why: string, bank = 0, p = 0): Sim => ({ v: Math.round((bank + (1 - p) * (px - e) * dir * 100) * 100) / 100, t: new Date(m * 60000).toISOString(), px: Math.round(px * 1000) / 1000, why,
        t1: hitM >= 0 ? new Date(hitM * 60000).toISOString() : "", tp: Math.round(tg * 1000) / 1000 });
      let sl = em, lockAt = -1, k = 0, firstStop = true, runFirst = 0, last = NaN, hitM = -1, m = s0;
      for (; m < dEnd; m++) {
        const i = m - PX.pb; if (i >= PX.c.length) { simEnd = true; simLive = { hit: -1, sl: lockAt >= 0 ? (dir === 1 ? Math.max(sl, e) : Math.min(sl, e)) : sl }; return null; }
        const c = PX.c[i]; if (Number.isNaN(c)) continue;
        const H = m === s0 ? c : PX.h[i], L = m === s0 ? c : PX.l[i];
        // the stops on touch: the Bounce script reads the entry minute's own high / low for its stops (its targets and the Guard move
        // only on that minute's close); the Reclaim script reads the close there
        const Hs = m === s0 && r.play === 0 ? PX.h[i] : H, Ls = m === s0 && r.play === 0 ? PX.l[i] : L;
        if (lockAt >= 0 && m > lockAt) sl = dir === 1 ? Math.max(sl, e) : Math.min(sl, e);
        const fav = dir === 1 ? H - e : e - L;
        if (used === "Guard" && fav >= 4) sl = dir === 1 ? Math.max(sl, e - 2) : Math.min(sl, e + 2);
        if (dir === 1 ? Ls <= sl : Hs >= sl) return out(sl, m, sl === em ? "emergency stop" : Math.abs(sl - e) < 1e-9 ? "stop at the entry" : "Guard stop at minus $2");
        if (dir === 1 ? H >= tg : L <= tg) { hitM = m; break; }
        if (o.lk > 0 && lockAt < 0 && fav >= o.lk) lockAt = m;
        if ((m + 1) % 5 === 0) {
          const ag = (e - c) * dir;
          if (ag >= 10) {
            k++;
            if (!o.sc) return out(c, m + 1, "M5 close $10 against");
            if (firstStop && o.c15 && ag >= 15) return out(c, m + 1, "first stop close $15 against");
            if (k === 1) runFirst = ag;
            firstStop = false;
            if (o.far ? k >= 2 && ag > runFirst : k >= o.n) return out(c, m + 1, o.far ? "a later close further against" : `${o.n} M5 closes in a row against`);
          } else k = 0;
        }
        last = c;
      }
      if (hitM < 0) return m >= dEnd && Number.isFinite(last) ? out(last, dEnd, "16:45 New York close") : null;
      if (part === 1) return out(tg, hitM, "first target");
      // the runner as the scripts have it (22 Dec evening, item 5): Bounce stop at plus $1, Break / Rebound / Reclaim stop at the
      // entry (the fill), on touch from the minute after the target; the first M5 close beyond the EMA 50 after the target minute
      // (the M5 candle that closes at the end of the target minute counts, as in the scripts)
      const bank = part * (tg - e) * dir * 100, rs = r.play === 0 ? e + dir * 1 : e;
      for (let q = hitM; q < dEnd; q++) {
        const i = q - PX.pb; if (i >= PX.c.length) { simEnd = true; simLive = { hit: hitM, sl: rs }; return null; }
        const c = PX.c[i]; if (Number.isNaN(c)) continue;
        if (q > hitM && (dir === 1 ? PX.l[i] <= rs : PX.h[i] >= rs)) return out(rs, q, r.play === 0 ? "runner stop at plus $1" : "runner stop at the entry", bank, part);
        if ((q + 1) % 5 === 0) { const sg = F4.m5[q + 1 - F4.base / 60]; if (dir === 1 ? sg === "-" : sg === "+") return out(c, q + 1, "runner: M5 close across the EMA 50", bank, part); }
        last = c;
      }
      return Number.isFinite(last) ? out(last, dEnd, "runner: 16:45 New York close", bank, part) : null;
    };
    // 29 Dec (exits on time): a Run on M10 and up after its first target, by the scripts' own rule (the rest leaves at the first M5 close
    // on the wrong side of the EMA 50). hit = the minute of the first target on the 1-minute candles (-1 = not reached, or the zone stop
    // first), end = that M5 close. Checked on the closed trades since 8 Dec: 82 of 83 the same. Later on 29 Dec: a stop on touch (the zone
    // stop, the runner's stop at the entry / Bounce plus $1) ends it in that minute too: the script tells it at the end of its own candle, or
    // later, while the demo account's stop at the broker has closed the trade
    const rtcOf = (r: Row) => r.play === 2 && !!rtc && !!r.rtc;   // (the Rebound's two-close stop is no stop on touch)
    const stopAt = (px: number, m: number, v: number) => ({ v: Math.round(v * 10000) / 100, t: new Date(m * 60000).toISOString(), px: Math.round(px * 1000) / 1000 });
    // the first minute from the entry to `to` whose price is at the zone stop (the entry minute: its close, a Bounce its low / high)
    const zoneStop = (r: Row, to: number): { v: number; t: string; px: number } | null => {
      const e = num(r.entry), dir = dirOf(r), s0 = Math.floor(T0(r) / 60000), st = parseFloat(r.stop); if (!PX || e == null || !Number.isFinite(s0) || s0 < PX.pb || !Number.isFinite(st) || rtcOf(r)) return null;
      const dEnd = Math.min(to + 1, Math.floor(dayCutMs(tradingDayOf(s0 * 60000)) / 60000), PX.pb + PX.c.length);
      for (let m = s0; m < dEnd; m++) { const i = m - PX.pb, c = PX.c[i], at = m === s0 && !!r.play; if (!Number.isNaN(c) && (dir === 1 ? (at ? c : PX.l[i]) <= st : (at ? c : PX.h[i]) >= st)) return stopAt(st, m, (st - e) * dir); }
      return null;
    };
    const runHi = (r: Row): { hit: number; end: { v: number; t: string; px: number } | null } => {
      const e = num(r.entry), dir = dirOf(r), s0 = Math.floor(T0(r) / 60000), tg = r.xp?.t1?.px ?? null, st = parseFloat(r.stop), no = { hit: -1, end: null };
      if (!PX || !F4?.m5 || e == null || tg == null || !Number.isFinite(s0) || s0 < PX.pb || !Number.isFinite(st)) return no;
      const dEnd = Math.floor(dayCutMs(tradingDayOf(s0 * 60000)) / 60000), rs = r.play === 0 ? e + dir : e; let hit = -1;
      for (let m = s0; m < dEnd && m - PX.pb < PX.c.length; m++) {
        const i = m - PX.pb, c = PX.c[i], at = m === s0; if (Number.isNaN(c)) continue;
        if (hit < 0) {
          if (dir === 1 ? (at && r.play ? c : PX.l[i]) <= st : (at && r.play ? c : PX.h[i]) >= st) return rtcOf(r) ? no : { hit, end: stopAt(st, m, (st - e) * dir) };
          if (dir === 1 ? (at ? c : PX.h[i]) < tg : (at ? c : PX.l[i]) > tg) continue;
          hit = m;
        } else if (dir === 1 ? PX.l[i] <= rs : PX.h[i] >= rs) return { hit, end: rtcOf(r) ? null : stopAt(rs, m, ((tg - e) + (rs - e)) * dir * 0.5) };
        if ((m + 1) % 5) continue;
        const sg = F4.m5[m + 1 - F4.base / 60]; if (dir === 1 ? sg !== "-" : sg !== "+") continue;
        return { hit, end: { v: Math.round(((tg - e) * 0.5 + (c - e) * 0.5) * dir * 10000) / 100, t: new Date((m + 1) * 60000).toISOString(), px: Math.round(c * 1000) / 1000 } };
      }
      return { hit, end: null };
    };
    const m5Row = (r: Row) => /M5 close/.test(r.stop) || r.exitSub.some((t) => /100p on M5 close/.test(t));
    // the second close's scope (22 Dec evening, item 1): a trade with the M5-close stop, by play, chart and tide at the entry
    const scIn = (r: Row, s: ScScope) => {
      if (!m5Row(r)) return false;
      const tf = Number(r.tf), low = tf >= 1 && tf <= 6, tide = r.f4?.tide?.n ?? -1;
      if (s === "t4" || r.play === 2) return low && tide === 4;
      if (r.play === 1) return true;
      if (r.play === 3) return low;
      return low && (s === "ball" || tide === 3 || tide === 4);
    };
    // the trades the second close (on) holds past their M5-close stop: the risk and the lot cut count the emergency stop, $20 from
    // the entry (Guard $15) - open trades too (es = that distance)
    for (const e of rows) {
      atR(e.row); if (!sc) continue;
      const r = e.row;
      if (r.rl!.inR && scIn(r, scT)) e.row = { ...r, es: usedOf(r) === "Guard" ? 15 : 20 };
    }
    // the scripts' own first targets, before the rules below set theirs on the open trades
    const ownT1 = new Map(rows.filter((e) => e.row.rl!.inR && e.row.rl!.pl == null).map((e) => [e, e.row.xp?.t1] as const));
    // an open Reclaim M1-M6 at tide 4 the Reclaim target (on) covers: its first target is entry +/- rtU ($20), for the open trades window
    for (const e of rows) {
      atR(e.row); if (!rt) continue;
      const r = e.row, x = r.rl!, tf = Number(r.tf), en = num(r.entry), um = Math.floor(T0(r) / 60000) % 1440;
      if (r.play !== 3 || !x.inR || x.pl != null || !(tf >= 1 && tf <= 6) || um < 240 || en == null || !r.xp?.t1 || r.f4?.tide?.n !== 4) continue;
      const px = Math.round((en + dirOf(r) * rtU) * 1000) / 1000, m = firstReach(Math.floor(T0(r) / 60000), dirOf(r), px);
      e.row = { ...r, xp: { ...r.xp, t1: { ...r.xp.t1, px, hit: m != null, t: m == null ? "" : new Date(m * 60000).toISOString(), fill: m != null } } };
    }
    // an open Bounce M1-M6 the Bounce target (on) covers: its first target is entry +/- the target ($12), for the open trades window
    for (const e of rows) {
      atR(e.row); if (!bt) continue;
      const r = e.row, x = r.rl!, tf = Number(r.tf), en = num(r.entry), um = Math.floor(T0(r) / 60000) % 1440;
      if (r.play !== 0 || !x.inR || x.pl != null || !(tf >= 1 && tf <= 6) || um < 240 || en == null || !r.xp?.t1 || (btT !== "all" && r.f4?.tide?.n !== 4)) continue;
      const px = Math.round((en + dirOf(r) * btU) * 1000) / 1000, m = firstReach(Math.floor(T0(r) / 60000), dirOf(r), px);
      e.row = { ...r, xp: { ...r.xp, t1: { ...r.xp.t1, px, hit: m != null, t: m == null ? "" : new Date(m * 60000).toISOString(), fill: m != null } } };
    }
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, tf = Number(r.tf);
      if (!x.inR || x.pl == null || r.map == null || !((tf >= 1 && tf <= 6) || r.play === 1) || !r.mx || !/^(Strike|Run|Guard)$/.test(r.mx.used)) continue;
      const tide = r.f4?.tide?.n ?? -1, um = Math.floor(T0(r) / 60000) % 1440;
      const inS = { i1: scIn(r, "i1"), ball: scIn(r, "ball"), t4: scIn(r, "t4") }, scAny = inS.i1 || inS.ball || inS.t4, scRow = inS[scT];
      const btAll = r.play === 0 && tf <= 6 && um >= 240, btRow = btAll && (btT === "all" || tide === 4);
      const rtRow = r.play === 3 && tf >= 1 && tf <= 6 && tide === 4 && um >= 240;
      const mdE_ = mdIn(r), gmE_ = gmIn(r);
      if (!scAny && !btAll && !rtRow && !mdE_ && !gmE_) continue;
      const base: SimO = { sc: false, n: scN, c15: sc15, far: false, tgt: null, lk: 0 }; simEnd = false;
      const vOld0 = simGG(r, base);
      if (!vOld0) {
        // 28 Dec (open trades): the script's close came before the 1-minute candle it closed on (a few seconds at the bar close): the
        // exit in use is not known yet, so the row stays as it was while the script ran (it was open and closed at once, its target
        // back at the script's own) until that candle is here
        // 31 Dec: the same while the script closed by a rule that is not the exit in use and the 1-minute candles do not show that exit at all
        // (TradingView's M5 close a dollar or two further against, so past $10, theirs not; or the script's own target reached there only,
        // with a further target in use). The page took the script's close, the demo accounts left, and some M5 candles later the replay
        // had the trade open again. Now it is open until the exit in use, as the replay books it in the end
        const ls = -r.map / 100, first = sc && scRow && ls >= 10 - 1e-6 && ls < (r.mx.used === "Guard" ? 15 : 20) - 1e-6, own = r.map > 0 && ((bt && btRow) || (rt && rtRow) || (mdE_ && md) || (gmE_ && gm));
        if (simEnd && PX && (Math.floor(Date.parse(r.mx.t) / 60000) > PX.pb + PX.c.length - 1 || (T0(r) >= NEW22_MS && (first || own)))) e.row = { ...r, rl: { ...x, pl: null }, map: null, mx: undefined };
        continue;
      }
      const scO: SimO = { ...base, sc: true, far: scF }, vSc0 = scAny ? simGG(r, scO) : null, vF0 = scRow ? simGG(r, { ...scO, far: true }) : null;
      // the replay must give today's result (within $1, 1 lot) before a new rule may change it. A trade it does not reproduce (the
      // script's own Guard / runner steps differ) is kept as it is and marked not replayed (nr) when the rule would change its path;
      // when the rule leaves the replayed path as it is, the change is 0 either way
      // fits: within $1, or the same exit (within one minute) (the script's own M5 close / last price on its feed
      // differs from the 1-minute candles by a few cents)
      const xMin = (iso: string | undefined) => Math.floor(Date.parse(iso ?? "") / 60000);
      // 23 Dec (163 trades): the same exit minute (one either way) is the same exit, whatever the price - the script's M5 close
      // comes from TradingView's M5 candle, the replay's from the 1-minute candles, a dollar or two apart at times
      const fits0 = Math.abs(vOld0.v - r.map) <= 1 || Math.abs(xMin(vOld0.t) - xMin(r.mx.t)) <= 1;
      // 23 Dec (163 trades): "New trades must never be left on the old exit" - a trade entered after these rules went live
      // whose old exit is not on the 1-minute feed takes the new rule's replay from its entry as it is (the row's result is the base)
      const fresh = !fits0 && T0(r) >= NEW22_MS, fits = fits0 || fresh, vOld: NonNullable<Sim> = fresh ? { ...vOld0, v: r.map } : vOld0;
      const nw = fresh ? " · new trade: replayed from its entry (its old exit is not on the 1-minute feed)" : "";
      // a rule that leaves the replayed path as it is changes nothing (also on a new trade: it keeps the row's own result)
      const keep = (v: Sim): Sim => (fresh && v && Math.abs(v.v - vOld0.v) < 0.005 && v.t === vOld0.t ? vOld : v);
      const same = (v: Sim) => !v || (Math.abs(v.v - vOld.v) < 0.005 && v.t === vOld.t) || keep(v) === vOld;
      const scNrAny = scAny && !fits && !(same(vSc0) && same(vF0)), scNr = !!scRow && !fits && !(same(vSc0) && same(vF0)), btNr = btAll && !fits;
      const vSc = scNr ? null : keep(vSc0), vF = scNr ? null : keep(vF0);
      // 22 Dec evening, item 5: each row not replayed says why (the replay's own result and exit against the row's)
      const hmU = (iso: string | undefined) => (iso && iso.length >= 16 ? `${iso.slice(5, 10)} ${iso.slice(11, 16)}` : "?"), f2 = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
      const nrWhy = `not replayed: the 1-minute replay of today's exit gives ${f2(vOld.v)} at 1 lot (${vOld.why}, ${hmU(vOld.t)} UTC at ${vOld.px}); the row has ${f2(r.map)} (${r.mx.used}, exit ${hmU(r.mx.t)} UTC at ${r.mx.px})`;
      const rtNr: RtTag | undefined = rtRow ? { on: false, v0: vOld.v, d: 0, d169: null, d207: null, t: "", why: nrWhy, nr: true } : undefined;
      if (scNr && (btNr || !btAll)) { e.row = { ...r, sc: { on: sc, v0: vOld.v, d: 0, dF: null, t: "", why: nrWhy, nr: true }, ...(btAll ? { bt: { on: false, v0: vOld.v, d: 0, d12: null, d10: null, t: "", why: nrWhy, nr: true } } : {}), ...(rtNr ? { rt: rtNr } : {}) }; continue; }
      if (btNr) { e.row = { ...r, ...(scRow ? { sc: { on: sc, v0: vOld.v, d: 0, dF: 0, t: vOld.t, why: vOld.why } } : {}), bt: { on: false, v0: vOld.v, d: 0, d12: null, d10: null, t: "", why: nrWhy, nr: true } }; continue; }
      const pre = sc && scRow && vSc ? scO : base, vPre = pre === base ? vOld : vSc!;
      const vBt = btRow ? keep(simGG(r, { ...pre, tgt: btU, lk: btL ? 7 : 0 })) : null;
      const v12 = btAll ? keep(simGG(r, { ...pre, tgt: 12, lk: btL ? 7 : 0 })) : null, v10 = btAll ? keep(simGG(r, { ...pre, tgt: 10, lk: btL ? 7 : 0 })) : null;
      // the Reclaim target at tide 4 (and its two paper lines), only on a trade whose replay gives today's result
      const vRt = rtRow && fits ? keep(simGG(r, { ...pre, tgt: rtU, lk: rtL })) : null;
      const p169 = rtRow && fits ? keep(simGG(r, { ...pre, tgt: 16, lk: 9 })) : null, p207 = rtRow && fits ? keep(simGG(r, { ...pre, tgt: 20, lk: 7 })) : null;
      const dd = (a: Sim, b: Sim) => (a && b ? Math.round((a.v - b.v) * 100) / 100 : 0);
      let row: Row = r;
      const dS = scAny && !scNrAny && vSc0 ? { i1: inS.i1 ? dd(keep(vSc0), vOld) : 0, ball: inS.ball ? dd(keep(vSc0), vOld) : 0, t4: inS.t4 ? dd(keep(vSc0), vOld) : 0 } : undefined;
      if (scRow && vSc) row = { ...row, sc: { on: sc, v0: vOld.v, d: dd(vSc, vOld), dF: vF ? dd(vF, vOld) : null, t: vSc.t, why: vSc.why + nw, dS } };
      else if (!scRow && dS) row = { ...row, sc: { on: false, v0: vOld.v, d: 0, dF: null, t: "", why: "outside the chosen scope (off)", dS } };
      else if (scRow && scNr) row = { ...row, sc: { on: sc, v0: vOld.v, d: 0, dF: null, t: "", why: nrWhy, nr: true } };
      if (btAll) row = { ...row, bt: { on: bt && btRow && !!vBt, v0: vPre.v, d: btRow ? dd(vBt, vPre) : 0, d12: v12 ? dd(v12, vPre) : null, d10: v10 ? dd(v10, vPre) : null, t: vBt?.t ?? "", why: vBt ? vBt.why + nw : "" } };
      if (rtRow) row = { ...row, rt: vRt ? { on: rt && !!vRt, v0: vPre.v, d: dd(vRt, vPre), d169: p169 ? dd(p169, vPre) : null, d207: p207 ? dd(p207, vPre) : null, t: vRt.t, why: vRt.why + nw } : rtNr! };
      const finB = bt && btRow && vBt ? vBt : rt && rtRow && vRt ? vRt : vPre;
      // 23 Dec notes 3 / 5: the $25 target with the step at $9 in place of the tide-4 Bounce target / Reclaim target on these
      // trades; a trade under both is changed once and shown under Move-day targets; paper = the booked exit stays (finB)
      const mgK = mdE_ ? "md" as const : gmE_ ? "gm" as const : null;
      const old28 = mgK === "md" && mdU === 28 && mdS === 12 && mdPre28(r), mdU_ = old28 ? 25 : mdU, mdS_ = old28 ? 9 : mdS;
      const vMg = mgK && fits ? keep(simGG(r, { ...pre, tgt: mgK === "md" ? mdU_ : gmU, lk: mgK === "md" ? mdS_ : gmS })) : null;
      const mgOn = !!vMg && ((mdE_ && md) || (gmE_ && gm)), fin = mgOn ? vMg! : finB;
      if (vMg && mgK) row = { ...row, md: { on: mgOn, k: mgK, v0: finB.v, v: vMg.v, t: vMg.t, px: vMg.px, why: vMg.why + nw, t0: finB.t, why0: finB.why } };
      // 24 Dec: a rule in use whose replay runs past the newest 1-minute candle = the Golden Map exit has not come yet (mo): the
      // trade stays open in the open trades window and today's line until it leaves (its result is booked then, as now)
      const runs = (o: SimO) => { simEnd = false; return simGG(r, o) == null && simEnd; };
      const mo = (sc && scRow && !scNr && !vSc0 && runs(scO)) || (!(sc && scRow && !vSc0) && ((bt && btRow && !vBt && runs({ ...pre, tgt: btU, lk: btL ? 7 : 0 }))
        || (rt && rtRow && fits && !vRt && runs({ ...pre, tgt: rtU, lk: rtL }))
        || (!!mgK && fits && ((mdE_ && md) || (gmE_ && gm)) && !vMg && runs({ ...pre, tgt: mgK === "md" ? mdU_ : gmU, lk: mgK === "md" ? mdS_ : gmS }))));
      if (mo) row = { ...row, mo: true };
      if (fin !== vOld && Math.abs(fin.v - vOld.v) >= 0.005) row = { ...row, map: Math.round((r.map + fin.v - vOld.v) * 100) / 100, mx: { ...r.mx, t: fin.t, px: fin.px, fix: true } };
      // 22 Dec fixes, item 2: a trade that used the new first target ($12 Bounce / $20 Reclaim) shows that target's price and minute
      if ((fin === vBt || fin === vRt || (mgOn && fin === vMg)) && fin && row.xp?.t1) row = { ...row, xp: { ...row.xp, t1: { ...row.xp.t1, px: fin.tp, hit: !!fin.t1, t: fin.t1, fill: !!fin.t1 } } };
      e.row = row;
    }
    // 28 Dec (open trades): a taken trade is open exactly until its own Golden Map exit, not until the script closes its runner.
    // (a) the script still runs, but the exit is reached on the 1-minute candles (the whole lot at the first target, the step to the
    // entry, the Guard stop, the 3-zone target or its 4 hours): it leaves at that minute (er), as it is booked once the script closes;
    // 29 Dec: a stop the script has too is taken here at once as well (an M5 close, then also a stop on touch): the script tells it at the end
    // of its own candle, on M20 up to 20 minutes later; only a Rebound's two-close stop is left to the script. (b) the script closed, but the exit in
    // use still runs (mo): no result yet, everywhere. Both show the target and the stop the exit works with now (ls = a moved stop)
    const optOf = (r: Row): SimO => {
      const tf = Number(r.tf), low = tf >= 1 && tf <= 6, tide = r.f4?.tide?.n ?? -1, um = Math.floor(T0(r) / 60000) % 1440, on2 = sc && scIn(r, scT);
      const pre: SimO = { sc: on2, n: scN, c15: sc15, far: on2 && scF, tgt: null, lk: 0 }, old28 = mdU === 28 && mdS === 12 && mdPre28(r);
      const im = mdIn(r), ig = gmIn(r);
      if ((im && md) || (ig && gm)) return im ? { ...pre, tgt: old28 ? 25 : mdU, lk: old28 ? 9 : mdS } : { ...pre, tgt: gmU, lk: gmS };
      if (bt && r.play === 0 && low && um >= 240 && (btT === "all" || tide === 4)) return { ...pre, tgt: btU, lk: btL ? 7 : 0 };
      if (rt && r.play === 3 && low && um >= 240 && tide === 4) return { ...pre, tgt: rtU, lk: rtL };
      return pre;
    };
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, wait = x.pl == null; if (!x.inR || (!wait && !r.mo)) continue;
      const tf = Number(r.tf), en = num(r.entry), dir = dirOf(r), used = usedOf(r), t1 = r.xp?.t1; if (en == null) continue;
      let end: { v: number; t: string; px: number } | null = null, nt = t1, ls: number | undefined;
      if (r.play === 2 && r.a1?.on) {
        const z = rtc && r.rtc ? r.rtc : r.a1;
        if (wait && z.v != null && z.t && z.px != null) end = { v: z.v, t: z.t, px: z.px };
      } else if ((tf >= 1 && tf <= 6) || r.play === 1) {
        const o = optOf(r), as = (u: string, q: Row): Row => ({ ...q, mx: { ...(q.mx ?? { t: "", px: null }), used: u } as Row["mx"] });
        simEnd = false; const s = simGG(as(used, r), o);
        if (s && wait) {
          const b = s.why === "first target" ? null : simGG(as("Run", { ...r, xp: { ...r.xp, t1: ownT1.get(e) ?? t1 } }), { ...o, sc: false, far: false, tgt: null, lk: 0 });
          if (!b || Date.parse(b.t) > Date.parse(s.t) || !rtcOf(r)) end = s;
          if (t1) nt = { ...t1, px: s.tp, hit: !!s.t1, t: s.t1, fill: !!s.t1 };   // (also while the script's own report is awaited)
        } else if (!s && simEnd) {
          const L = simLive, em = en - dir * (used === "Guard" ? 15 : 20), px = o.tgt != null ? Math.round((en + dir * o.tgt) * 1000) / 1000 : ownT1.get(e)?.px ?? t1?.px ?? null;
          if (t1 && px != null) nt = { ...t1, px, hit: L.hit >= 0, t: L.hit >= 0 ? new Date(L.hit * 60000).toISOString() : "", fill: L.hit >= 0 };
          if (L.hit < 0 && Math.abs(L.sl - em) > 1e-9) ls = Math.round(L.sl * 1000) / 1000;
        }
      } else if (wait && used === "Strike" && t1?.px != null) {
        const m = firstReach(Math.floor(T0(r) / 60000), dir, t1.px);
        const z = zoneStop(r, m ?? Infinity);
        if (z) end = z;
        else if (m != null) { const t = new Date(m * 60000).toISOString(); end = { v: Math.round((t1.px - en) * dir * 10000) / 100, t, px: t1.px }; nt = { ...t1, hit: true, t, fill: true }; }
      } else if (wait && used === "Run" && t1?.px != null) {
        const h = runHi(r); end = h.end; if (h.hit >= 0 && !t1.hit) nt = { ...t1, hit: true, t: new Date(h.hit * 60000).toISOString(), fill: true };
      }
      const xp = nt === t1 ? r.xp : { ...r.xp, t1: nt };
      e.row = end ? { ...r, er: true, mo: false, rl: { ...x, pl: end.v }, map: end.v, mx: { t: end.t, px: end.px, used, fix: true } as Row["mx"], xp }
        : { ...r, ...(r.mo ? { rl: { ...x, pl: null }, map: null, mx: undefined } : {}), ...(ls != null ? { ls } : {}), xp };
    }
    // 31 Dec (the user's wish): a trade closed by hand on the page (page-closes.json on the server, app/page-closes.ts): the demo accounts had
    // left it by an exit the page took back, so it ends at that minute and price here too, unless its own exit came first
    if (data.pc?.length) for (const e of rows) { atR(e.row);
      const r = e.row, c = data.pc.find((x) => x.key === (r.tk ?? r.key) && (!x.p || x.p === (f.hv ? "harvest" : "grid"))), x = r.rl!, en = num(r.entry), t1 = r.xp?.t1; if (!c || !x.inR || en == null || c.at <= T0(r)) continue;
      if (x.pl != null && !r.mo && r.mx && Date.parse(r.mx.t) <= c.at) continue;
      const used = usedOf(r), dir = dirOf(r), hit = !!t1?.hit && t1.px != null && Date.parse(t1.t) <= c.at, p = !hit || (r.play === 2 && r.a1?.on) ? 0 : used === "Guard" ? 0.3 : 0.5;   // (a Rebound with the 3-zone target runs with its whole lot)
      const v = Math.round((p * ((t1?.px ?? en) - en) + (1 - p) * (c.px - en)) * dir * 10000) / 100;
      e.row = { ...r, er: true, mo: false, rl: { ...x, pl: v }, map: v, mx: { t: new Date(c.at).toISOString(), px: c.px, used, fix: true } as Row["mx"], xp: hit || !t1 ? r.xp : { ...r.xp, t1: { ...t1, hit: false, t: "", fill: false } } };
    }
    // 24 Dec (team, message 3) early close days (app/early-close.ts): every trade still open 15 minutes before the end of trading
    // leaves at the open of that minute (the close of the minute before) in place of 16:45 New York; a part banked at the first target
    // before it stays (Run / Split half, Guard 30 %); a trade entered from that minute to the end of the day is not taken
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!, t = T0(r), cut = earlyCutMs(tradingDayOf(t)); if (cut == null) continue;
      if (t >= cut) { if (x.inR) e.row = { ...r, ec: "skip", rl: { ...x, marks: [...x.marks, "Early close"], inR: false, inS: false, lh: false } }; continue; }
      if (r.map == null && x.pl == null && Date.now() < cut) continue;
      if (r.map != null && exitMsOf(r) <= cut) continue;
      const ep = num(r.entry), cm = Math.floor(cut / 60000); if (ep == null || !PX) continue;
      let px = NaN; for (let q = cm - 1; q >= cm - 120 && Number.isNaN(px); q--) { const i = q - PX.pb; if (i >= 0 && i < PX.c.length) px = PX.c[i]; }
      if (!Number.isFinite(px)) continue;
      const dir = dirOf(r), u = usedOf(r), t1 = r.xp?.t1, p = u.startsWith("Strike") ? 1 : u === "Guard" ? 0.3 : 0.5;
      const b = t1?.hit && t1.px != null && t1.t && Date.parse(t1.t) < cut ? p : 0, v = Math.round(100 * dir * (b * ((t1?.px ?? ep) - ep) + (1 - b) * (px - ep)) * 100) / 100;
      // 28 Dec setup (point 10a): a trade the script itself did not close leaves at its booked exit too - once that minute has
      // passed it carries the booked result as its result (off the open trades, open lots, open profit, risk and minute line)
      const rl2 = x.pl == null && Date.now() >= cut ? { ...x, pl: v } : x;
      e.row = { ...r, rl: rl2, ec: "cut", ecWas: r.map, map: v, mapHow: `${r.mapHow ?? u} · early close`, mo: false, mx: { ...(r.mx ?? { used: u }), t: new Date(cut).toISOString(), px: Math.round(px * 1000) / 1000, fix: true } };
    }
    // NA 11: a new trade at tide 4 while the taken trades of its side that are still open (entered in an earlier minute) stand on
    // average, weighted by lot, $11 or more against at its entry price -> not taken; a trade it would skip is not counted as open
    const openN: { side: number; t: number; x: number; e: number; lot: number }[] = [];
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (!x.inR) continue;
      const t = T0(r), ep = num(r.entry), dir = dirOf(r), m0 = Math.floor(t / 60000);
      if (r.f4?.tide?.n === 4 && ep != null) {
        let w = 0, a = 0;
        for (const o of openN) if (o.side === dir && Math.floor(o.t / 60000) < m0 && o.x > t) { w += o.lot; a += o.lot * (o.e - ep) * dir; }
        const avg = w > 0 ? a / w : 0;
        if (w > 0 && avg >= 11) { e.row = na11 ? { ...r, na: { on: true, avg }, rl: { ...x, marks: [...x.marks, "NA 11"], inR: false, inS: false, lh: false } } : { ...r, na: { on: false, avg } }; continue; }
      }
      if (ep != null) openN.push({ side: dir, t, x: r.map != null ? exitMsOf(r) : Infinity, e: ep, lot: lotPage(r) });
    }
    // 22 Dec (decided) "New York lock": 08:00-17:00 New York, no new trade on a side (any play, also one a release would let in)
    // when at the last closed minute before the entry (1) the trading day's closed Golden Map (lot used, after cost; a trade is closed
    // from the minute its Golden Map value is fixed: its Golden Map exit) is the day line or more, (2) the entry stands k x H1 ATR 14
    // (Wilder, the last closed H1 candle) or more from the lowest low (sell) / highest high (buy) since 07:00 New York up to the minute
    // before the entry, and (3) the side's open trades (entered in an earlier minute, Golden Map exit not yet reached) add up below 0:
    // each at its lot, at that minute's close, after cost, with the part banked at the first target (Run / Split 1/2, Guard 30 %).
    // No open trade on the side = no lock. A locked trade is not counted afterwards. One pass for the chosen ATR (on or paper) and
    // one for each other ATR setting (paper, from the same trades), each in its own order.
    const nylPass = (K: number) => {
      const out = new Map<Built, NylTag>(), done: { day: string; x: number; v: number }[] = [];
      const open: { dir: number; m: number; xm: number; e: number; lot: number; t1m: number | null; t1px: number; p: number }[] = [];
      for (const e of rows) { atR(e.row);
        const r = e.row, x = r.rl!; if (!x.inR) continue;
        const t = T0(r), m0 = Math.floor(t / 60000), day = tradingDayOf(t), ny = nyMinuteOfDay(t), dir = dirOf(r), ep = num(r.entry);
        if (PX && F4 && ep != null && ny >= 480 && ny < 1020) {
          const dayV = sum(done.filter((c) => c.day === day && c.x < m0).map((c) => c.v));
          const atr = dayV >= nylD ? atrAt(F4, m0 * 60) : null;
          if (atr != null) {
            const a = Math.floor((tradingDayStart(day) + 14 * 3600000) / 60000);   // 07:00 New York of the trading day
            let hi = -Infinity, lo = Infinity;
            for (let q = Math.max(a, PX.pb); q < m0 && q - PX.pb < PX.c.length; q++) { const i = q - PX.pb; if (Number.isNaN(PX.c[i])) continue; if (PX.h[i] > hi) hi = PX.h[i]; if (PX.l[i] < lo) lo = PX.l[i]; }
            const dist = dir === -1 ? ep - lo : hi - ep, ci = m0 - 1 - PX.pb, c = ci >= 0 && ci < PX.c.length ? PX.c[ci] : NaN;
            if (Number.isFinite(dist) && dist >= K * atr && Number.isFinite(c)) {
              const os = open.filter((o) => o.dir === dir && o.m < m0 && o.xm >= m0);
              const ov = sum(os.map((o) => { const b = o.t1m != null && o.t1m <= m0 - 1 ? o.p : 0; return o.lot * (100 * dir * (b * (o.t1px - o.e) + (1 - b) * (c - o.e)) - COST); }));
              if (os.length && ov < 0) { out.set(e, { on: false, k: K, day: Math.round(dayV * 100) / 100, dist: Math.round(dist * 100) / 100, atr: Math.round(atr * 100) / 100, open: Math.round(ov * 100) / 100, n: os.length }); continue; }
            }
          }
        }
        const lot = lotFull(r), xm = r.map != null ? Math.floor(exitMsOf(r) / 60000) : Infinity, u = usedOf(r);
        if (r.map != null) done.push({ day, x: xm, v: (r.map - COST) * lot });
        const t1 = r.xp?.t1;
        if (ep != null) open.push({ dir, m: m0, xm, e: ep, lot, t1m: t1?.hit && t1.t && t1.px != null ? Math.floor(Date.parse(t1.t) / 60000) : null, t1px: t1?.px ?? ep, p: u.startsWith("Strike") ? 1 : u === "Guard" ? 0.3 : 0.5 });
      }
      return out;
    };
    const nylMain = nylPass(nylK), nylPaper = NYL_KS.map((k) => [k, k === nylK ? nylMain : nylPass(k)] as const);
    for (const e of rows) { atR(e.row);
      const ps = nylPaper.filter(([, m]) => m.has(e)).map(([k]) => k), tag = nylMain.get(e);
      if (ps.length) e.row = { ...e.row, nylP: ps };
      if (!tag) continue;
      e.row = nyl ? { ...e.row, nyl: { ...tag, on: true }, rl: { ...e.row.rl!, marks: [...e.row.rl!.marks, "New York lock"], inR: false, inS: false, lh: false } } : { ...e.row, nyl: tag };
    }
    // N1 New York lock: no new entry 08:00-17:00 New York while the trading day's closed Golden Map profit (lot used, after cost, the
    // trades taken that day and closed by the entry minute) is $100,000 or more at the full lot (= $10,000 at the base lot 0.1)
    // Give-back lock (18 Dec), counted the same way: the day's closed result and its high (from 0) by the entry minute; high
    // minus result $30,000 or more at the full lot (= $3,000 at the base lot 0.1) = no new entry until the next trading day (the lock stays for the rest of the day)
    const closed = new Map<string, { e: number; v: number }[]>(), gbDay = new Set<string>();
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (!x.inR) continue;
      const t = T0(r), day = tradingDayOf(t), ny = nyMinuteOfDay(t), list = closed.get(day) ?? [];
      const done = list.filter((c) => c.e <= t).sort((a, b) => a.e - b.e);
      if (ny >= 480 && ny < 1020 && sum(done.map((c) => c.v)) >= 100000) {
        if (n1) { e.row = { ...r, n1: "hit", rl: { ...x, marks: [...x.marks, "N1 New York lock"], inR: false, inS: false, lh: false } }; continue; }
        e.row = { ...r, n1: "would" };
      }
      if (!gbDay.has(day)) { let cum = 0, hi = 0; for (const c of done) { cum += c.v; if (cum > hi) hi = cum; } if (hi - cum >= 30000) gbDay.add(day); }
      if (gbDay.has(day)) {
        if (gbl) { e.row = { ...e.row, gb: "hit", rl: { ...e.row.rl!, marks: [...x.marks, "Give-back lock"], inR: false, inS: false, lh: false } }; continue; }
        e.row = { ...e.row, gb: "would" };
      }
      if (r.map != null) { list.push({ e: exitMsOf(r), v: (r.map - COST) * lotFull(e.row) }); closed.set(day, list); }
    }
    // 24 Dec (team, message 1) Quiet Tide, checked after every other gate and switch, just before the Side stop: a new trade with
    // the H1 ADX of its row (the dot's) under 20 and tide 0 or 1 at its entry is not taken while at least one taken trade of the other
    // side is open (entered in an earlier minute, Golden Map exit later than this entry minute; a trade it did not take is not open).
    // 24 Dec (team, Part 3 B) Side stop, checked last: each trading day and side, the closed Golden Map results (after cost, at the lot
    // used, with the hour lots when on) of that side's taken trades entered that trading day, each from its Golden Map exit minute;
    // at -SIDE_STOP_USD or lower a new trade on that side is not taken, nor any later one on that side that day (paper when off).
    // One walk in time for both (each reads only the trades before it); once as set (qt) and once with Quiet Tide on (paper)
    // 28 Dec note, part 2f: on a day the quarter switch is on, the money of a quarter counts from the minute the quarter closes, on
    // the trading day it closes; the rest of its trade counts at the trade's own exit
    const before = rows.map((e) => e.row);
    const gates = (Q: Map<Built, QTag> | null) => {
    const qtIn = (r: Row) => { const a = r.h1s?.adx, n = r.f4?.tide?.n; return a != null && a < 20 && (n === 0 || n === 1); };
    const qsWalk = (qtOn: boolean | null) => {
      const qS = new Set<Built>(), rS = new Set<Built>(), sS = new Set<Built>(), ssDone = new Map<string, { e: number; v: number }[]>(), ssOut = new Set<string>();
      const open: { dir: number; m: number; xm: number }[] = [];
      for (const e of rows) { atR(e.row);
        const r = e.row, x = r.rl!; if (!x.inR) continue;
        const t = T0(r), m0 = Math.floor(t / 60000), dir = dirOf(r);
        if ((qtOn ?? qt) && qtIn(r) && open.some((o) => o.dir === -dir && o.m < m0 && o.xm > m0)) { qS.add(e); continue; }
        // 30 Dec (team) Wait for the retracement (retrace.ts): after every other rule, before the Side stop; a trade it leaves out
        // counts neither for the Side stop nor as an open one
        // (31 Dec: without its point 3 from RW31_LIVE on; a what-if for every trade reads the form of now for every minute)
        if (retraceAt(data.four?.rw, t, dir, !tl?.rw) === true) { rS.add(e); if (rw) continue; }
        const k = `${tradingDayOf(t)}|${dir}`, list = ssDone.get(k) ?? [];
        if (!ssOut.has(k) && sum(list.filter((c) => c.e <= t).map((c) => c.v)) <= -SIDE_STOP_USD) ssOut.add(k);
        if (ssOut.has(k)) { sS.add(e); if (ss) continue; }
        const q = Q?.get(e), qa = q ? qAt(q, num(r.entry)!, dir, lotPage(r)) : null;
        if (r.map != null) { list.push({ e: exitMsOf(r), v: (r.map - COST) * lotPage(r) + (qa?.rest ?? 0) }); ssDone.set(k, list); }
        if (q && qa?.made != null) { const k2 = `${q.day}|${dir}`, l2 = ssDone.get(k2) ?? []; l2.push({ e: q.m * 60000, v: qa.made }); ssDone.set(k2, l2); }
        open.push({ dir, m: m0, xm: r.map != null ? Math.floor(exitMsOf(r) / 60000) : Infinity });
      }
      return { qS, rS, sS };
    };
    const qsMain = qsWalk(null), qsQt = (qt && !tl?.qt) || !qtP ? qsMain : qsWalk(true);
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (!x.inR) continue;
      // qw = taken in the Quiet Tide world (Quiet Tide on, the Side stop as set), for the paper lines
      const qw = !qsQt.qS.has(e) && !(rw && qsQt.rS.has(e)) && !(ss && qsQt.sS.has(e));
      if (qsMain.qS.has(e)) { e.row = { ...r, qw, qtd: "hit", rl: { ...x, marks: [...x.marks, "Quiet Tide"], inR: false, inS: false, lh: false } }; continue; }
      if (qsMain.rS.has(e) && rw) { e.row = { ...r, qw, rwt: "hit", rl: { ...x, marks: [...x.marks, "Wait for the retracement"], inR: false, inS: false, lh: false } }; continue; }
      const old = retraceAt(data.four?.rw, T0(r), dirOf(r), !tl?.rw) === "old";
      const q0 = { ...r, qw, ...(qsMain.rS.has(e) ? { rwt: "would" as const } : old ? { rwt: "old" as const } : {}), ...(qsQt.qS.has(e) ? { qtd: "would" as const } : {}) };
      if (qsMain.sS.has(e)) e.row = ss ? { ...q0, ssd: "hit", rl: { ...x, marks: [...x.marks, "Side stop"], inR: false, inS: false, lh: false } } : { ...q0, ssd: "would" };
      else e.row = q0;
    }
    // ===== 23 Dec paper lines (the team's note): T2, RM, TG and the state of the day; last, on the trades every rule took =====
    // the daily label = quiet[day].t (EMA 20 against EMA 50 of the trading-day closes up to the evening before, /api/day-ranges)
    const labOf = (d: string) => { const t = quiet[d]?.t; return t == null ? null : t; };
    const wkd = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w >= 1 && w <= 5; };
    // TG's third reading: of the taken trades of the 3 trading days before, the part that reached the first target (Strike over 0)
    const skDay = new Map<string, { n: number; hit: number }>();
    for (const e of rows) { atR(e.row); const x = e.row.rl!; if (!x.inR || x.sk == null) continue; const d = tradingDayOf(T0(e.row)), o = skDay.get(d) ?? { n: 0, hit: 0 }; o.n++; if (x.sk > 0) o.hit++; skDay.set(d, o); }
    const dl = [...new Set([...rows.map((e) => tradingDayOf(T0(e.row))), tradingDayOf(Date.now())])].filter(wkd).sort();
    for (let d = dl[0]; d && d <= dl[dl.length - 1]; d = addDay(d, 1)) {
      if (!wkd(d)) continue;
      const prev: string[] = []; for (let q = addDay(d, -1), k = 0; prev.length < 3 && k < 12; q = addDay(q, -1), k++) if (wkd(q) && (quiet[q] || skDay.has(q))) prev.push(q);
      const agg = prev.reduce((a, q) => { const o = skDay.get(q); return o ? { n: a.n + o.n, hit: a.hit + o.hit } : a; }, { n: 0, hit: 0 });
      const lab = labOf(d), e = h4EmaAt(data.four, tradingDayStart(d)), h4 = e ? (e[0] > e[1] ? 1 : e[0] < e[1] ? -1 : 0) : null, pct = agg.n ? agg.hit / agg.n : null;
      const state: DayState | null = lab == null || h4 == null || lab === 0 || h4 === 0 ? null : lab > 0 ? (h4 > 0 ? "BULL" : "CORRECTION") : h4 < 0 ? "BEAR" : "REBOUND";
      ppDays[d] = { lab, e20: e ? Math.round(e[0] * 100) / 100 : null, e50: e ? Math.round(e[1] * 100) / 100 : null, h4, state, tg: { on: lab === -1 && h4 === 1 && pct != null && pct < 0.6, pct, n: agg.n, hit: agg.hit, days: prev } };
    }
    for (const e of rows) { atR(e.row);
      const r = e.row, x = r.rl!; if (!x.inR) continue;
      const day = tradingDayOf(T0(r)), L = labOf(day), dir = dirOf(r), n = r.f4?.tide?.n;
      const a2 = r.play === 3 && n === 2 && (L === 1 || L === -1) && L === -dir;
      const am = L === 1 && dir === -1 && (r.play === 0 || r.play === 3) && n != null && n <= 2;
      const ag = !!ppDays[day]?.tg.on;
      if (!a2 && !am && !ag) continue;
      const on: Rule[] = [...(a2 && t2 ? ["T2 against the daily trend at tide 2" as const] : []), ...(am && rm ? ["RM rising market" as const] : []), ...(ag && tg ? ["TG turn guard" as const] : [])];
      const pp = { t2: a2, rm: am, tg: ag };
      e.row = on.length ? { ...r, pp, rl: { ...x, marks: [...x.marks, ...on], inR: false, inS: false, lh: false } } : { ...r, pp };
    }
    };
    gates(null);
    lastGates = (Q) => { rows.forEach((e, i) => { e.row = before[i]; }); gates(Q); at(Infinity); };
  };
  const rowsBy0 = (i: number, pf: typeof pass): Row[] => i === 0 ? [...script.filter((z) => pf(z.touch, z.tf, z.side)).map(bounceRow), ...skipped.filter((z) => pf(z.touch, z.tf, z.side)).flatMap(bounceSkRow)]
    : i === 1 ? brk.filter((x) => pf(x.t, x.tf, x.side)).map(breakRow) : (i === 2 ? rr.rb : rr.rc).filter((x) => pf(x.trig, x.tf, x.side)).map((x) => rrRow(x, i));
  // a row with a quarter: its result with the quarter at the lot used (a trade the line does not place keeps none)
  const quarterRow = (r: Row): Row => { const kv = r.rl?.inR && r.map != null ? lp?.vals?.get(r.tk ?? r.key) : undefined; if (kv != null) return { ...r, q: undefined, map: kv + COST }; if (!r.q) return r; if (!r.rl?.inR) return { ...r, q: undefined }; const e = num(r.entry), l = lotOf(r); return r.map == null || e == null || !(l > 0) ? r : { ...r, map0: r.map, map: r.map + qAdd(r.q, e, r.side.toLowerCase() === "buy" ? 1 : -1, l) / l }; };
  const rowsBy = (i: number, pf: typeof pass): Row[] => rowsAll(i).filter((e) => pf(e.t, e.tf, e.side)).map((e) => quarterRow(planRow(e.row)));
  // 28 Dec note, part 2: HOLD A QUARTER on the page's taken trades (every play, chart and side, whatever the filters show), at the
  // page's lots, the open trades with their open profit. A quarter changes no entry but through the Side stop of a day the switch is
  // on: the last gates are worked out again until the same trades are taken
  const quarterPass = (z: QZ) => labCached(data, `quarter|${v1}|${swOn}|${c1On}|${fourKey}|${newKey}`, (): { now: QNow | null; tops: Record<string, number>; guards: { day: string; m: number; px: number; n: number; lots: number }[] } => {
    const B = [0, 1, 2, 3].flatMap((k) => rowsAll(k)), form = z.form(tradingDayOf(Date.now())) ?? { k: "on", label: "", clock: "6h" as const, g: true, h: true };
    let out: ReturnType<typeof quarterRun> = null, tags = new Map<Built, QTag>(), sig = "";
    for (let k = 0; k < 6; k++) {
      afBase = B.map((e) => e.row);
      const T: STrade[] = [], by = new Map<string, Built>();
      for (const e of B) {
        const r = e.row; if (!r.rl?.inR) continue;
        const run = r.rl.pl == null || r.map == null, lot = lotNew(r), t = run ? ptOf({ ...r, rl: { ...r.rl, pl: 0 } } as Row, lot, 0) : ptOf(r, lot); if (!t) continue;
        by.set(`${t.key}|${t.s0}`, e);
        const [w] = withT1([{ ...t, lotS: lot, v: t.v1 * lot, capped: false, cut: false }], data.four);
        // still open: past its first target the part banked there has left (Strike: the whole trade, on the 1-minute candles)
        if (run && w.t1m != null && w.t1p != null && w.bk != null) { if (w.bk === 1) { const v1 = (w.t1p - w.e) * w.dir * 100 - COST; T.push({ ...w, x: w.t1m, v1, v: v1 * lot }); continue; } w.p = { m: w.t1m, f: w.bk, px: w.t1p }; }
        T.push(run ? { ...w, run: true } : w);
      }
      out = quarterRun(T, data.four, data.d1, boOpen().map(([m, x, s]) => ({ t: m * 60, x: x === Infinity ? null : x * 60, s })), form, () => true, { formAt: z.form, tops: z.tops });
      tags = new Map((out?.Q ?? []).flatMap((q: Quarter) => { const e = by.get(`${q.key}|${q.s0}`); return e ? [[e, qTagOf(q)] as const] : []; }));
      const live = new Map([...tags].filter(([, q]) => z.live(tradingDayOf(q.t1 * 60000)))), s = [...live].map(([e, q]) => `${e.row.key}${q.m}${q.px}`).join();
      if (!(ss || tl?.ss) || !lastGates || s === sig) break;
      sig = s; lastGates(live);
    }
    for (const [e, q] of tags) e.row = { ...e.row, q };
    return { now: out?.now ?? null, tops: out?.tops ?? {}, guards: (out?.guards ?? []).map((g) => ({ day: g.day, m: g.m, px: g.px, n: g.n, lots: g.lots })) };
  });
  const quarter = qz ? quarterPass(qz) : null;
  // (kept from an earlier run: the Afternoon lots of the rows' quarters need the taken rows too)
  if (qz && !afBase) afBase = [0, 1, 2, 3].flatMap((k) => rowsAll(k)).map((e) => e.row);
  const scriptRows = (i: number): Row[] => rowsBy(i, pass);
  // 17 Dec account planner: the whole record (from 26 Oct; the chart / session / side filters, not the period)
  const REC0 = tradingDayStart("2026-10-26");
  const passRec = (iso: string, rowTf: string, rowSide: string) => { const ms = Date.parse(iso); return Number.isFinite(ms) && ms >= REC0 && (tf.length === 0 || tf.includes(rowTf)) && (session === "all" || sessionOf(iso) === session) && (side === "all" || rowSide.toLowerCase() === side); };
  const recRows = () => (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap((i) => rowsBy(i, passRec));
  // demo trades: ea_key "<login>_<magic>_<M5>_<zone id>_<setup>" -> strategy, chart and zone (to show them next to the script row)
  const demoInfo = (t: Live) => { const p = t.eaKey.split("_"); const play = MAGIC_PLAY[p[1] ?? ""] ?? (t.play ? PLAYS.indexOf(t.play) : -1); return { play, tf: demoTf(p[2] ?? t.tf), zid: p[3] ?? "" }; };
  const demoBy = new Map<string, Live[]>();
  for (const t of live) { const d = demoInfo(t); const k = `${d.play}|${d.tf}|${d.zid}`; demoBy.set(k, [...(demoBy.get(k) ?? []), t]); }
  const demoOf = (r: Row) => demoBy.get(`${r.play}|${r.tf}|${r.zid}`) ?? [];
  const demoRows = (i: number): Row[] => lShown.filter((t) => demoInfo(t).play === i).map((t) => ({ ...BLANK, key: t.id, play: i, tf: demoInfo(t).tf, side: t.side, t: t.created || t.date, res: t.result === "open" ? "open" : resOf(t.usd), usd: t.usd, entry: t.entry, stop: "",
    ...(isSwap(t) && !t.golden[5] ? { res: "notraded" } : {}),
    exit: (i === 0 ? t.golden[5] : t.golden.length === BREAK_OLD.length ? t.golden[9] : t.golden[11]) ?? t.result, other: [["Pips", t.pips]], move: "", tps: [],
    levels: [["Entry", t.entry, true]], exitSub: [t.bot, ...(isSwap(t) ? [`REOPEN SWAP · ${t.golden[30] || ""}`] : [])], details: GOLDEN_COLS[PLAYS[i]].map((c, k) => (t.golden[k] ? `${c}: ${TIME_COLS.has(c) ? unixUtc(t.golden[k]) : t.golden[k]}` : "")).filter(Boolean), zid: demoInfo(t).zid }));
  const rowsOf = (i: number) => (demo ? demoRows(i) : scriptRows(i));
  const statOf = (rows: Row[]) => {
    const traded = rows.filter((r) => r.res !== "notraded"), closed = traded.filter((r) => r.res !== "open");
    const wins = closed.filter((r) => r.res === "win").length;
    return { n: rows.length, traded: traded.length, closed: closed.length, wins, be: closed.filter((r) => r.res === "be").length, losses: closed.filter((r) => r.res === "loss").length,
      skipped: rows.length - traded.length, open: traded.length - closed.length, usd: sum(closed.map((r) => r.usd)),
      strike: sum(closed.map((r) => r.strike)), split: sum(closed.map((r) => r.split)), hasTargets: closed.some((r) => r.strike != null || r.split != null),
      ...(() => { const g = closed.filter((r) => r.guard != null); return { gN: g.length, guard: sum(g.map((r) => r.guard ?? null)), gRun: sum(g.map((r) => r.usd)) }; })() };
  };
  // ===== 24 Dec (team, message 1): Quiet Tide and Second chance on paper =====
  // world "act" = the page as set; world "qt" = Quiet Tide on (the Side stop worked out again on the trades it leaves, Row.qw)
  const qtTaken = (r: Row, w: "act" | "qt") => !r.sch2 && !!r.rl && r.rl.pl != null && r.map != null && (w === "act" ? r.rl.inR : r.qw === true);
  const dirR = (r: Row) => (r.side.toLowerCase() === "buy" ? 1 : -1), r2 = (v: number) => Math.round(v * 100) / 100;
  const mvOf = (r: Row) => (r.map! - COST) * lotOf(r);
  // the Side stop's own sum of a world: each trading day and side, the closed results (lot used, after cost) from their exit minute
  const ssOf = (w: "act" | "qt", rows: Row[]) => {
    const m = new Map<string, { e: number; v: number }[]>();
    for (const r of rows) { if (!qtTaken(r, w)) continue; const k = `${tradingDayOf(T0(r))}|${dirR(r)}`, l = m.get(k) ?? []; l.push({ e: exitMsOf(r), v: (r.map! - COST) * lotPage(r) }); m.set(k, l); }
    return m;
  };
  type ScRow = { key: string; play: number; tf: string; side: string; lot: number; lot1: number; entry: number; t1st: string; exit1: string; v1: number;
    stop: number; target: number; t: string; t1: string; exitT: string; exitPx: number; why: string; v: number; day: string; pts: number; open: boolean };
  // a second entry: from the minute after the first trade's exit minute, the first 1-minute candle whose low to high holds the old
  // entry price, the same trading day, before 16:30 New York, not in the window of an on Fed switch; in at the old entry price;
  // stop = the worst price from the first entry minute to the minute before (buy: the lowest low, sell: the highest high) 0.10
  // further away, on touch; the first trade's first target: half out there, the stop of the rest to the entry from the next minute;
  // the rest out at 16:45 New York (the open of that minute); inside a minute the stop first; $17 a lot
  const scOf = (r: Row, half: boolean, ssM: Map<string, { e: number; v: number }[]> | null, live = false): ScRow | null => {
    const e = num(r.entry), dir = dirR(r), tg = r.xp?.t1?.px ?? null;
    if (!PX || e == null || tg == null) return null;
    const m1 = Math.floor(T0(r) / 60000), xm = Math.floor(exitMsOf(r) / 60000), day = tradingDayOf(T0(r));
    // before 16:30 New York (15 minutes before the day's exit; on an early close day 15 minutes before its cut)
    const dEnd = Math.floor(dayCutMs(day) / 60000), last2 = dEnd - 15;
    if (m1 < PX.pb) return null;
    let worst = dir === 1 ? Infinity : -Infinity, m2 = -1;
    const at = (q: number) => q - PX.pb;
    for (let q = m1; q <= xm && at(q) < PX.c.length; q++) { const i = at(q); if (Number.isNaN(PX.c[i])) continue; worst = dir === 1 ? Math.min(worst, PX.l[i]) : Math.max(worst, PX.h[i]); }
    for (let q = xm + 1; q < last2; q++) {
      const i = at(q); if (i >= PX.c.length) return null;
      if (Number.isNaN(PX.c[i])) continue;
      if (PX.l[i] <= e && PX.h[i] >= e) { m2 = q; break; }
      worst = dir === 1 ? Math.min(worst, PX.l[i]) : Math.max(worst, PX.h[i]);
    }
    if (m2 < 0 || !Number.isFinite(worst)) return null;
    const fw = fedSwitchAt(m2 * 60000); if ((fw === "Fed day New York" && s5a) || (fw === "Day after Fed" && s5b)) return null;
    if (ssM) { const l = ssM.get(`${day}|${dir}`) ?? []; if (sum(l.filter((c) => c.e < m2 * 60000).map((c) => c.v)) <= -SIDE_STOP_USD) return null; }
    const lot1 = lotOf(r), lot = half ? Math.max(0.01, Math.round((lot1 / 2) * 100) / 100) : lot1;   // half, to the nearest 0.01 (0.145 = 0.14 as a binary number), at least 0.01
    const stop = Math.round((worst - dir * 0.1) * 1000) / 1000;
    let open = false, sl = stop, banked = false, t1m = -1, last = NaN, xq = dEnd, xp = NaN, why = "16:45 New York";
    for (let q = m2 + 1; q < dEnd; q++) {
      const i = at(q); if (i >= PX.c.length) { if (!live) return null; open = true; break; }    // still running on the newest candle (live: open)
      const c = PX.c[i]; if (Number.isNaN(c)) continue;
      if (banked && q > t1m) sl = e;
      if (dir === 1 ? PX.l[i] <= sl : PX.h[i] >= sl) { xq = q; xp = sl; why = banked ? "the rest at the entry" : "stop"; break; }
      if (!banked && (dir === 1 ? PX.h[i] >= tg : PX.l[i] <= tg)) { banked = true; t1m = q; }
      last = c;
    }
    if (Number.isNaN(xp)) { if (!Number.isFinite(last)) { if (!open) return null; last = e; } xp = last; }
    const part = banked ? 0.5 : 1, pts = 100 * dir * ((banked ? 0.5 * (tg - e) : 0) + part * (xp - e)), v = lot * (pts - COST);
    return { key: r.tk ?? r.key, play: r.play, tf: r.tf, side: r.side, lot, lot1, entry: e, t1st: r.rl!.t0, exit1: new Date(exitMsOf(r)).toISOString(), v1: r2(mvOf(r)),
      stop, target: tg, t: new Date(m2 * 60000).toISOString(), t1: t1m >= 0 ? new Date(t1m * 60000).toISOString() : "", exitT: open ? "" : new Date(xq * 60000).toISOString(), exitPx: Math.round(xp * 1000) / 1000, why: open ? "open" : why, v: r2(v), day, pts, open };
  };
  // which trades: taken in the world, H1 ADX under 20 at the entry, Golden Map before cost under 0, left before its first target
  const scList = (w: "act" | "qt", half: boolean, obey: boolean, rows: Row[], live = false) => {
    const ssM = obey ? ssOf(w, rows) : null, out: ScRow[] = [];
    for (const r of rows) {
      if (!qtTaken(r, w)) continue;
      const a = r.h1s?.adx; if (a == null || !(a < 20) || !(r.map! < 0)) continue;
      const t1 = r.xp?.t1; if (t1?.hit && (!t1.t || Date.parse(t1.t) <= exitMsOf(r))) continue;
      const x = scOf(r, half, ssM, live); if (x) out.push(x);
    }
    return out.sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  };
  // 24 Dec (team, message 1) Second chance ON: each second entry on the page's taken trades (Quiet Tide first when on) is a taken row
  // of its own (key + "|SC", marked "Second chance"): the first trade's play, chart and side, in at the old entry at the second entry
  // minute, its own stop and the first trade's first target, the lot chosen (Row.sch2), its exit and result; one still running is open.
  // It is not counted in the Side stop or as an open trade for Quiet Tide (both worked out before), and gets no second entry itself.
  const scRowOf = (rows: Row[]) => {
    const byK = new Map(rows.map((r) => [r.tk ?? r.key, r] as const));
    return (x: ScRow): Row | null => {
      const r = byK.get(x.key); if (!r?.rl) return null;
      const per = x.open ? null : Math.round((x.pts) * 1000) / 1000;
      const res: Res = per == null ? "open" : per > 0.5 ? "win" : per < -0.5 ? "loss" : "be";
      const b: Row = { ...r };
      for (const k of ["t4", "n1", "q1", "sc", "bt", "rt", "rtc", "a1", "a1b", "md", "nyl", "nylP", "ssd", "qtd", "qw", "w", "gb", "nyr", "ec", "ecWas", "mo", "pp", "gdx", "spx", "es", "na", "q1", "zl"] as const) delete b[k];
      return { ...b, key: `${r.key}|SC`, tk: `${x.key}|SC`, t: x.t, entry: String(x.entry), stop: String(x.stop), exit: x.open ? "" : `Second chance: ${x.why}`, exitSub: [],
        usd: per, res, sel: per, selHow: "Second chance", map: per, mapHow: "Second chance", strike: null, split: null, guard: null, swTag: "Second chance", mo: x.open,
        rl: { ...r.rl, t0: x.t, pl: per, inR: true, raw: false, marks: [], sk: null, sp: null, gd: null },
        mx: x.open ? undefined : { t: x.exitT, px: x.exitPx, used: "Second chance" }, xp: { t1: { px: x.target, t: x.t1, hit: !!x.t1 } },
        times: [["Second entry", x.t], ["First trade in", x.t1st], ["First trade out", x.exit1], ...(x.t1 ? [["First target", x.t1] as [string, string]] : []), ...(x.exitT ? [["Exit", x.exitT] as [string, string]] : [])],
        details: [`Second chance of ${x.key}: first trade in ${x.t1st}, out ${x.exit1}, ${x.v1} at ${x.lot1} lot; in again ${x.t} at ${x.entry}, stop ${x.stop}, first target ${x.target}${x.open ? ", open" : `, out ${x.exitT} at ${x.exitPx} (${x.why}), ${x.v}`}`, ...r.details],
        sch2: { from: x.key, lot: x.lot, t1st: x.t1st, exit1: x.exit1, v1: x.v1, why: x.why, open: x.open } };
    };
  };
  const all0 = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(rowsOf);
  afBase = all0;
  const scBook = schOn ? scList("act", schH, schO, all0, true).map(scRowOf(all0)).filter((r): r is Row => r != null) : [];
  const all = (scBook.length ? [...all0, ...scBook] : all0).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  // "skip" = every row the rules do not take (the gate / rule skips, the same rows as the "Not traded (skips)" card)
  // "notraded" (Miss trade) = the misses only; "skip" = the gate / rule skips (every row the rules do not take, misses left out)
  const resOk = (r: Row) => res === "all" || (res === "skip" ? !!r.rl && !r.rl.inR && !r.ms : res === "notraded" ? !!r.ms || (r.res === "notraded" && !r.rl) : r.res === res);
  const shown = all.filter(resOk);
  // the first and last trade in the selection (all = newest first), for the period line under the time filter
  const span = { first: all.length ? all[all.length - 1].t : "", last: all.length ? all[0].t : "", n: all.length };
  const st = statOf(all);
  // 11 Dec: the script WITH the rules (what the demo script takes) and WITHOUT them (what it really traded), 1 lot
  const ruleStat = (rows: Row[]) => {
    const pl = (r: Row) => r.rl?.pl ?? 0, w = rows.filter((r) => r.rl?.inR && r.rl.pl != null), raw = rows.filter((r) => r.rl?.raw && r.rl.pl != null);
    return { n: w.length, wins: w.filter((r) => pl(r) > 0.5).length, be: w.filter((r) => Math.abs(pl(r)) <= 0.5).length, losses: w.filter((r) => pl(r) < -0.5).length,
      // trades taken with the rules that are still open (opened, no result yet), by play
      ...(() => { const o = rows.filter((r) => r.rl?.inR && r.rl.pl == null); return { openN: o.length, openBy: [0, 1, 2, 3].map((i) => o.filter((r) => r.play === i).length) }; })(),
      usd: ONE * sum(w.map(pl)), cost: ONE * (sum(w.map(pl)) - COST * w.length), notTaken: rows.filter((r) => r.rl && !r.rl.inR).length, missN: rows.filter((r) => r.ms).length,
      // the skips (gate / rules; a miss is not a skip) and their paper results at 1 lot (a skip still running has none yet)
      ...(() => { const k = rows.filter((r) => r.rl && !r.rl.inR && !r.ms), s = k.filter((r) => r.rl!.pl != null); return { skipN: k.length, skipPaperN: s.length, skipPaper: ONE * sum(s.map(pl)) }; })(),
      // 17 Dec (data fixes item 4): the skips on the Golden Map paper result, 1 lot, after the $17 cost: would have won /
      // lost and the difference; no result yet = paper trade still open (today's trading day: the script sends the paper result
      // when it closes) or no result with its reason
      ...(() => {
        const k = rows.filter((r) => r.rl && !r.rl.inR && !r.ms), v = (r: Row) => ONE * (r.map! - COST);
        const m = k.filter((r) => r.map != null), won = m.filter((r) => v(r) > 0), lost = m.filter((r) => v(r) <= 0), none = k.filter((r) => r.map == null);
        const open = none.filter((r) => tradingDayOf(Date.parse(r.rl!.t0 || r.t)) >= tdNow), why = new Map<string, number>();
        for (const r of none) if (!open.includes(r)) { const w = String(r.exit || "no reason").replace(/ \((?:paper|if taken).*$/, "").replace(/ ADX.*$/, "").replace(/[0-9]{1,2}-[0-9]{2} [0-9:]{5}/, "").trim() || "no reason"; why.set(w, (why.get(w) ?? 0) + 1); }
        return { skMapN: m.length, skWonN: won.length, skWon: sum(won.map(v)), skLostN: lost.length, skLost: sum(lost.map(v)), skOpenN: open.length, skNoRes: [...why.entries()].sort((a, b) => b[1] - a[1]) };
      })(),
      rawN: raw.length, rawUsd: ONE * sum(raw.map(pl)), rawCost: ONE * (sum(raw.map(pl)) - COST * raw.length),
      // 12 Dec K1 / K2: the result at the lot used (1, 1.5 or 2; cost $17 a lot)
      lotUsd: sum(w.map((r) => pl(r) * lotOf(r))), lotCost: sum(w.map((r) => (pl(r) - COST) * lotOf(r))),
      strike: ONE * sum(w.map((r) => r.rl!.sk)), split: ONE * sum(w.map(spAll)), hasTargets: w.some((r) => r.rl!.sk != null || spAll(r) != null),
      ...(() => { const g = w.filter((r) => r.rl!.gd != null); return { gN: g.length, guard: ONE * sum(g.map((r) => r.rl!.gd)), gRun: ONE * sum(g.map(pl)) }; })(),
      // the cards' main figure (17 Dec): each exit at the lot used, after the $17 cost a lot (rows that have that exit)
      ...(() => { const at = (f: (r: Row) => number | null | undefined) => sum(w.filter((r) => f(r) != null).map((r) => (f(r)! - COST) * lotOf(r)));
        return { strikeLotCost: at((r) => r.rl!.sk), splitLotCost: at(spAll), guardLotCost: at((r) => r.rl!.gd) }; })(),
      // 17 Dec (Golden Guard card): the Guard on every taken trade (the script's on Bounce M1-M6, else worked out on the
      // 1-minute candles), lot used after cost, 1 lot, as traded; gaMiss = taken trades without a Guard (first target minute or
      // the Run exit not known)
      ...(() => { const g = w.filter((r) => gdAll(r) != null), gr = raw.filter((r) => gdAll(r) != null);
        return { gaN: g.length, gaMiss: w.length - g.length, gaUsd: ONE * sum(g.map(gdAll)), gaLotCost: sum(g.map((r) => (gdAll(r)! - COST) * lotOf(r))), gaRun: ONE * sum(g.map(pl)), gaRawN: gr.length, gaRaw: ONE * sum(gr.map(gdAll)) }; })() };
  };
  // 15 Dec (display): the Golden Map card - trades taken with the rules that have a Golden Map result; 1 lot and the lot
  // used, before and after the $17 cost (a lot), with the Run on the same trades
  const mapStat = (rows: Row[]) => {
    const w = rows.filter((r) => r.rl?.inR && r.rl.pl != null && r.map != null), lot = lotOf;
    return { n: w.length, lots: sum(w.map((r) => lot(r))), wins: w.filter((r) => r.map! > 0.5).length, map: ONE * sum(w.map((r) => r.map!)), run: ONE * sum(w.map((r) => r.rl!.pl)), mapCost: ONE * sum(w.map((r) => r.map! - COST)), runCost: ONE * sum(w.map((r) => r.rl!.pl! - COST)),
      mapLot: sum(w.map((r) => r.map! * lot(r))), runLot: sum(w.map((r) => r.rl!.pl! * lot(r))), mapLotCost: sum(w.map((r) => (r.map! - COST) * lot(r))), runLotCost: sum(w.map((r) => (r.rl!.pl! - COST) * lot(r))) };
  };
  const stMap = mapStat(shown);
  // 17 Dec (data fixes item 8): worst drawdown, worst day, losing days and profit / worst drawdown, on the Golden Map after
  // the $17 cost, at the lots used and at 1 lot. The trades are added in the order they CLOSED on the Golden Map (its exit time;
  // else the script's exit time; a trade with no exit time at its day's 16:45 New York close). Worst day = the trading day (by
  // entry, to 17:00 New York) with the largest loss.
  type DD = { usd: number; peak: string; bottom: string };
  type DDStat = { n: number; lots: number; profit: number; profit1: number; dd: DD; dd1: DD; worstDay: { day: string; usd: number } | null; lowDay: { day: string; usd: number } | null; losingDays: number; days: number; ratio: number | null; ratio1: number | null; byDay: [string, number][] };
  const mapExitMs = rowMapExitMs;
  // 17 Dec (Golden Guard card, item 4): the same for each exit card, each exit at its own exit time (Run: the Run exit;
  // Strike: the first target minute; Split: its second half = the Run exit; Guard: the Guard's exit), else as the Golden Map
  type ExitK = "map" | "run" | "strike" | "split" | "guard";
  const exVal = (r: Row, k: ExitK): number | null | undefined => k === "map" ? r.map : k === "run" ? (r.er ? null : r.rl?.pl) : k === "strike" ? r.rl?.sk : k === "split" ? spAll(r) : gdAll(r);
  const exMs = (r: Row, k: ExitK) => {
    const t = k === "map" ? "" : k === "strike" ? r.xp?.strike?.t || r.xp?.t1?.t || "" : k === "guard" ? (r.rl?.gd != null ? r.xp?.guard?.t : r.gdx?.t) || "" : r.xp?.run?.t || "";
    const m = Date.parse(t); return Number.isFinite(m) ? m : mapExitMs(r);
  };
  const ddStat = (rows: Row[], k: ExitK = "map"): DDStat => {
    const w = rows.filter((r) => r.rl?.inR && r.rl.pl != null && exVal(r, k) != null).flatMap((r) => { const l = lotOf(r), a = { e: exMs(r, k), l, v: (exVal(r, k)! - COST) * l, v1: ONE * (exVal(r, k)! - COST), d: tradingDayOf(Date.parse(r.rl!.t0)), n: 1 };
      // a quarter's money on its own closing minute and trading day
      const made = k === "map" && r.q && r.map0 != null ? qAt(r.q, num(r.entry)!, r.side.toLowerCase() === "buy" ? 1 : -1, l).made : null;
      return made == null ? [a] : [{ ...a, v: a.v - made, v1: a.v1 - (ONE * made) / l }, { e: r.q!.m * 60000, l: 0, v: made, v1: (ONE * made) / l, d: r.q!.day, n: 0 }]; }).sort((a, b) => a.e - b.e);
    const fall = (k: "v" | "v1"): DD => {
      let cum = 0, pk = 0, pkT = w.length ? w[0].e : 0, best: DD = { usd: 0, peak: "", bottom: "" };
      for (const x of w) { cum += x[k]; if (cum > pk) { pk = cum; pkT = x.e; } if (cum - pk < best.usd) best = { usd: cum - pk, peak: new Date(pkT).toISOString(), bottom: new Date(x.e).toISOString() }; }
      return best;
    };
    const day = new Map<string, number>(); for (const x of w) day.set(x.d, (day.get(x.d) ?? 0) + x.v);
    const ds = [...day.entries()].sort((a, b) => a[1] - b[1]), profit = sum(w.map((x) => x.v)), profit1 = sum(w.map((x) => x.v1)), dd = fall("v"), dd1 = fall("v1");
    return { n: sum(w.map((x) => x.n)), lots: sum(w.map((x) => x.l)), profit, profit1, dd, dd1, worstDay: ds.length && ds[0][1] < 0 ? { day: ds[0][0], usd: ds[0][1] } : null,
      // 18 Dec reply, item 2b: the lowest day even when no day lost (the weekly tables show it for every week)
      lowDay: ds.length ? { day: ds[0][0], usd: ds[0][1] } : null, losingDays: ds.filter((x) => x[1] < 0).length, days: ds.length,
      ratio: dd.usd < 0 ? profit / -dd.usd : null, ratio1: dd1.usd < 0 ? profit1 / -dd1.usd : null, byDay: [...day.entries()] };
  };
  const stDD = ddStat(shown), exDD = { run: ddStat(shown, "run"), strike: ddStat(shown, "strike"), split: ddStat(shown, "split"), guard: ddStat(shown, "guard") };
  // the same by trading week (the weekly Golden Map table) and for all the rows of that table
  const ddAll = ddStat(all), ddWeeks = (() => {
    const m = new Map<string, Row[]>();
    for (const r of all) { if (!(r.rl?.inR && r.rl.pl != null && r.map != null)) continue; const w = tradingWeekOf(tradingDayOf(Date.parse(r.rl.t0))); m.set(w, [...(m.get(w) ?? []), r]); }
    return new Map([...m].map(([w, rs]) => [w, ddStat(rs)] as [string, DDStat]));
  })();
  // a chart cell / total: the script WITH the rules (the skips on), the demo account as traded
  const cellOf = (rows: Row[]) => { if (demo) return statOf(rows); const r = ruleStat(rows); return { ...r, closed: r.n, skipped: r.notTaken }; };
  const stR = ruleStat(all);
  // 18 Dec (open trades window, items 1-8): the trades taken with the rules that are still open, at the lot used (lot_final):
  // lots (buy / sell / net = sell - buy, by play); the risk at the stops, (stop - entry) x lot x 100 - $17 x lot: at the row's stop,
  // and "at least" with the M5-close stops of Rebound / Reclaim at entry -/+ $10 (their row stop is the zone stop; an M5 close can
  // end beyond it); the open P/L at the last 1-minute close (after the $17 cost); the best case at the first targets (a trade
  // already past its target at the price now); and today's open P/L minute by minute (trades open in that minute, at its close).
  // live = 1-minute candles newer than the stored ones (the page reads them every minute).
  const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };
  // endOf = the minute a trade the script closed leaves the window and today's line, Infinity = not yet (24 Dec: default its Golden
  // Map exit, open while that exit still runs (mo); the Golden Dashboard gives the exit chosen there). Before 24 Dec the script's close.
  const mapEndMin = (r: Row) => (r.mo ? Infinity : Math.floor(mapExitMs(r) / 60000));
  const book = (rows: Row[], live: LiveBar[] = [], lotFn: (r: Row) => number = lotOf, taken: (r: Row) => boolean = (r) => !!r.rl?.inR, endOf: (r: Row) => number = mapEndMin, withQ = true, keptOf: (r: Row) => Kept | undefined = () => undefined): OpenBook => {
    // (withQ false = an exit other than the Golden Map: it holds no quarter)
    const qOf = (r: Row) => (withQ ? r.q : undefined);
    const lv = PX ? live.filter((b) => b.m >= PX.pb + PX.c.length) : live;
    let pm = -1, px: number | null = null;
    if (PX) for (let i = PX.c.length - 1; i >= 0; i--) if (!Number.isNaN(PX.c[i])) { pm = PX.pb + i; px = PX.c[i]; break; }
    const lb = lv[lv.length - 1]; if (lb && lb.m > pm) { pm = lb.m; px = lb.c; }
    const z = (): BookSum => ({ t: 0, buy: 0, sell: 0, play: [0, 0, 0, 0, 0] });   // 24 Dec: play 4 = Golden Breakout
    const add = (a: BookSum, b: BookRow, v: number) => { a.t += v; if (b.dir === 1) a.buy += v; else a.sell += v; a.play[b.r.play] += v; };
    const lots = z(), lotsAll = z(), banked = z(), risk = z(), riskMin = z(), pl = z(), tgt = z();
    let m5n = 0, noStop = 0, noTgt = 0, hitN = 0;
    // open now: no result from the script yet, or its exit (endOf) after the newest minute with a price. 29 Dec: an exit on a candle's
    // close carries the minute after it (pm + 1) and is known with that candle: out at once (it stood open and closed for one minute)
    const isOpen = (r: Row) => r.rl!.pl == null || (pm > 0 ? endOf(r) > pm + 1 : endOf(r) === Infinity);
    const op = rows.filter((r) => r.rl && taken(r) && isOpen(r)).sort((a, b) => Date.parse(b.rl!.t0) - Date.parse(a.rl!.t0));
    // 28 Dec note, part 2: the quarter still held at the newest price (a newer live minute can have taken it to its stop, the entry)
    const qHeld = (r: Row) => { const q = qOf(r); if (!q || (q.why !== "open" && q.m <= pm + 1)) return false; const e = num(r.entry)!, buy = r.side.toLowerCase() === "buy"; return !lv.some((b) => b.m > q.t1 && (buy ? b.l <= e : b.h >= e)); };
    // 2 Jan 2027: a part kept over 16:45 (a newer live minute can have taken it to its stop)
    const kHeld = (r: Row) => { const k = keptOf(r); return k?.open ? keptNow(k, r.side.toLowerCase() === "buy" ? 1 : -1, lv) : null; };
    const outRest = op.map((r): BookRow => {
      const q0 = qOf(r) ? qAt(r.q!, num(r.entry)!, r.side.toLowerCase() === "buy" ? 1 : -1, lotFn(r)) : null, held = q0 != null && qHeld(r), whole = lotFn(r);
      const lot = held ? whole - q0!.l : whole, e = num(r.entry), dir = r.side.toLowerCase() === "buy" ? 1 : -1, stop = leadNum(r.stop);
      const m5 = /M5 close/.test(r.stop) || r.exit === "M5 close 100p stop" || r.exitSub.includes("Stop: 100p on M5 close (M1-M6)");
      // 22 Dec note 1: a Rebound under the two-close stop (on) risks the emergency distance
      const rtcStop = r.rtc?.on && e != null ? e - dir * r.rtc.ed : null;
      const stopMin = rtcStop != null ? rtcStop : r.es != null && e != null ? e - dir * r.es : (r.play === 2 || r.play === 3) && m5 && e != null ? e - dir * 10 : stop;
      // 24 Dec (team, message 2, point 2): a Rebound on the 3-zone target runs with the whole lot to entry + 3 x the stop distance
      const k3 = r.mx?.used === "Rebound 3-zone target" || (r.play === 2 && !!r.a1?.on), s0 = Math.floor(Date.parse(r.rl!.t0) / 60000);
      const t1 = k3 ? (e != null && stop != null ? Math.round((e + dir * 3 * Math.abs(e - stop)) * 1000) / 1000 : null) : r.xp?.t1?.px ?? null;
      let hit = !k3 && !!r.xp?.t1?.hit, hitT = k3 ? "" : r.xp?.t1?.t ?? "";
      if (qOf(r) && !hit) { hit = true; hitT = new Date(r.q!.t1 * 60000).toISOString(); }
      if (!hit && t1 != null && lv.length) { const m = firstReach(s0, dir, t1, lv); if (m != null) { hit = true; hitT = new Date(m * 60000).toISOString(); } }
      // the part out at the first target (Golden Map exit Run / Split 1/2, Guard 30 %), banked once the target is hit
      const u = k3 ? "Rebound 3-zone target" : usedOf(r), f0 = hit && t1 != null && e != null ? (u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0) : 0;
      // (with a quarter held: the part of the lot without it; a quarter that has closed: its result in the banked part)
      // 30 Dec: that part in whole 0.01 lots, as the accounts in MT5 close it (mtPart)
      const out1 = f0 ? Math.max(0, mtPart(whole, f0) - (q0?.l ?? 0)) : 0, f = !f0 ? 0 : held ? out1 / lot : mtPart(whole, f0) / whole;
      const banked = f0 && e != null ? (t1! - e) * dir * out1 * 100 + (q0 && !held ? (q0.made ?? 0) + COST * q0.l : 0) : 0, openLot = Math.round(lot * (1 - f) * 1e6) / 1e6;
      // 24 Dec (team, message 2, point 1): past the first target the rest has the stop its Golden Map exit works with then: the runner
      // stop at the entry (Bounce: entry + $1), in place of the old stop $20 away
      const rs = f0 > 0 && e != null ? Math.round((r.play === 0 && !r.sch2 ? e + dir * 1 : e) * 1000) / 1000 : null;
      // the trade at a price: the part banked + the open part at that price - the cost of the whole lot
      const c = (x: number) => (e == null ? null : banked + (x - e) * dir * openLot * 100 - COST * lot);
      const tx = t1 == null ? px : px != null && (px - t1) * dir > 0 ? px : t1;
      const plGross = px == null || e == null ? null : (px - e) * dir * openLot * 100;
      return { r, lot, base: lotBase(r), e, dir, stop: rs ?? r.ls ?? rtcStop ?? stop, stopMin: rs ?? r.ls ?? stopMin, m5: rs != null || r.ls != null ? false : m5, pl: plGross == null ? null : plGross - COST * lot, tgt: tx == null ? null : c(tx), t1, hit, hitT, f, banked, openLot, plGross, ...(held ? { whole } : {}) };
    }).map((b) => { const k = kHeld(b.r); return k ? { ...b, stop: k.stop, stopMin: k.stop, m5: false, t1: null, tgt: b.pl == null ? null : b.banked + b.pl } : b; });   // (kept, and its own result has not come yet)
    // the quarters still held: stop at the entry, no target
    const out = [...outRest, ...rows.filter((r) => r.rl && taken(r) && qHeld(r)).map((r): BookRow => {
      const whole = lotFn(r), e = num(r.entry)!, dir = r.side.toLowerCase() === "buy" ? 1 : -1, l = qAt(r.q!, e, dir, whole).l, plGross = px == null ? null : (px - e) * dir * l * 100, pl = plGross == null ? null : plGross - COST * l;
      return { r, lot: l, base: lotBase(r), e, dir, stop: e, stopMin: e, m5: false, pl, tgt: pl, t1: null, hit: true, hitT: new Date(r.q!.t1 * 60000).toISOString(), f: 0, banked: 0, openLot: l, plGross, q: true, whole };
    })];
    for (const r of rows) if (r.rl && taken(r) && !isOpen(r)) {
      const k = kHeld(r); if (!k) continue;
      const whole = lotFn(r), dir = r.side.toLowerCase() === "buy" ? 1 : -1, l = keptLot(k, whole), pl = px == null ? null : (px - k.p0) * dir * l * 100;
      out.push({ r, lot: l, base: lotBase(r), e: k.p0, dir, stop: k.stop, stopMin: k.stop, m5: false, pl, tgt: pl, t1: null, hit: true, hitT: new Date(k.from * 60000).toISOString(), f: 0, banked: 0, openLot: l, plGross: pl, kp: k, whole });
    }
    for (const b of out) {
      add(lots, b, b.openLot); if (!b.kp) add(lotsAll, b, b.lot); add(banked, b, b.banked); if (b.m5) m5n++; if (b.hit) hitN++; if (b.t1 == null && !b.q && !b.kp) noTgt++;
      // at the stops: the part banked stays; the open part at the stop; the cost of the whole lot
      if (b.e == null || b.stop == null) noStop++; else { const c = b.kp ? 0 : COST * b.lot; add(risk, b, b.banked + (b.stop - b.e) * b.dir * b.openLot * 100 - c); add(riskMin, b, b.banked + (b.stopMin! - b.e) * b.dir * b.openLot * 100 - c); }
      if (b.pl != null) add(pl, b, b.pl); if (b.tgt != null) add(tgt, b, b.tgt);
    }
    // today's line: from the start of the trading day (17:00 New York) to the last minute with a price
    const line: BookPt[] = [];
    if (pm > 0) {
      const d0 = Math.floor(tradingDayStart(tradingDayOf(pm * 60000)) / 60000);
      const lvAt = new Map(lv.map((b) => [b.m, b.c]));
      // a part banked at the first target leaves the open line at that minute (the still-open trades: as in the book above)
      const hitOf = new Map(out.filter((b) => b.hit && !b.q && !b.kp).map((b) => [b.r, { m: Math.floor(Date.parse(b.hitT) / 60000), f: b.f }]));
      const partOf = (r: Row) => { const o = hitOf.get(r); if (o) return o; const t1 = r.xp?.t1, u = r.play === 2 && r.a1?.on ? "Rebound 3-zone target" : usedOf(r), f = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0;
        const m = t1?.hit && t1.t ? Math.floor(Date.parse(t1.t) / 60000) : NaN; return f && Number.isFinite(m) ? { m, f } : { m: Infinity, f: 0 }; };
      const cs = rows.filter((r) => r.rl && taken(r) && num(r.entry) != null).flatMap((r) => { const a = { s0: Math.floor(Date.parse(r.rl!.t0) / 60000), end: r.rl!.pl == null ? Infinity : endOf(r), e: num(r.entry)!, dir: r.side.toLowerCase() === "buy" ? 1 : -1, lot: lotFn(r), p: partOf(r), n0: -Infinity, nc: false }, k = keptOf(r);
          const K = k ? [{ ...a, s0: k.from, end: kHeld(r) ? Infinity : k.open ? pm + 1 : k.m, e: k.p0, lot: keptLot(k, a.lot), p: { m: Infinity, f: 0 }, nc: true }] : [];   // the kept part as a line of its own from 16:45 on
          if (k) a.end = Math.min(a.end, k.from);
          if (!r.q || !withQ) return [a, ...K];
          // the quarter as a line of its own from the entry on (it counts as a trade once the rest has left)
          const l = qAt(r.q, a.e, a.dir, a.lot).l, m1 = a.lot - l, u = usedOf(r), f = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0;
          return [...(m1 > 1e-9 ? [{ ...a, lot: m1, p: f ? { m: r.q.t1, f: Math.max(0, (hitOf.has(r) ? mtPart(a.lot, f) : f * a.lot) - l) / m1 } : { m: Infinity, f: 0 } }] : []), { ...a, lot: l, end: qHeld(r) ? Infinity : r.q.m, p: { m: Infinity, f: 0 }, n0: a.end }, ...K]; })
        .filter((x) => Number.isFinite(x.s0) && x.s0 <= pm && x.end > d0);
      for (let m = d0; m <= pm; m++) {
        const i = PX ? m - PX.pb : -1, c = PX && i >= 0 && i < PX.c.length ? PX.c[i] : lvAt.get(m) ?? NaN; if (Number.isNaN(c)) continue;
        let bp = 0, sp = 0, bn = 0, sn = 0, bl = 0, sl = 0, ba = 0, sa = 0;
        for (const x of cs) if (x.s0 <= m && x.end > m) { const ol = m >= x.p.m ? x.lot * (1 - x.p.f) : x.lot, w = x.nc ? 0 : x.lot, v = (c - x.e) * x.dir * ol * 100 - COST * w;
          const n = m >= x.n0 ? 1 : 0; if (x.dir === 1) { bp += v; bn += n; bl += ol; ba += w; } else { sp += v; sn += n; sl += ol; sa += w; } }
        const r2 = (v: number) => Math.round(v * 100) / 100;
        line.push([m * 60000, r2(bp + sp), r2(bp), r2(sp), bn, sn, r2(bl), r2(sl), r2(ba), r2(sa)]);
      }
    }
    return { n: out.length, byPlay: [0, 1, 2, 3, 4].map((k) => out.filter((b) => b.r.play === k).length), lots, lotsAll, banked, risk, riskMin, m5n, noStop, pl, tgt, noTgt, hitN, px, pxT: pm > 0 ? new Date(pm * 60000).toISOString() : "", rows: out, line };
  };
  // 11 Dec evening (items 1, 2): the label of every order block. DOUBLE = in the 15 minutes before the entry the bot took
  // (with the rules) a trade on the same side that was a Bounce on M10+ or a Rebound on M15+, of another block (a block = trades
  // of one play and side within 5 minutes of each other). GRADE (Bounce) = TOP on M20+ or with a double, else STANDARD. Seven
  // win-rate groups (inside = touch 00:00-13:00 UTC = 05:00-18:00 PKT): trades taken with the rules from 1 Nov 22:00 UTC, closed
  // before the last New York close (17:00 New York), a win = above the $17 cost. Recommended lot 1.5 = Bounce TOP inside (paper).
  type Lab = { dbl: boolean; grade: "TOP" | "STANDARD" | ""; inside: boolean; group: string; lot: number };
  const lab = labCached(data, (v1 ? "v1" : "old") + (fourKey === "00000000" ? "" : `|${fourKey}`) + `|${newKey}` + (lp ? `|lp:${lp.id}` : ""), () => {
    const T = (r: Row) => Date.parse(r.rl!.t0), sd = (r: Row) => r.side.toLowerCase();
    const rows = [0, 1, 2, 3].flatMap((i) => rowsBy(i, () => true)).filter((r) => r.rl && Number.isFinite(T(r)));
    const taken = rows.filter((r) => r.rl!.inR).sort((a, b) => T(a) - T(b));
    const lbd = (a: number[], x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };
    const bySide = new Map<string, number[]>();
    for (const r of taken) { const k = `${r.play}|${sd(r)}`; if (!bySide.has(k)) bySide.set(k, []); bySide.get(k)!.push(T(r)); }
    // the start of the block an entry at t of this play / side belongs to (the taken trades before it, chained within 5 minutes)
    const blockStart = (play: number, side: string, t: number) => { const ts = bySide.get(`${play}|${side}`) ?? []; let cur = t;
      for (let j = lbd(ts, t) - 1; j >= 0 && cur - ts[j] <= 300000; j--) cur = ts[j]; return cur; };
    const qual = taken.filter((r) => (r.play === 0 && Number(r.tf) >= 10) || (r.play === 2 && Number(r.tf) >= 15)), qT = qual.map(T);
    const dblOf = (r: Row) => { const t = T(r), side = sd(r), b0 = blockStart(r.play, side, t);
      for (let j = lbd(qT, t) - 1; j >= 0 && qT[j] >= t - 900000; j--) { const q = qual[j]; if (sd(q) === side && !(q.play === r.play && qT[j] >= b0)) return true; }
      return false; };
    const info = new Map<string, Lab>();
    for (const r of rows) {
      const dbl = dblOf(r), inside = new Date(T(r)).getUTCHours() < 13, grade = r.play !== 0 ? "" : Number(r.tf) >= 20 || dbl ? "TOP" : "STANDARD";
      info.set(`${r.play}|${r.key}`, { dbl, grade, inside, group: r.play === 0 ? `Bounce ${grade} ${inside ? "inside" : "outside"}` : PLAYS[r.play].replace("Golden ", ""), lot: grade === "TOP" && inside ? 1.5 : 1 });
    }
    // the last New York close (17:00 New York)
    const now = Date.now(), p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
    const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(now / 60000) * 60000;
    let cut = Date.UTC(+p.year, +p.month - 1, +p.day, 17, 0) - off; if (cut > now) cut -= 86400000;
    const from = Date.parse("2026-11-01T22:00:00Z"), g = new Map<string, { n: number; w: number }>();
    for (const r of taken) {
      if (r.rl!.pl == null || T(r) < from) continue;
      const ex = Date.parse(r.times.find(([k]) => k.startsWith("Closed"))?.[1] || r.rl!.t0);
      if (!(ex <= cut)) continue;
      const k = info.get(`${r.play}|${r.key}`)!.group, o = g.get(k) ?? { n: 0, w: 0 }; o.n++; if (r.rl!.pl - COST > 0) o.w++; g.set(k, o);
    }
    const GROUPS = ["Bounce TOP inside", "Bounce TOP outside", "Bounce STANDARD inside", "Bounce STANDARD outside", "Rebound", "Break", "Reclaim"];
    const wr = (k: string) => { const o = g.get(k) ?? { n: 0, w: 0 }; return o.n >= 30 ? `${Math.round((o.w / o.n) * 100)}% (${o.n.toLocaleString("en-US")})` : `(${o.n})`; };
    // K4 cold brake (mark only): at each New York close the last five New York days with a Bounce result; their Bounce results
    // (taken with the rules, 1 lot) below zero -> every Bounce of the next New York day is marked
    const bd = new Map<string, number>();
    for (const r of taken) if (r.play === 0 && r.rl!.pl != null) { const d = nyDayOf(T(r)); bd.set(d, (bd.get(d) ?? 0) + r.rl!.pl); }
    const bdays = [...bd.keys()].sort(), brake = new Set<string>();
    for (const r of rows) if (r.play === 0) { const d = nyDayOf(T(r)), i = bdays.filter((x) => x < d).slice(-5); if (i.length && sum(i.map((x) => bd.get(x) ?? 0)) < 0) brake.add(d); }
    return { info, cut, groups: GROUPS.map((k) => [k, wr(k)] as [string, string]), wr, brake };
  });
  const labelOf = (r: Row) => { const l = lab.info.get(`${r.play}|${r.key}`); if (!l) return "";
    const k = r.rl?.k, mv = (k ? ` · Move score ${k.ms} of 3 · lot used ${k.lot}` : "") + (zlOn && r.zl ? ` · zone-size lot ${r.zl.lot.toFixed(2)} (stop ${r.zl.dist.toFixed(2)} USD, replaces ${r.zl.was})` : "");
    return r.play === 0 ? `${l.grade} ${lab.wr(l.group)} · ${l.inside ? "inside" : "outside"} · recommended lot ${l.lot}${l.dbl ? " · DOUBLE" : ""}${mv}` : `${l.group} ${lab.wr(l.group)}${l.dbl ? " · double" : ""}${mv}`; };
  // the rules block: every trade a rule marks (skipped, or taken by the moving day) and what it made / would have made
  const passNT = (iso: string, rowTf: string, rowSide: string) => Number.isFinite(Date.parse(iso)) && (tf.length === 0 || tf.includes(rowTf)) && (session === "all" || sessionOf(iso) === session) && (side === "all" || rowSide.toLowerCase() === side);
  const thisWeek = nyWeekOf(nyDayOf(Date.now()));
  const rulesFor = (ps: number[]) => {
    const rows = ps.flatMap((i) => rowsBy(i, passNT)).filter((r) => r.rl && r.rl.pl != null);
    return RULES.map((rule) => { const xs = rows.filter((r) => rule === "Cold brake" ? r.play === 0 && r.rl!.inR && lab.brake.has(nyDayOf(Date.parse(r.rl!.t0))) : rule === "Golden Flow V1 released" ? r.rl!.inR && r.rl!.marks.includes(rule) : r.rl!.marks.includes(rule)), wk = xs.filter((r) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0))) === thisWeek);
      // 17 Dec (A1b): the same rows on the Golden Map basis too (1 lot; rows without a Golden Map value count as Run)
      const gm = (r: Row) => r.map ?? r.rl!.pl;
      return { rule, wkN: wk.length, wkUsd: ONE * sum(wk.map((r) => r.rl!.pl)), n: xs.length, usd: ONE * sum(xs.map((r) => r.rl!.pl)), wkMap: ONE * sum(wk.map(gm)), map: ONE * sum(xs.map(gm)) }; });
  };
  const rulesTable = demo || loading ? [] : rulesFor(strat < 0 ? [0, 1, 2, 3] : [strat]);
  // DEMO V1 addendum: the "Reclaim lot by zone size" line - the Reclaims taken with the rules, Golden Map after the $17 cost,
  // at the zone-size lot minus at the lot used (this week / all time)
  // 17 Dec: the "C1 trend day" line - Reclaims taken whose Golden Map exit the switch changed to Run, won (Run after $17 > 0),
  // Run against Strike on the same trades (1 lot)
  const c1Stat = !c1On || demo || loading || (strat >= 0 && strat !== 3) ? null : (() => {
    const xs = rowsBy(3, passNT).filter((r) => r.rl?.inR && r.rl.pl != null && r.mapHow === "Run (C1 trend day)"), d = (r: Row) => ONE * (r.rl!.pl! - (r.rl!.sk ?? r.rl!.pl!));
    const wk = xs.filter((r) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0))) === thisWeek), won = (a: Row[]) => a.filter((r) => r.rl!.pl! - COST > 0).length;
    return { wkN: wk.length, wkWon: won(wk), wkDiff: sum(wk.map(d)), n: xs.length, won: won(xs), diff: sum(xs.map(d)), run: ONE * sum(xs.map((r) => r.rl!.pl!)), strike: ONE * sum(xs.map((r) => r.rl!.sk ?? r.rl!.pl!)) };
  })();
  const zlStat = demo || loading || (strat >= 0 && strat !== 3) ? null : (() => {
    const xs = rowsBy(3, passNT).filter((r) => r.rl?.inR && r.rl.pl != null && r.map != null && r.zl), d = (r: Row) => (r.map! - COST) * (gridLot(r.zl!.lot) - gridLot(r.zl!.was));
    const wk = xs.filter((r) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0))) === thisWeek);
    return { wkN: wk.length, wkDiff: sum(wk.map(d)), n: xs.length, diff: sum(xs.map(d)), zone: sum(xs.map((r) => (r.map! - COST) * gridLot(r.zl!.lot))), used: sum(xs.map((r) => (r.map! - COST) * gridLot(r.zl!.was))) };
  })();
  // 15 Dec: every exit by trading week (trades taken with the rules, 1 lot, before cost) with the Selected exit beside them
  type ExitAgg = { n: number; run: number; strike: number; sn: number; split: number; pn: number; guard: number; gn: number; sel: number; seln: number };
  const exitWeeks = (() => {
    const m = new Map<string, ExitAgg>();
    for (const r of all) {
      const x = r.rl;
      if (!x || !x.inR || x.pl == null) continue;
      const w = tradingWeekOf(tradingDayOf(Date.parse(x.t0))), o = m.get(w) ?? { n: 0, run: 0, strike: 0, sn: 0, split: 0, pn: 0, guard: 0, gn: 0, sel: 0, seln: 0 };
      o.n++; o.run += ONE * x.pl;
      if (x.sk != null) { o.sn++; o.strike += ONE * x.sk; }
      { const sp = spAll(r); if (sp != null) { o.pn++; o.split += ONE * sp; } }
      if (x.gd != null) { o.gn++; o.guard += ONE * x.gd; }
      if (r.sel != null) { o.seln++; o.sel += ONE * r.sel; }
      m.set(w, o);
    }
    const weeksL = [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const total = weeksL.reduce<ExitAgg>((t, [, o]) => { for (const k of Object.keys(t) as (keyof ExitAgg)[]) t[k] += o[k]; return t; }, { n: 0, run: 0, strike: 0, sn: 0, split: 0, pn: 0, guard: 0, gn: 0, sel: 0, seln: 0 });
    return { weeks: weeksL, total };
  })();
  // 15 Dec Golden Map against Run: trades taken with the rules, 1 lot and the lot used, after the $17 cost (a lot)
  type MapAgg = { n: number; run1: number; map1: number; runL: number; mapL: number; lots: number };
  const goldenMap = (() => {
    const z = (): MapAgg => ({ n: 0, run1: 0, map1: 0, runL: 0, mapL: 0, lots: 0 });
    const wk = new Map<string, MapAgg>(), pl = new Map<string, MapAgg>(), ch = new Map<string, MapAgg>(), how = new Map<string, number>(), total = z(), noMd = z();
    for (const r of all) {
      const x = r.rl;
      if (!x || !x.inR || x.pl == null || r.map == null) continue;
      const lot = lotOf(r), md = x.marks.includes("Moving day");
      const add = (o: MapAgg) => { o.n++; o.run1 += ONE * (x.pl! - COST); o.map1 += ONE * (r.map! - COST); o.runL += (x.pl! - COST) * lot; o.mapL += (r.map! - COST) * lot; o.lots += lot; };
      const at = (m: Map<string, MapAgg>, k: string) => { const o = m.get(k) ?? z(); m.set(k, o); return o; };
      add(total); if (!md) add(noMd);
      add(at(wk, tradingWeekOf(tradingDayOf(Date.parse(x.t0)))));
      add(at(pl, md ? `${PLAYS[r.play]} · moving day` : PLAYS[r.play]));
      add(at(ch, `${r.play}|${r.tf}`));
      const h = `${PLAYS[r.play].replace("Golden ", "")} · ${(r.mapHow ?? "").replace(/ \(.*$/, "")}`; how.set(h, (how.get(h) ?? 0) + 1);
    }
    const plays = [...pl.entries()].sort((a, b) => PLAYS.findIndex((p) => a[0].startsWith(p)) - PLAYS.findIndex((p) => b[0].startsWith(p)) || a[0].localeCompare(b[0]));
    const charts = [...ch.entries()].sort((a, b) => Number(a[0].split("|")[0]) - Number(b[0].split("|")[0]) || Number(a[0].split("|")[1]) - Number(b[0].split("|")[1])).map(([k, o]) => [`${PLAYS[Number(k.split("|")[0])]} ${tfLabel(k.split("|")[1])}`, o] as [string, MapAgg]);
    return { weeks: [...wk.entries()].sort((a, b) => b[0].localeCompare(a[0])), plays, charts, how: [...how.entries()].sort((a, b) => a[0].localeCompare(b[0])), total, noMd };
  })();
  const qtSc = (() => {
    type Agg = { n: number; usd: number };
    const totOf = (w: "act" | "qt", sc: ScRow[]) => {
      const d = new Map<string, Agg>(), tot: Agg = { n: 0, usd: 0 };
      const put = (day: string, v: number) => { const o = d.get(day) ?? { n: 0, usd: 0 }; o.n++; o.usd += v; d.set(day, o); tot.n++; tot.usd += v; };
      for (const r of all) if (qtTaken(r, w)) put(tradingDayOf(T0(r)), mvOf(r));
      for (const x of sc) put(x.day, x.v);
      return { tot, d };
    };
    const base = totOf("act", []), qtW = totOf("qt", []);
    const scFull = qtP || schP ? scList("qt", false, false, all) : [], scHalf = qtP || schP ? scList("qt", true, false, all) : [], scObey = qtP || schP ? scList("qt", false, true, all) : [];
    const lines = [
      { id: "qt", name: "Quiet Tide alone", sc: [] as ScRow[], ...qtW },
      { id: "full", name: "Both, full lot, Side stop ignored", sc: scFull, ...totOf("qt", scFull) },
      { id: "half", name: "Both, half lot, Side stop ignored", sc: scHalf, ...totOf("qt", scHalf) },
      { id: "obey", name: "Both, full lot, Side stop obeyed", sc: scObey, ...totOf("qt", scObey) },
    ];
    const dayList = (m: Map<string, Agg>) => [...new Set([...base.d.keys(), ...m.keys()])].sort().reverse().map((day) => ({ day, with: r2(m.get(day)?.usd ?? 0), without: r2(base.d.get(day)?.usd ?? 0) }));
    const weekList = (m: Map<string, Agg>) => { const w = new Map<string, { with: number; without: number }>();
      for (const day of new Set([...base.d.keys(), ...m.keys()])) { const k = tradingWeekOf(day), o = w.get(k) ?? { with: 0, without: 0 }; o.with += m.get(day)?.usd ?? 0; o.without += base.d.get(day)?.usd ?? 0; w.set(k, o); }
      return [...w.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([week, o]) => ({ week, with: r2(o.with), without: r2(o.without) })); };
    // the Quiet Tide card: the trades it does not take (the page's own taken trades it leaves out) and the ones taken in its place
    // (the Side stop let them through once Quiet Tide had left a losing trade out), at the lot used, after cost
    const qtOut = all.filter((r) => qtTaken(r, "act") && !qtTaken(r, "qt")), qtAdd = all.filter((r) => qtTaken(r, "qt") && !qtTaken(r, "act"));
    const rowOf = (r: Row, how: string) => ({ key: r.tk ?? r.key, play: r.play, tf: r.tf, side: r.side, t: r.rl!.t0, adx: r.h1s?.adx ?? null, tide: r.f4?.tide?.n ?? null, lot: lotOf(r), usd: r2(mvOf(r)), how });
    // the Second chance card: on the page's own trades (world act), at the chosen lot and Side stop setting
    const scPage = schP ? scList(qt ? "qt" : "act", schH, schO, all) : [], scPageT = totOf(qt ? "qt" : "act", scPage);
    return {
      qt: { on: qt, paper: qtP, out: qtOut.map((r) => rowOf(r, r.qtd ? "Quiet Tide" : "Side stop (with Quiet Tide on)")), add: qtAdd.map((r) => rowOf(r, "taken: Side stop not reached with Quiet Tide on")),
        usdOut: r2(-sum(qtOut.map(mvOf))), usdAdd: r2(sum(qtAdd.map(mvOf))), total: { with: r2(qtW.tot.usd), without: r2(base.tot.usd), nWith: qtW.tot.n, nWithout: base.tot.n }, days: dayList(qtW.d), weeks: weekList(qtW.d) },
      sc: { on: schOn, booked: scBook.length, paper: schP, half: schH, obey: schO, rows: scPage, usd: r2(sum(scPage.map((x) => x.v))), total: { with: r2(scPageT.tot.usd), without: r2((qt ? qtW : base).tot.usd) }, days: dayList(scPageT.d), weeks: weekList(scPageT.d) },
      base: { usd: r2(base.tot.usd), n: base.tot.n },
      lines: lines.map((L) => ({ id: L.id, name: L.name, usd: r2(L.tot.usd), n: L.tot.n, sc: L.sc.length, scUsd: r2(sum(L.sc.map((x) => x.v))), days: dayList(L.d) })),
      scLines: { full: scFull, half: scHalf, obey: scObey },
    };
  })();
  // 17 Dec four switches: one line per switch by trading week (trades taken with the rules that have a Golden Map result,
  // Golden Map after the $17 cost at the lot used): switches 1 / 3 / 4 = the trades they skip and what skipping them made (minus
  // their result at the lot they would have had); switch 2 = the aligned trades raised to x1.3 and what the extra 0.3 made.
  // A trade skipped by two of switches 1-4 is counted in both lines; the switch 5 lines leave out trades a switch 1-4 skips too.
  type FourAgg = { n: number; usd: number; won: number; lost: number };
  const FOUR_LINES = ["Reclaim H1-H4", "Lot x1.3 aligned", "Pause: move stalled", "Rebound 06:00 PKT", "Fed day New York", "Day after Fed", "Tide 0 Reclaim", "Lot x1.13 tide 4",
    "6a only 2 ATR against", "Tide 4 release", "V1 Shanghai volume", "N1 New York lock", "Q1 Quiet day holds Strike", "Double turn pause", "Give-back lock",
    "Bull→Bear Asia only", "NY first hour release", "Rebound 3-zone target", "Bounce 24-hour move",
    // 22 Dec part 1 (19-31)
    "Q1a quiet day: Reclaim Run to Strike", "Q1a at tide 4", "Q1b quiet day: Break Run to Strike", "Q1c quiet day: Reclaim M20 / M30 Run to Strike",
    "Q1d tide 4: Reclaim Strike to Run", "Q1e weak H1 ADX, day against: Run to Strike", "Second close", "Second close, further against",
    "Bounce target at tide 4", "Bounce $12 at all tides", "Bounce $10 at all tides", "W against the daily trend", "NA 11",
    // 22 Dec evening, item 1 (32-34): the second close under each scope, against no second close (paper; the chosen one = line 25)
    "Second close · Item 1 scope", "Second close · Bounces at every tide too", "Second close · M1-M6 at tide 4, old",
    // 22 Dec evening, item 2 (35-37)
    "Reclaim target at tide 4", "Reclaim $16 with $9", "Reclaim $20 with $7",
    // 22 Dec (decided) New York lock (38) and its ATR settings on paper (39-41, each from the same trades at the chosen day line)
    "New York lock", "New York lock 1.5 ATR", "New York lock 1.25 ATR", "New York lock 1.0 ATR",
    // 22 Dec note 1 (42): the Rebound two-close stop, the new exit minus the old at the lot (paper when off)
    "Rebound two-close stop",
    // 23 Dec notes 3 / 5 (43-44): the $25 / $9 exit against the one booked, at the lot (paper when off)
    "Move-day targets", "Good-morning Bounces",
    // 23 Dec paper lines (45-48): the trades each would leave out (paper; a trade under more than one is counted in each, once in 48)
    "T2 · Reclaim against the daily trend at tide 2", "RM · Rising market", "TG · Turn guard", "T2 + RM + TG together",
    // 24 Dec (team, Part 3, 49-50): Hour lots = the lot change x the Golden Map result (won = x1.25, lost = x0.75); Side stop = the
    // trades it skips (paper when off)
    "Hour lots", "Side stop",
    // 24 Dec (team, message 1, 51-52): Quiet Tide = the trades it skips (paper when off); Second chance = the second entries (paper)
    "Quiet Tide", "Second chance",
    // 28 Dec setup (53-54): Two breakouts open / Afternoon lots = the lot change x the Golden Map result (paper when off)
    "Two breakouts open", "Afternoon lots",
    // 30 Dec (55-56): the trades they leave out
    "Market turn", "Wait for the retracement"] as const;
  // 23 Dec paper lines: a row one of the three left out (its switch on, a what-if only)
  const PP_RULES = new Set<Rule>(["T2 against the daily trend at tide 2", "RM rising market", "TG turn guard"]);
  const ppHit = (r: Row) => !!r.rl && !r.rl.inR && r.rl.marks.some((m) => PP_RULES.has(m));
  const fourTable = (() => {
    const on4 = [s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, gbl, bba, nyr, a1s, b24, qa, qa4, qb, qc, qdl, qe, sc, scF, bt, false, false, wsw, na11, false, false, false, rt, false, false, nyl, false, false, false, rtc, md, gm, t2, rm, tg, t2 && rm && tg, hl, ss, qt, false, false, false, mt, rw];
    const z = () => FOUR_LINES.map((): FourAgg => ({ n: 0, usd: 0, won: 0, lost: 0 })), wk = new Map<string, FourAgg[]>(), dy = new Map<string, FourAgg[]>(), total = z();
    // 22 Dec: the trades the second close / Bounce target replay could not reproduce (kept as they are)
    // 23 Dec (163 trades): "show how many there are next to the total" - any = trades counted once (any rule, also the Rebound two-close stop)
    const nr = { sc: 0, bt: 0, rt: 0, any: 0 };
    for (const r of all) {
      const x = r.rl, f = r.f4;
      if (!x || !f || x.pl == null || r.map == null || r.sch2) continue;
      const dd = tradingDayOf(Date.parse(x.t0)), w = tradingWeekOf(dd), o = wk.get(w) ?? z(), od = dy.get(dd) ?? z(); wk.set(w, o); dy.set(dd, od);
      if (x.inR && r.sc?.nr) nr.sc++;
      if (x.inR && r.bt?.nr && (btT === "all" || r.f4?.tide?.n === 4)) nr.bt++;
      if (x.inR && r.rt?.nr) nr.rt++;
      if (x.inR && (r.sc?.nr || (r.bt?.nr && (btT === "all" || r.f4?.tide?.n === 4)) || r.rt?.nr || r.rtc?.nr)) nr.any++;
      const put = (k: number, v: number, t = 0) => { for (const a of [o, od, total]) { a[k].n++; a[k].usd += v; if (t > 0) a[k].won++; else if (t < 0) a[k].lost++; } };
      const mv = (r.map - COST) * lotOf(r);
      // the new switches (17 Dec switches note): 6c = the tide 0 Reclaims 6a no longer skips (taken; paper when off);
      // Tide 4 release = the rows it takes; N1 = the rows it skips; Q1 = the Reclaims that keep Strike (Strike - Run at the lot)
      if (s6a && f.t0x && f.pre && f.hit.every((m) => m === "Tide 0 Reclaim") && !r.n1) put(8, mv, mv);
      if (r.t4) put(9, mv, mv);
      if (r.n1) put(11, -mv, -mv);
      if (r.q1 && x.inR) put(12, r.q1.d * lotOf(r), r.q1.d);
      if (r.gb) put(14, -mv, -mv);
      if (r.ssd) put(50, -mv, -mv);
      if (r.qtd) put(51, -mv, -mv);
      if (r.rwt === "hit" || (r.rwt === "would" && x.inR)) put(56, -mv, -mv);
      if (x.inR && hourF(r) !== 1) put(49, (r.map - COST) * (lotH(r) - lotNoH(r)), hourF(r) > 1 ? 1 : -1);
      if (x.inR && !r.sch2) { const bR = boRaw(r), aR = afRaw(r);
        if (bR !== 1) put(53, (r.map - COST) * (lotX(r, bR * afF(r)) - lotX(r, afF(r))), 1);
        if (aR !== 1) put(54, (r.map - COST) * (lotX(r, boF(r) * aR) - lotX(r, boF(r))), aR > 1 ? 1 : -1); }
      if (r.nyr) put(16, mv, mv);
      // 22 Dec part 1: a quiet-day line = the new Golden Map minus the old at the lot (paper when off); the second close and the
      // Bounce target = their change of the exit; W / NA 11 = the trades they skip (or would skip)
      if (r.qd && (x.inR || r.qd.on)) { const k = 19 + ["Q1a", "Q1b", "Q1c", "Q1d", "Q1e"].indexOf(r.qd.line) + (r.qd.line === "Q1a" ? 0 : 1), v = r.qd.d * lotOf(r); put(k, v, r.qd.d); if (r.qd.line === "Q1a" && r.qd.t4) put(20, v, r.qd.d); }
      if (r.sc && x.inR) { if (r.sc.d) put(25, r.sc.d * lotOf(r), r.sc.d); if (r.sc.dF) put(26, r.sc.dF * lotOf(r), r.sc.dF);
        if (r.sc.dS) (["i1", "ball", "t4"] as const).forEach((k, i) => { const v = r.sc!.dS![k]; if (v) put(32 + i, v * lotOf(r), v); }); }
      if (r.rt && x.inR) { if (r.rt.d) put(35, r.rt.d * lotOf(r), r.rt.d); if (r.rt.d169) put(36, r.rt.d169 * lotOf(r), r.rt.d169); if (r.rt.d207) put(37, r.rt.d207 * lotOf(r), r.rt.d207); }
      if (r.bt && x.inR) { if (r.bt.d) put(27, r.bt.d * lotOf(r), r.bt.d); if (r.bt.d12) put(28, r.bt.d12 * lotOf(r), r.bt.d12); if (r.bt.d10) put(29, r.bt.d10 * lotOf(r), r.bt.d10); }
      if (r.w) put(30, -mv, -mv);
      if (r.na) put(31, -mv, -mv);
      if (r.nyl) put(38, -mv, -mv);
      if (r.rtc && !r.rtc.nr && x.inR && r.rtc.v != null && r.rtc.v0 != null && (Math.abs(r.rtc.v - r.rtc.v0) >= 0.005 || r.rtc.t !== r.rtc.t0)) { const dv = (r.rtc.v - r.rtc.v0) * lotOf(r); put(42, dv, dv); }
      if (r.md && x.inR && (Math.abs(r.md.v - r.md.v0) >= 0.005 || r.md.t !== r.md.t0)) { const dv = (r.md.v - r.md.v0) * lotOf(r); put(r.md.k === "md" ? 43 : 44, dv, dv); }
      if (r.nylP) for (const k of r.nylP) put(39 + NYL_KS.indexOf(k as (typeof NYL_KS)[number]), -mv, -mv);
      if (r.pp && (x.inR || ppHit(r))) { if (r.pp.t2) put(45, -mv, -mv); if (r.pp.rm) put(46, -mv, -mv); if (r.pp.tg) put(47, -mv, -mv); put(48, -mv, -mv); }
      // Bounce 24-hour move: the lot change (x1.15 / x0.69 after every other lot rule) x the Golden Map result; won = x1.15, lost = x0.69
      if (x.inR && r.b24) { const l7 = lot7(r), l = lotDown(l7 * r.b24.m); put(18, (r.map - COST) * (l - l7), r.b24.m > 1 ? 1 : -1); }
      // Rebound 3-zone target: the new exit minus the Golden Map at the lot used (both after the same cost)
      if (r.a1 && r.a1.v != null && r.a1.was != null && x.inR) { const dv = (r.a1.v - r.a1.was) * lotOf(r); put(17, dv, dv); }
      // an on switch: the trades it skipped; an off switch: the trades it would skip that are still taken (paper)
      // switch 5 lines (on top of switches 1-4): only the trades the Fed rule skips by itself, not those a switch 1-4 skips too
      // switch 6a likewise: only the Reclaims it skips on top of switches 1-5
      const by14 = f.hit.some((m) => m !== "Fed day New York" && m !== "Day after Fed" && m !== "Tide 0 Reclaim");
      const by15 = f.hit.some((m) => m !== "Tide 0 Reclaim");
      for (const h of f.would) { const k = FOUR_LINES.indexOf(h as (typeof FOUR_LINES)[number]); if ((k === 4 || k === 5) && by14) continue; if (k === 6 && by15) continue; if (k === 15 && f.hit.some((m) => m !== "Bull→Bear Asia only")) continue; if (f.hit.includes(h) || (!on4[k] && x.inR)) put(k, -(r.map - COST) * lotOf(r)); }
      if (x.inR && f.aligned) put(1, (r.map - COST) * (lotDown(lotBase(r) * 1.3) - lotBase(r)));
      // switch 6b: the tide 4 trades taken, the extra lot (x1.13 on the lot after x1.3) and what it made; paper when off
      if (x.inR && f.tide?.n === 4) put(7, (r.map - COST) * (x113(lot6(r)) - lot6(r)));
    }
    for (const x of qtSc.sc.rows) { const w = tradingWeekOf(x.day), o = wk.get(w) ?? z(), od = dy.get(x.day) ?? z(); wk.set(w, o); dy.set(x.day, od);
      for (const q of [o, od, total]) { q[52].n++; q[52].usd += x.v; if (x.v > 0) q[52].won++; else if (x.v < 0) q[52].lost++; } }
    // 18 Dec: the Double turn pause on paper with 10 and 12 H1 candles (and the live count): the trades taken without the
    // pause that it would hold back, their Golden Map result sign turned (+ = saved), and the drawdown / worst day without them
    // 18 Dec check, item 1: like the switch line, the pause owns the rows the Bull→Bear Asia only switch also holds (both
    // dot switches): the base = taken or held by the dot switches only; a row Bull→Bear holds and the pause of N does not stays out
    const dotOnly = (r: Row) => !!r.f4?.hit.length && r.f4.hit.every((m) => m === "Double turn pause" || m === "Bull→Bear Asia only") && !r.n1 && !r.gb;
    const bbH = (r: Row) => bba && !!r.f4?.dw?.includes("Bull→Bear Asia only");
    const dtBase = all.filter((r) => r.rl && r.rl.pl != null && r.map != null && (r.rl.inR || dotOnly(r)))
      .map((r) => (r.rl!.inR ? r : { ...r, rl: { ...r.rl!, inR: true } }));
    // v2: the live pause, the other length ("4 hours" / "until clear") with N candles, and 10 / 12 candles with "4 hours"
    const dtSet: [number, DtMode][] = [[dtN, dtm], [dtN, dtm === "clear" ? "4h" : "clear"], ...([10, 12].filter((n) => n !== dtN).map((n) => [n, "4h"] as [number, DtMode]))];
    const dtPaper = dtSet.map(([N, mode], i) => { const held = dtBase.filter((r) => inPause(N, Date.parse(r.rl!.t0), mode)), hs = new Set(held), keep = dtBase.filter((r) => !hs.has(r) && !bbH(r)), d = ddStat(keep);
      return { N, mode, live: i === 0, n: held.length, usd: -sum(held.map((r) => (r.map! - COST) * lotOf(r))), dd: d.dd.usd, worstDay: d.worstDay, losingDays: d.losingDays, profit: d.profit, starts: h1Turns(N).starts.filter((a) => a >= from && a < to).map((a) => new Date(a).toISOString()) }; });
    // A1b (paper): every taken Rebound with H4 ADX 20 or more gets the A1b exit in place of its Golden Map
    const a1bRows = all.map((r) => (r.a1b && r.rl?.inR && r.map != null ? { ...r, map: r.a1b.v, mx: { t: r.a1b.t, px: null, used: "A1b" } } : r)), a1bD = ddStat(a1bRows), a1bN = all.filter((r) => r.a1b && r.rl?.inR && r.map != null);
    const a1bPaper = { n: a1bN.length, usd: sum(a1bN.map((r) => (r.a1b!.v - r.map!) * lotOf(r))), dd: a1bD.dd.usd, worstDay: a1bD.worstDay, losingDays: a1bD.losingDays, profit: a1bD.profit };
    return { dtPaper, a1bPaper, nr, on: on4, lines: FOUR_LINES, weeks: [...wk.entries()].sort((a, b) => b[0].localeCompare(a[0])), days: [...dy.entries()].sort((a, b) => b[0].localeCompare(a[0])), total };
  })();
  // 23 Dec paper lines T2 / RM / TG (the team's note): the trades each marks (taken, or left out by its switch when that is on), won
  // and lost (their own Golden Map result at the lot used, after cost), the total with and without them, by day and by the state of
  // the day; "all" = a trade marked by any of the three, once. Every day of the period with its state and the TG light.
  const paperLines = ppFigures(all.flatMap((r) => { const x = r.rl; if (!x || x.pl == null || r.map == null || !(x.inR || ppHit(r))) return [];
    return [{ key: r.tk ?? r.key, t: Date.parse(x.t0), play: r.play, tf: r.tf, side: r.side, v: (r.map - COST) * lotOf(r), pp: r.pp }]; }), ppDays, from, to);
  // 22 Dec (decided) New York lock: every trading day with and without the lock, the ATR settings on paper (from the trades
  // without the lock), and one log line for every trade it stops (or would stop, off); Golden Map, lot used, after cost
  const nyLock = (() => {
    const mvOf = (r: Row) => (r.map! - COST) * lotOf(r), days = new Map<string, { act: number; lock: number; p: number[] }>();
    for (const r of all) {
      if (!r.rl || r.rl.pl == null || r.map == null) continue;
      const d = tradingDayOf(Date.parse(r.rl.t0)), o = days.get(d) ?? { act: 0, lock: 0, p: NYL_KS.map(() => 0) }; days.set(d, o);
      if (r.rl.inR) o.act += mvOf(r);
      if (r.nyl) o.lock += mvOf(r);
      if (r.nylP) for (const k of r.nylP) o.p[NYL_KS.indexOf(k as (typeof NYL_KS)[number])] += mvOf(r);
    }
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const rows = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, o]) => { const without = nyl ? o.act + o.lock : o.act;
      return { day, without: r2(without), with: r2(without - o.lock), paper: NYL_KS.map((k, i) => ({ k, v: r2(without - o.p[i]) })) }; });
    const log = all.filter((r) => r.nyl && r.rl).sort((a, b) => Date.parse(a.rl!.t0) - Date.parse(b.rl!.t0)).map((r) => ({ t: r.rl!.t0, play: r.play, tf: r.tf, side: r.side, key: r.key, ...r.nyl!, day: r2(r.nyl!.day * GRID_BASE_LOT), open: r2(r.nyl!.open * GRID_BASE_LOT),
      distAtr: r.nyl!.atr > 0 ? Math.round((r.nyl!.dist / r.nyl!.atr) * 100) / 100 : null, result: r.map != null ? r2(mvOf(r)) : null }));
    const tot = (f: (x: (typeof rows)[number]) => number) => r2(sum(rows.map(f)));
    return { on: nyl, line: nylD * GRID_BASE_LOT, lineFull: nylD, k: nylK, rows, log, total: { without: tot((x) => x.without), with: tot((x) => x.with), paper: NYL_KS.map((k, i) => ({ k, v: tot((x) => x.paper[i].v) })) } };
  })();
  // 22 Dec note 1 Rebound two-close stop: every trading day with the new exit and with the old one, and one row for each trade
  // the switch changed (or would change, off); Golden Map, lot used, after cost; rows not replayed are kept and counted apart
  // 23 Dec notes 3 / 5: Move-day targets / Good-morning Bounces: each trading day's 09:00 PKT reading, the day with and without
  // the switch and one row for each trade it changes (or would change, paper); Golden Map, lot used, after cost
  const mgSum = (k: "md" | "gm") => {
    const days = new Map<string, { act: number; dOn: number; dOff: number; n: number }>(), ch: Row[] = [];
    for (const r of all) {
      if (!r.rl || r.rl.pl == null || r.map == null || !r.rl.inR) continue;
      const d = tradingDayOf(Date.parse(r.rl.t0)), o = days.get(d) ?? { act: 0, dOn: 0, dOff: 0, n: 0 }; days.set(d, o);
      o.act += (r.map - COST) * lotOf(r);
      const t = r.md; if (!t || t.k !== k || (Math.abs(t.v - t.v0) < 0.005 && t.t === t.t0)) continue;
      const dv = (t.v - t.v0) * lotOf(r); if (t.on) o.dOn += dv; else o.dOff += dv; o.n++; ch.push(r);
    }
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const rows = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, o]) => ({ day, n: o.n, with: r2(o.act + o.dOff), old: r2(o.act - o.dOn), md: k === "md" ? mvdOf(day) : null, gm: k === "gm" ? gmOf(day) : null }));
    const list = ch.sort((a, b) => Date.parse(b.rl!.t0) - Date.parse(a.rl!.t0)).map((r) => ({ entryT: r.rl!.t0, key: r.key, play: r.play, tf: r.tf, side: r.side, lot: lotOf(r), ...r.md!, dUsd: r2((r.md!.v - r.md!.v0) * lotOf(r)) }));
    return { on: k === "md" ? md : gm, paper: k === "md" ? mdP : gmP, rows, list, total: { with: r2(sum(rows.map((x) => x.with))), old: r2(sum(rows.map((x) => x.old))) } };
  };
  const moveDay = mgSum("md"), goodMorning = mgSum("gm");
  const rbTwo = (() => {
    const days = new Map<string, { act: number; d: number; n: number }>(), ch: Row[] = [];
    for (const r of all) {
      if (!r.rl || r.rl.pl == null || r.map == null || !r.rl.inR) continue;
      const d = tradingDayOf(Date.parse(r.rl.t0)), o = days.get(d) ?? { act: 0, d: 0, n: 0 }; days.set(d, o);
      o.act += (r.map - COST) * lotOf(r);
      const t = r.rtc; if (!t || t.nr || t.v == null || t.v0 == null || (Math.abs(t.v - t.v0) < 0.005 && t.t === t.t0)) continue;
      o.d += (t.v - t.v0) * lotOf(r); o.n++; ch.push(r);
    }
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const rows = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, o]) => { const nw = rtc ? o.act : o.act + o.d; return { day, n: o.n, with: r2(nw), old: r2(nw - o.d) }; });
    const list = ch.sort((a, b) => Date.parse(b.rl!.t0) - Date.parse(a.rl!.t0)).map((r) => ({ entryT: r.rl!.t0, key: r.key, tf: r.tf, side: r.side, lot: lotOf(r), ...r.rtc!, dUsd: r2((r.rtc!.v! - r.rtc!.v0!) * lotOf(r)) }));
    const nr = all.filter((r) => r.rtc?.nr && r.rl?.inR).length;
    return { on: rtc, closes: rtcN, em: rtcE, rows, list, nr, total: { with: r2(sum(rows.map((x) => x.with))), old: r2(sum(rows.map((x) => x.old))) } };
  })();
  // by trading day (to 17:00 New York) and by week: with the rules / without
  type DayAgg = { n: number; usd: number; rn: number; rusd: number; map: number; mn: number };
  const byDay = (() => {
    const d = new Map<string, DayAgg>(), w = new Map<string, DayAgg>();
    for (const r of all) {
      if (!r.rl || r.rl.pl == null) continue;
      const day = nyDayOf(Date.parse(r.rl.t0));
      for (const [m, k] of [[d, day], [w, nyWeekOf(day)]] as const) { const o = m.get(k) ?? { n: 0, usd: 0, rn: 0, rusd: 0, map: 0, mn: 0 }; if (r.rl.inR) { o.n++; o.usd += ONE * r.rl.pl; if (r.map != null) { o.mn++; o.map += ONE * r.map; } } if (r.rl.raw) { o.rn++; o.rusd += ONE * r.rl.pl; } m.set(k, o); }
      // a quarter that closed on another trading day: its money there (the week stays the week of the entry)
      if (r.rl.inR && r.q && r.map0 != null && r.q.day !== day) { const l = lotOf(r), made = qAt(r.q, num(r.entry)!, r.side.toLowerCase() === "buy" ? 1 : -1, l).made; if (made) { const v = (ONE * made) / l, o = d.get(r.q.day) ?? { n: 0, usd: 0, rn: 0, rusd: 0, map: 0, mn: 0 }; o.map += v; d.set(r.q.day, o); d.get(day)!.map -= v; } }
    }
    const srt = (m: Map<string, DayAgg>) => [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    return { days: srt(d), weeks: srt(w) };
  })();
  // every chart: trades, win rate and P/L of each strategy (script or demo, the filters above)
  const tfTable = (() => {
    const ps = strat < 0 ? [0, 1, 2, 3] : [strat];
    const per = ps.map((i) => rowsOf(i).filter(resOk));
    const tfs = ALL_TFS.filter((t) => per.some((rows) => rows.some((r) => r.tf === t)));
    return { ps, rows: tfs.map((t) => ({ tf: t, cells: per.map((rows) => cellOf(rows.filter((r) => r.tf === t))) })), total: per.map((rows) => cellOf(rows)) };
  })();
  // 17 Dec (B4): when these figures were worked out (UTC); a new time on every switch / filter change
  // Golden Dashboard: the dot of every H1 candle that closed in (from, to] (e = its close time, ms)
  const h1Dots = (from: number, to: number) => h1Turns(dtN).st.filter((x) => x.e > from && x.e <= to).map((x) => ({ e: x.e, dot: x.dot }));
  return { acctOn, quarter, qtSc, paperLines, ppDays, moveDay, goodMorning, mdLine: mdLn, mdU, mdS, mdE, gmU, gmS, rbTwo, nyLock, calculatedAt: new Date().toISOString(), book, h1Dots, exVal, exMs, recRows, exDD, gdAll, spAll, s1, s2, s3, s4, s5a, s5b, s6a, s6b, lot6, ddStat, stDD, ddAll, ddWeeks, fourTable, lotBase, c1On, c1Stat, zlOn, lotOf, lotFull, lotLc, lotPre, fdF, fdRaw, lateOf, day4On: day4, boF, afF, boRaw, afRaw, lotRead, afDayOf, bo2On: bo2, afOn: afl, baseLot: GRID_BASE_LOT, zlStat, swOn, h4At, h4Show, span, stMap, mapStat, v1, goldenMap, exitWeeks, quiet, today, from, to, dayLabel, pass, demoTf, sShown, skShown, lShown, brShown, rrOf, sum, sRun, gShown, sGuard, weeks, rrSum, rbS, brT, brS, r1Yes, mdLive, mdOf, oldH, rlMake, per, mv, fx, isoUtc, money, gin, rrTps, trendOf, bounceRow, bounceSkRow, breakRow, rrRow, rowsBy, scriptRows, demoInfo, demoBy, demoOf, demoRows, rowsOf, statOf, all, shown, st, ruleStat, cellOf, stR, lab, labelOf, passNT, thisWeek, rulesFor, rulesTable, byDay, tfTable, sStrike, sSplit, rcS };
}
