"use client";

import { useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { StrategyBox } from "../strategy-info";
import { supabase } from "../supabase";
import { bounceRecalc, bounceGuard, olderVersion, bounceSource } from "../golden-demos/recalc-data";

type Result = "target" | "be" | "worked" | "fail" | "closed" | "blocked";
// the reopen swap test (Kaiser 8 Dec) starts with the 9 Dec window: an older "REOPEN SKIP" tag came from a recalculation, not the test
const RS_FROM = "2026-12-08T23:00";
type TvTrade = { guardSrc?: string; oldVer?: boolean; key: string; symbol: string; tf: string; side: "buy" | "sell"; closedAt: string; result: Result; bestRun: number | null; runs: string; limits: string[]; stopLoss: string; takeProfit: string; tpHit: number | null; filled: number | null; maxMove: number | null; maxAgainst: number | null; trend: string | null; market: string | null; adx: number | null; afterSl: number | null; afterSlResult: string | null; openedAt: string | null; pot: string | null; exitPrice: number | null; reason: string | null; er20: number | null; rangeRatio: number | null; gateInfo: string | null; virtualInfo: string | null; recalc?: string; recalcGap?: number };

const RESULT_LABELS: Record<Result, string> = { target: "TARGET", be: "BE after TP", worked: "WORKED then SL", fail: "FAIL (SL)", closed: "CLOSED 02:45", blocked: "NOT TRADED" };
const RESULT_TONE: Record<Result, string> = { target: "gain", be: "open", worked: "be", fail: "loss", closed: "be", blocked: "be" };
/** Quiet choppy day: daily ER20 <= 0.15 and range ratio < 1.0 (logged by Bounce Schedule) */
// Bounce Gate log (tv_trades.gate_info, comma list from bouncebackGate.pine gateInfo()):
// 0 base, 1 gap14, 2 gap50, 3 struct M30, 4 struct H1, 5 M30 EMA9/21, 6 fast M15, 7 fast H1, 8 fast, 9 zone-SL dir, 10 its age (min),
// 11 its zone, 12-19 gate flags, 20-25 trend used by G1..GGv2.2, 26 session unlock, 27 would trade (14 x Y/N),
// 28 zone break, 29 rule fired, 30 trend used, 31 pot, 32 decision, 33 combo, 34+ reason (may contain commas)
// Golden_Bounce v1.37 adds "~H4 trend~Rule 3 count~Rule 1 hit" after the reason (Kaiser 9 Dec), v1.38 "~Rule 4 would take~day's open"
const gateOf = (gi: string | null) => {
  if (!gi) return null;
  const [g0, ...ex] = gi.split("~"), f = g0.split(","), n = (i: number) => (f[i] === undefined || f[i] === "" ? "" : Number.isFinite(Number(f[i])) ? Number(f[i]) : f[i]);
  return { e: n(0), gap14: n(1), gap50: n(2), structM30: n(3), structH1: n(4), m30Sig: n(5), fastM15: n(6), fastH1: n(7), fast: n(8), zoneBreak: n(28),
    rule: f[29] ?? "", trendUsed: n(30), pot: f[31] ?? "", decision: f[32] ?? "", combo: f[33] ?? "", reason: f.slice(34).join(","),
    h4: ex[0] ?? "", r3: ex[1] ?? "", r1: ex[2] ?? "", r4: ex[3] ?? "", dop: ex[4] ?? "" };
};
// Rule 4 (Golden_Bounce v1.38): a traded zone with pot SKIP was taken by Rule 4 (a RANGING skip with the H4 trend)
const R4_TAKEN = "TAKEN: RULE 4, RANGING WITH H4";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a row straight from Supabase
const r4Taken = (row: Record<string, any>) => String(row.key ?? "").startsWith("BGXI|") && row.result !== "blocked" && String(row.gate_info ?? "").split("~")[0].split(",")[31] === "SKIP";
const dirText = (v: string | number) => (v === 1 ? "UP" : v === -1 ? "DOWN" : v === 0 ? "0" : String(v));
const quietOf = (t: { er20: number | null; rangeRatio: number | null }) => (t.er20 == null || t.rangeRatio == null ? "" : t.er20 <= 0.15 && t.rangeRatio < 1 ? "YES" : "NO");
// time filter: Today / Yesterday (Pakistan days), 7 / 14 days, this month (1st until now), last month (1st - 30th / 31st),
// or a custom From - To date range (Pakistan dates)
type DayMode = "today" | "yesterday" | "7" | "14" | "month" | "lastmonth" | "all" | "custom";
const DAY_OPTIONS: { value: DayMode; label: string }[] = [{ value: "all", label: "All time" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "month", label: "This month" }, { value: "lastmonth", label: "Last month" }, { value: "custom", label: "Date range" }];
const PKT = 5 * 3600000;
const pktMidnight = (ms: number) => Math.floor((ms + PKT) / 86400000) * 86400000 - PKT;          // start of that Pakistan day (UTC ms)
// 1st of this Pakistan month (back = 0) or of an earlier month (back = 1: last month), 00:00 PKT as UTC ms
const pktMonthStart = (back: number) => { const d = new Date(Date.now() + 5 * 3600000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - 5 * 3600000; };
const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;                      // "2026-11-20" -> 20 Nov 00:00 PKT
const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
const PAGE = 50;                                                                                  // trades per page

/** Pine timeframe -> label: "5" -> M5, "60" -> H1, "D" -> D */
const tfLabel = (tf: string) => /^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf;
const ALL_TFS = ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60", "120", "180", "240"];      // M1 .. H4 (timeframe filter)
// timeframe groups (one click picks the whole group): low charts, high charts up to M30, hours
const TF_GROUPS: [string, string[]][] = [["M1–M6", ["1", "2", "3", "4", "5", "6"]], ["M10–M30", ["10", "12", "15", "20", "30"]], ["H1–H4", ["60", "120", "180", "240"]]];
const tfMinutes = (tf: string) => /^\d+$/.test(tf) ? Number(tf) : 100000;
// Lots per entry level, per chart (the website P/L): E1, E1.5, E2, E2.5, E3, E3.5, E4 - E1.5 = halfway between E1 and E2 etc.
// Orders take the TP of their level: E1 -> TP1, E1.5 + E2 -> TP2, E2.5 + E3 -> TP3, E3.5 + E4 -> TP4 (TP list capped at 4)
const LEVELS = ["E1", "E1.5", "E2", "E2.5", "E3", "E3.5", "E4"];
const LOT_PLAN: Record<string, number[]> = {
  "10": [0.75, 0.01, 0.25, 0.01, 0.01, 0.01, 0.01],
  "15": [0.65, 0.01, 0.35, 0.01, 0.01, 0.01, 0.01],
  "20": [0.50, 0.01, 0.50, 0.01, 0.01, 0.01, 0.01],
};
// every chart uses one of the 3 plans: below M15 (M5, M10, M12) -> M10 lots, M15 -> M15 lots, M20 and above (M30, H1) -> M20 lots
const planOf = (tf: string) => (LOT_PLAN[tf] ? tf : tfMinutes(tf) < 15 ? "10" : "20");
// Gate v2.2 (keys "BG..."): 100% of the lot at E1 on every chart, the other levels 0.01 markers (Kaiser, 4 Dec)
// Golden Gate demo accounts: 1.00 lot at E1, the other levels 0.01 markers
const GATE_LOTS = [1, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01];
const lotsOf = (t: { tf: string; key: string }) => (t.key.startsWith("BG") ? GATE_LOTS : LOT_PLAN[planOf(t.tf)]);
const PLAN_USERS: Record<string, string> = { "10": "M5 · M10 · M12", "15": "M15", "20": "M20 · M30 · H1" };
const lotText = (v: number) => v.toFixed(2);
/** price of level slot i (0..6): E1..E4 on the even slots, the half levels in between */
const slotPrice = (lims: number[], i: number) => (i % 2 === 0 ? lims[i / 2] : (lims[(i - 1) / 2] + lims[(i + 1) / 2]) / 2);
/** "E1" / "E1–E2.5": the levels open (k slots) */
const slotsText = (k: number) => (k <= 1 ? "E1" : `E1–${LEVELS[k - 1]}`);
const BE_PIPS = 10;                // TP1 hit -> the rest closes at E1 + 10 pips (later TPs: one TP behind)
const spec = (symbol: string) => /XAU|GOLD/.test(symbol) ? { pip: 0.1, contract: 100 } : /BTC/.test(symbol) ? { pip: 1, contract: 1 } : { pip: 0.0001, contract: 100000 };
// a price with the decimals of its symbol (gold 2, BTC 1, forex 5)
const priceText = (symbol: string, v: number) => v.toFixed(spec(symbol).pip >= 1 ? 1 : spec(symbol).pip >= 0.1 ? 2 : 5);
const usd = (v: number) => `${v < 0 ? "-" : "+"}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Entries filled (1..4): stored count, else the deepest entry in the runs. */
function filledOf(t: TvTrade) {
  const lv = [...t.runs.matchAll(/E(\d)/g)].map((m) => Number(m[1]));
  return Math.max(1, Math.min(4, t.filled ?? (lv.length ? Math.max(...lv) : 1)));
}

/** Level slots filled: E1..En (2n-1 slots) + the half level after En when price went that far against (max against after En). */
function slotsOf(t: TvTrade, n: number): number {
  const lims = t.limits.map(Number);
  let k = 2 * n - 1;
  if (n < 4 && t.maxAgainst != null && Number.isFinite(lims[n]) && Number.isFinite(lims[n - 1])) {
    const half = Math.abs(lims[n] - lims[n - 1]) / 2;
    if (t.maxAgainst * spec(t.symbol).pip >= half - 1e-9) k += 1;
  }
  return k;
}

/** Open profit of the first k level slots at a price, with the lots of this chart. */
function openUsd(t: TvTrade, k: number, price: number): number {
  const lims = t.limits.map(Number), lots = lotsOf(t), { contract } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1;
  let sum = 0;
  for (let i = 0; i < k; i++) { const p = slotPrice(lims, i); if (Number.isFinite(p)) sum += lots[i] * (price - p) * dir * contract; }
  return sum;
}

/** The trade's max move: the entry run with the MOST total profit of the levels open then (E1..that entry), e.g. "E2 +176.8p".
 *  (E1 +0.0p beats E4 +10.2p when E1-E4 open at that E4 peak are still in loss.) */
function maxMove(t: TvTrade): { pips: number; lvl: number; usd: number; price: number } | null {
  const lims = t.limits.map(Number);
  const { pip } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1;
  let best: { pips: number; lvl: number; usd: number; price: number } | null = null;
  for (const m of t.runs.matchAll(/E(\d)\s*([+-]?\d+(?:\.\d+)?)p/g)) {
    const lvl = Number(m[1]), pips = Number(m[2]);
    if (lvl < 1 || !Number.isFinite(lims[lvl - 1])) continue;
    const price = lims[lvl - 1] + dir * pips * pip;
    const usdSum = openUsd(t, 2 * lvl - 1, price);
    if (!best || usdSum > best.usd || (usdSum === best.usd && pips > best.pips)) best = { pips, lvl, usd: usdSum, price };
  }
  return best;
}

/** Max move AGAINST the trade after its last fill (e.g. E2 filled, price went 38.5 pips below E2), and the open loss of the levels open then. */
function against(t: TvTrade, n: number): { pips: number; usd: number; price: number; k: number } | null {
  const lims = t.limits.map(Number);
  if (t.maxAgainst == null || !Number.isFinite(lims[n - 1])) return null;
  const { pip } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1;
  const price = lims[n - 1] - dir * t.maxAgainst * pip, k = slotsOf(t, n);
  return { pips: t.maxAgainst, usd: openUsd(t, k, price), price, k };
}

function money(t: TvTrade): { pl: number | null; peak: number | null } {
  const lims = t.limits.map(Number), tps = t.takeProfit ? t.takeProfit.split(/\s*\/\s*/).map(Number).slice(0, 4) : [], sl = Number(t.stopLoss);
  if (lims.length < 4 || lims.some((v) => !Number.isFinite(v))) return { pl: null, peak: null };
  const { pip, contract } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1, lots = lotsOf(t);
  const runs = [...t.runs.matchAll(/E(\d)\s*([+-]?\d+(?:\.\d+)?)p/g)].map((m) => ({ lvl: Number(m[1]), run: Number(m[2]) }));
  const n = filledOf(t), k = slotsOf(t, n);
  const ntp = tps.length;
  const value = (i: number, exit: number) => lots[i] * (exit - slotPrice(lims, i)) * dir * contract;
  let pl: number | null = 0;
  if (t.result === "fail" || t.result === "worked") {
    if (!Number.isFinite(sl)) pl = null; else for (let i = 0; i < k; i++) pl += value(i, sl);
  } else if (!ntp) pl = null;
  else if (t.result === "closed") {
    // closed at the session end (02:45 PKT): orders whose TP was hit before at their TP, the rest at the exit price
    const hit = Math.min(ntp, t.tpHit ?? 0), lock = lims[0] + dir * BE_PIPS * pip;
    if (t.exitPrice == null) pl = null;
    else for (let i = 0; i < k; i++) { const ti = Math.min(Math.ceil(i / 2), ntp - 1); pl += value(i, ti < hit ? tps[ti] : hit > 0 && (lock - t.exitPrice) * dir > 0 ? lock : t.exitPrice); }
  } else {
    const hit = t.result === "target" ? ntp : Math.min(ntp, t.tpHit ?? 1);
    const lock = lims[0] + dir * BE_PIPS * pip;
    let be = hit >= 2 ? tps[hit - 2] : lock;
    if ((lock - be) * dir > 0) be = lock;
    for (let i = 0; i < k; i++) { const ti = Math.min(Math.ceil(i / 2), ntp - 1); pl += value(i, ti < hit ? tps[ti] : be); }
  }
  // SL trades: best moment = the best run of each entry stage, with E1..Ek open
  let peak: number | null = null;
  if (t.result === "fail" || t.result === "worked")
    for (const { lvl, run } of runs) {
      if (lvl < 1 || lvl > 4) continue;
      const open = openUsd(t, 2 * lvl - 1, lims[lvl - 1] + dir * run * pip);
      if (peak == null || open > peak) peak = open;
    }
  return { pl, peak };
}

/** The same setup on the live MT5 account (Trade History): EA key "<account>_<magic>_<M10>_<OB id>_<setup>" <-> TradingView "XAUUSD|10|<OB id>". */
type LiveTrade = { tf: string; obId: string; account: string; result: string; pips: number | null; usd: number | null; trend: string | null; golden: string | null };
const liveKey = (tf: string, obId: string) => `${tf}|${obId}`;
const LIVE_RESULT: Record<string, string> = { tp: "TP", sl: "SL", be: "BE", open: "Running" };

// always Pakistan time (PKT, UTC+5), whatever the viewer's computer is set to
// Forex sessions (of the candle the trade closed on), with the US / UK summer time:
//   New York 13:00-22:00 GMT = 6 PM-3 AM Pakistan (US summer time, mid-March .. early November: 5 PM-2 AM)
//   London   08:00 GMT (UK summer time 07:00) until New York opens = 1 PM-6 PM Pakistan
//   Asian    the rest (after New York closes until London opens)
type Session = "asian" | "london" | "newyork" | "pause";
const SESSION_LABELS: Record<Session, string> = { asian: "Asian", london: "London", newyork: "New York", pause: "Pause" };
const nthSunday = (y: number, m: number, from: number) => { const d = new Date(Date.UTC(y, m, from)); d.setUTCDate(from + ((7 - d.getUTCDay()) % 7)); return d; };
const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
// US: 2nd Sunday of March 07:00 GMT .. 1st Sunday of November 06:00 GMT; UK: last Sunday of March .. last Sunday of October, 01:00 GMT
const usSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = nthSunday(y, 2, 8), b = nthSunday(y, 10, 1); a.setUTCHours(7); b.setUTCHours(6); return d >= a && d < b; };
const ukSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = lastSunday(y, 2), b = lastSunday(y, 9); a.setUTCHours(1); b.setUTCHours(1); return d >= a && d < b; };
const sessionHours = (d: Date) => { const ny = usSummer(d) ? 12 : 13; return { ny, nyEnd: ny + 9, london: ukSummer(d) ? 7 : 8 }; };
const sessionOf = (iso: string): Session => {
  const d = new Date(iso), h = d.getUTCHours() + d.getUTCMinutes() / 60, s = sessionHours(d);
  return h >= s.ny && h < s.nyEnd ? "newyork" : h >= s.london && h < s.ny ? "london" : "asian";
};
const pkt = (gmt: number) => { const h = ((gmt + 5) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
const sessionRange = (v: Session) => { const s = sessionHours(new Date()); return v === "newyork" ? `${pkt(s.ny)}–${pkt(s.nyEnd)}` : v === "london" ? `${pkt(s.london)}–${pkt(s.ny)}` : `${pkt(s.nyEnd)}–${pkt(s.london)}`; };
// Bounce Schedule: the sessions of its own schedule, on New York time (PKT winter): Asia 04:15-12:00, London 12:00-18:00,
// New York 18:00-02:45, pause 02:45-04:15 (Monday until 05:00, weekend) - New York 18:15-02:00 / 02:00-08:00 / 08:00-16:45
const nyLocal = (d: Date) => new Date(d.getTime() - (usSummer(d) ? 4 : 5) * 3600000);
const schedSessionOf = (iso: string): Session => {
  const ny = nyLocal(new Date(iso)), m = ny.getUTCHours() * 60 + ny.getUTCMinutes(), wd = ny.getUTCDay();
  const eve = (wd === 0 && m >= 19 * 60) || (wd >= 1 && wd <= 4 && m >= 18 * 60 + 15), day = wd >= 1 && wd <= 5 && m < 16 * 60 + 45;
  return eve ? "asian" : !day ? "pause" : m < 120 ? "asian" : m < 480 ? "london" : "newyork";
};
// New York minutes -> "4:15 AM" Pakistan time (today's US summer / winter time)
const nyToPkt = (nyMin: number) => { const off = usSummer(new Date()) ? 4 : 5, t = ((nyMin + (off + 5) * 60) % 1440 + 1440) % 1440, h = Math.floor(t / 60), mm = t % 60;
  return `${h % 12 || 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`; };
const schedRange = (v: Session) => v === "asian" ? `${nyToPkt(18 * 60 + 15)}–${nyToPkt(120)}` : v === "london" ? `${nyToPkt(120)}–${nyToPkt(480)}` : v === "newyork" ? `${nyToPkt(480)}–${nyToPkt(16 * 60 + 45)}` : `${nyToPkt(16 * 60 + 45)}–${nyToPkt(18 * 60 + 15)}`;
// the OB id in the key is the start time of the order block candle (ms)
/** Zone id: symbol, chart, side and the OB start time (unix ms - the number in the alert "id", e.g. 1796195040000_bs).
 *  The same order block gets the same id in every tab, so trades of the three strategies can be matched 1:1. */
const zoneId = (t: { key: string; symbol: string; tf: string; side: string }) => `${t.symbol}-${tfLabel(t.tf)}-${t.side.toUpperCase()}-${t.key.split("|").pop()}`;
const obTimeIso = (key: string) => { const v = Number(key.split("|").pop()); return Number.isFinite(v) && v > 1e12 ? new Date(v).toISOString() : null; };
const closedText = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) + " PKT";

/** source: "lux" = the OB Touch & Go script (TradingView History), "flux" = the Flux OB script (keys "FLUX|..."),
 *  "bounce" = the Bounce Back OB script (keys "BOUNCE|...", its own strategy: only the H1 ADX / trend pots P1-P3). */
export default function TvHistoryView({ source = "lux" }: { source?: "lux" | "flux" | "bounce" | "bsched" | "bgate" }) {
  // bsched = the Bounce Back Schedule script (keys "BSCHED|...": Bounce Back + session schedule / news pauses / P4)
  // bgate = the Bounce Gate script (Kaiser's Golden Gate v2.2, EXTENDED schedule: keys "BGXI|..."), same layout as Bounce Schedule + the gate log
  const gate = source === "bgate";
  const flux = source === "flux", sched = source === "bsched" || gate, bounce = source === "bounce" || sched, noLive = flux, lux = source === "lux";
  // MT5 EA trades shown next to each TradingView trade: Touch & Go = the live accounts, Bounce Back / Schedule = their demo EA
  // (told apart by the bot name the EA sends - "M5 Bounce Back (Demo.123)" / "M5 Bounce Schedule (Demo.123)" - or the
  // default magic in the ea_key: 9966 Bounce Back, 9977 Bounce Schedule; anything else = Touch & Go)
  const eaStrat = (magic: string, bot: string) => (/Golden (Break|Rebound|Reclaim)/i.test(bot) || ["9955", "9990", "9991", "9992"].includes(magic) ? "golden" : /Gate|Golden/i.test(bot) || ["9988", "9981", "9982", "9983"].includes(magic) ? "bgate" : /Bounce Schedule/i.test(bot) || magic === "9977" ? "bsched" : /Bounce Back/i.test(bot) || magic === "9966" ? "bounce" : "lux");
  const eaMagicOk = (magic: string, bot: string) => eaStrat(magic, bot) === source;
  const LIVE = bounce ? "Demo account" : "Live account";
  // lots table: Gate = one plan for every chart
  const PLAN: Record<string, number[]> = gate ? { all: GATE_LOTS } : LOT_PLAN;
  const planUsers = (k: string) => (gate ? "every chart" : PLAN_USERS[k]);
  // session of a trade: Bounce Schedule = its own schedule, by the OPEN time (the schedule gates entries); others = by the close
  const sessOfT = (t: TvTrade): Session => (sched ? schedSessionOf(t.openedAt ?? t.closedAt) : sessionOf(t.closedAt));
  const rangeOf = (v: Session) => (sched ? schedRange(v) : sessionRange(v));
  const NAME = flux ? "Flux OB History" : gate ? "Golden Gate History" : sched ? "Bounce Schedule History" : bounce ? "Bounce Back History" : "Touch & Go History";
  const [pot, setPot] = useState<"all" | "P1" | "P2" | "P3" | "P4">("all");
  const [trades, setTrades] = useState<TvTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [symbol, setSymbol] = useState("all");
  const [tf, setTf] = useState<string[]>([]);   // timeframes picked (multi select), empty = all
  const toggleTf = (v: string) => setTf((cur) => (v === "all" ? [] : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState(() => new Date(Date.now() + PKT - 7 * 86400000).toISOString().slice(0, 10));
  const [dTo, setDTo] = useState(pktToday);
  const [page, setPage] = useState(0);
  const [session, setSession] = useState<"all" | Session>("all");
  const [market, setMarket] = useState<"all" | "bullish" | "bearish" | "ranging">("all");
  // result filter: "sl" = every trade that ended on its SL (FAIL + WORKED then SL)
  const [res, setRes] = useState<"all" | "target" | "be" | "sl" | "closed">("all");
  const [trendF, setTrendF] = useState<"all" | "with" | "against">("all");
  const [live, setLive] = useState<Map<string, LiveTrade[]>>(new Map());
  // TradingView History tab: the Bounce Back / Bounce Schedule trades (their order blocks Touch & Go did not trade)
  const [otherRows, setOtherRows] = useState<TvTrade[]>([]);

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      const from = new Date(Date.now() - 400 * 86400000).toISOString();   // "All time": the last 400 days
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
      const data: Record<string, any>[] = [];
      let loadError: unknown = null;
      for (let off = 0; off < 20000; off += 1000) {
        const base = supabase.from("tv_trades").select("*").gte("closed_at", from);
        const res = await (flux ? base.like("key", "FLUX|%") : bounce ? base.like("key", gate ? "BGXI|%" : sched ? "BSCHED|%" : "BOUNCE|%") : base.not("key", "like", "FLUX|%").not("key", "like", "BG%").not("key", "like", "BOUNCE|%").not("key", "like", "BSCHED|%")).order("closed_at", { ascending: false }).range(off, off + 999);
        if (res.error) { loadError = res.error; break; }
        data.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      if (!alive) return;
      if (loadError) setError("Could not load the TradingView history.");
      // the live account trades of the same period (MT5 EA -> Trade History), matched by chart + order block
      // golden_info (Golden Gate EA exit profile log) only once the column exists - older databases load without it
      const eaSel = async (cols: string) => supabase.from("trade_entries").select(cols).not("ea_key", "is", null).gte("created_at", new Date(Date.now() - 33 * 86400000).toISOString()).limit(2000);
      let eaRes = noLive ? { data: [], error: null } : await eaSel("ea_key, bot_name, result, pips, profit_usd, trend, golden_info");
      if (!noLive && eaRes.error) eaRes = await eaSel("ea_key, bot_name, result, pips, profit_usd, trend");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
      const eaRows = (eaRes.data ?? []) as Record<string, any>[];
      const byKey = new Map<string, LiveTrade[]>();
      for (const r of eaRows) {
        const parts = String(r.ea_key).split("_"), m = /^M(\d+)$/.exec(parts[2] ?? "");
        if (parts.length < 5 || !m || !eaMagicOk(parts[1] ?? "", String(r.bot_name ?? ""))) continue;
        const golden = r.golden_info ? String(r.golden_info) : null, prof = golden ? golden.split("|")[0].replace(/^Golden /, "") + " · " : "";
        const lt: LiveTrade = { tf: m[1], obId: parts[3], account: prof + String(r.bot_name ?? parts[0]).replace(/^.*\((.*)\)$/, "$1"), result: String(r.result), pips: r.pips == null ? null : Number(r.pips), usd: r.profit_usd == null ? null : Number(r.profit_usd), trend: r.trend ? String(r.trend) : null, golden };
        const k = liveKey(lt.tf, lt.obId);
        byKey.set(k, [...(byKey.get(k) ?? []), lt]);
      }
      if (!alive) return;
      setLive(byKey);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
      const toTrade0 = (row: Record<string, any>): TvTrade => ({
        key: String(row.key), symbol: String(row.symbol), tf: String(row.tf), side: row.side === "sell" ? "sell" : "buy", closedAt: String(row.closed_at),
        result: (["target", "be", "worked", "fail", "closed", "blocked"].includes(String(row.result)) ? row.result : "fail") as Result,
        bestRun: row.best_run == null ? null : Number(row.best_run), runs: row.runs ? String(row.runs) : "", limits: row.entry ? String(row.entry).split(/\s*,\s*/) : [], stopLoss: row.stop_loss ? String(row.stop_loss) : "",
        takeProfit: row.take_profit ? String(row.take_profit) : "", tpHit: row.tp_hit == null ? null : Number(row.tp_hit), filled: row.filled == null ? null : Number(row.filled), maxMove: row.max_move == null ? null : Number(row.max_move), maxAgainst: row.max_against == null ? null : Number(row.max_against), trend: row.trend ? String(row.trend) : null, market: row.market ? String(row.market) : null, adx: row.adx == null ? null : Number(row.adx), afterSl: row.after_sl == null ? null : Number(row.after_sl), afterSlResult: row.after_sl_result ? String(row.after_sl_result) : null, openedAt: row.opened_at ? String(row.opened_at) : null, pot: row.pot ? String(row.pot) : null, exitPrice: row.exit_price == null ? null : Number(row.exit_price),
        reason: row.reason && !(row.reason === "REOPEN SKIP" && String(row.opened_at ?? row.closed_at) < RS_FROM) ? String(row.reason) : r4Taken(row) ? R4_TAKEN : null, er20: row.er20 == null ? null : Number(row.er20), rangeRatio: row.range_ratio == null ? null : Number(row.range_ratio),
        gateInfo: row.gate_info ? String(row.gate_info) : null, virtualInfo: row.virtual_info ? String(row.virtual_info) : null,
      });
      // Golden Gate: where TradingView had no 1-minute candles (NO 1-MIN DATA, blank, CLOSED 02:45 = $0, old script row) the
      // recalculated result and fill / touch minute, the same as the Golden Demos Bounce tab (recalc-data.ts)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
      const toTrade = (row: Record<string, any>): TvTrade => {
        const t = toTrade0(row);
        const rc = gate ? bounceRecalc(t.key, t.tf, t.openedAt ?? t.closedAt, t.virtualInfo) : null;
        const oldVer = gate ? olderVersion(t.virtualInfo ?? null) : undefined;
        if (rc) return { ...t, openedAt: rc.touch, virtualInfo: rc.v, recalc: rc.src, recalcGap: rc.gap, oldVer };
        const g = gate ? bounceGuard(t.key, t.tf, t.virtualInfo ?? null) : null;
        return g ? { ...t, virtualInfo: g.v, guardSrc: g.src, oldVer } : { ...t, oldVer };
      };
      setTrades((data ?? []).map(toTrade));
      if (lux) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
        const other: Record<string, any>[] = [];
        for (const pre of ["BOUNCE|%", "BSCHED|%"]) {
          for (let off = 0; off < 20000; off += 1000) {
            const r = await supabase.from("tv_trades").select("*").gte("closed_at", from).like("key", pre).order("closed_at", { ascending: false }).range(off, off + 999);
            if (r.error) break;
            other.push(...(r.data ?? []));
            if ((r.data ?? []).length < 1000) break;
          }
        }
        if (!alive) return;
        setOtherRows(other.map(toTrade));
      }
      setLoading(false);
    }
    // show what is stored at once, then pull the newest TradingView alerts from the bridge (a few seconds) and refresh
    load().then(() => fetch("/api/tv-sync", { method: "POST" })).catch(() => undefined).then(() => (alive ? load() : undefined));
    return () => { alive = false; };
  }, [flux, bounce, sched, noLive, lux, gate]);

  const symbols = useMemo(() => [...new Set(trades.map((t) => t.symbol))].sort(), [trades]);
  // every timeframe M1 .. H1 always has its button (also before it has trades), plus any other timeframe that has trades
  const tfs = useMemo(() => [...new Set([...ALL_TFS, ...trades.filter((t) => symbol === "all" || t.symbol === symbol).map((t) => t.tf)])].sort((a, b) => tfMinutes(a) - tfMinutes(b)), [trades, symbol]);
  // order blocks Bounce Back / Bounce Schedule traded but Touch & Go did not (TradingView History tab only), with why
  const missed = useMemo(() => {
    if (!lux || otherRows.length === 0) return [];
    const obOf = (t: TvTrade) => t.key.split("|").pop() ?? "";
    const tgKeys = new Set(trades.map((t) => `${t.symbol}|${t.tf}|${obOf(t)}`));
    const tgBy = new Map<string, TvTrade[]>();
    for (const t of trades) tgBy.set(`${t.symbol}|${t.tf}`, [...(tgBy.get(`${t.symbol}|${t.tf}`) ?? []), t]);
    const zones = new Map<string, { bb?: TvTrade; bs?: TvTrade }>();
    for (const o of otherRows) {
      const k = `${o.symbol}|${o.tf}|${obOf(o)}`;
      if (o.result === "blocked" || tgKeys.has(k)) continue;
      const z = zones.get(k) ?? {};
      if (o.key.startsWith("BSCHED|")) z.bs = o; else z.bb = o;
      zones.set(k, z);
    }
    return [...zones.values()].map((z) => {
      const t = (z.bb ?? z.bs)!, t0 = new Date(t.openedAt ?? t.closedAt).getTime(), tg = tgBy.get(`${t.symbol}|${t.tf}`) ?? [];
      const opened = tg.map((x) => new Date(x.openedAt ?? x.closedAt).getTime());
      const busy = tg.find((x) => new Date(x.openedAt ?? x.closedAt).getTime() <= t0 && t0 <= new Date(x.closedAt).getTime());
      const last = Math.max(...opened, 0), first = Math.min(...opened, Infinity);
      const why = tg.length === 0 ? `No Touch & Go alert on ${tfLabel(t.tf)}` : busy ? `Touch & Go trade running: ${zoneId(busy)}`
        : t0 > last + 12 * 3600000 ? `No Touch & Go trade on ${tfLabel(t.tf)} since ${closedText(new Date(last).toISOString())} - alert off?`
        : t0 < first ? `Before the Touch & Go ${tfLabel(t.tf)} data` : "Touch & Go had its limits on another (closer) order block";
      return { t, bb: z.bb, bs: z.bs, why };
    }).sort((a, b) => b.t.closedAt.localeCompare(a.t.closedAt));
  }, [lux, trades, otherRows]);
  // Closed trades (TradingView History tab): what Bounce Back / Bounce Schedule did on the same order block
  const otherBy = useMemo(() => {
    const by = new Map<string, { bb?: TvTrade; bs?: TvTrade }>();
    for (const o of otherRows) {
      const k = `${o.symbol}|${o.tf}|${o.key.split("|").pop()}`, z = by.get(k) ?? {};
      if (o.key.startsWith("BSCHED|")) { if (!z.bs || z.bs.result === "blocked") z.bs = o; } else if (!z.bb) z.bb = o;
      by.set(k, z);
    }
    // every trade of each strategy per chart (to tell why it did not take a Touch & Go order block)
    const chart = new Map<string, TvTrade[]>();
    for (const o of otherRows) if (o.result !== "blocked") { const k = `${o.key.startsWith("BSCHED|") ? "BS" : "BB"}|${o.symbol}|${o.tf}`; chart.set(k, [...(chart.get(k) ?? []), o]); }
    return { by, chart };
  }, [otherRows]);
  const otherOf = (t: TvTrade) => otherBy.by.get(`${t.symbol}|${t.tf}|${t.key.split("|").pop()}`) ?? {};
  // why Bounce Back (bs = false) / Bounce Schedule (bs = true) did not trade this Touch & Go order block
  const whyNot = (t: TvTrade, bs: boolean) => {
    const name = bs ? "Bounce Schedule" : "Bounce Back", tfl = tfLabel(t.tf), list = otherBy.chart.get(`${bs ? "BS" : "BB"}|${t.symbol}|${t.tf}`) ?? [];
    const at = (x: TvTrade) => new Date(x.openedAt ?? x.closedAt).getTime(), t0 = at(t);
    if (list.length === 0) return `No ${name} alert on ${tfl}`;
    const busy = list.find((x) => at(x) <= t0 && t0 <= new Date(x.closedAt).getTime());
    if (busy) return `${name} trade running: ${zoneId(busy)}`;
    const last = Math.max(...list.map(at)), first = Math.min(...list.map(at));
    if (t0 > last + 12 * 3600000) return `No ${name} trade on ${tfl} since ${closedText(new Date(last).toISOString())} - alert off?`;
    if (t0 < first) return `Before the ${name} ${tfl} data`;
    // the ADX pot at the Touch & Go fill (H1 ADX 20 / 25 / 40; Bounce Schedule also P1 min 26, P2 min 21 and its session schedule)
    const a = t.adx, w = t.trend === "with", adx = a == null ? "" : ` ADX ${a.toFixed(1)}`;
    if (a != null && t.trend) {
      const pot = a < 20 ? "SKIP RANGING" : w ? (a < 25 ? "SKIP TREND TOO WEAK" : bs && a < 26 ? "SKIP BELOW P1 MINIMUM" : a <= 40 ? "P1" : "SKIP OVEREXTENDED")
        : (bs && a < 21 ? "SKIP BELOW P2 MINIMUM" : a < 25 ? "P2" : a <= 40 ? "SKIP DONT FIGHT IT" : "P3");
      if (pot.startsWith("SKIP")) return `Pot closed: ${pot}${adx}`;
      const ses = sessOfT(t);
      if (bs && ses === "pause") return `Session pause${adx}`;
      if (bs && pot === "P2" && ses === "london") return `P2 NOT IN LONDON${adx}`;
      if (bs && pot === "P3" && ses === "newyork") return `P3 NOT IN NEW YORK${adx}`;
      return `Pot ${pot} open${adx} - ${name} had its limits on another order block`;
    }
    return `${name} had its limits on another order block`;
  };
  const otherCell = (t: TvTrade, x: TvTrade | undefined, bs: boolean) => {
    if (!x) return <td key={String(bs)} className="tv-why"><span className="tv-from">not traded</span><span className="entry-sub">{whyNot(t, bs)}</span></td>;
    const k = String(bs);
    if (x.result === "blocked") return <td key={k} className="tv-why"><span className="tv-from">not traded</span><span className="entry-sub">First touch blocked{x.reason ? `: ${x.reason}` : ""}</span></td>;
    const p = money(x).pl;
    return <td key={k} className={p == null ? "" : p > 0 ? "positive" : p < 0 ? "negative" : ""}><span className={`pill ${RESULT_TONE[x.result]}`}>{RESULT_LABELS[x.result]}</span>{p != null && <span className="entry-sub"><b>{usd(p)}</b></span>}{x.pot && <span className="entry-sub">{x.pot}</span>}{x.limits[0] && <span className="entry-sub">E1 {x.limits[0]}</span>}</td>;
  };
  const [shown, shownBlocked, shownMissed] = useMemo(() => {
    const today = pktMidnight(Date.now());
    const [from, to] = days === "today" ? [today, Infinity] : days === "yesterday" ? [today - 86400000, today]
      : days === "all" ? [0, Infinity] : days === "month" ? [pktMonthStart(0), Infinity] : days === "lastmonth" ? [pktMonthStart(1), pktMonthStart(0)]
      : days === "custom" ? [dFrom ? pktDayStart(dFrom) : 0, dTo ? pktDayStart(dTo) + 86400000 : Infinity] : [Date.now() - Number(days) * 86400000, Infinity];
    const pass = (t: TvTrade) => (symbol === "all" || t.symbol === symbol) && (tf.length === 0 || tf.includes(t.tf)) && (session === "all" || sessOfT(t) === session) && (market === "all" || t.market === market) && (trendF === "all" || t.trend === trendF) && (pot === "all" || t.pot === pot) && new Date(t.closedAt).getTime() >= from && new Date(t.closedAt).getTime() < to;
    // "blocked" = an order block NOT traded (Bounce Schedule first touch rule): never a trade, listed apart (only with result "All")
    return [trades.filter((t) => t.result !== "blocked" && pass(t) && (res === "all" || (res === "sl" ? t.result === "fail" || t.result === "worked" : t.result === res))),
      res === "all" ? trades.filter((t) => t.result === "blocked" && pass(t)) : [],
      res === "all" ? missed.filter((m) => pass(m.t)) : []];
  }, [trades, missed, symbol, tf, days, dFrom, dTo, session, market, res, trendF, pot]);
  // back to page 1 whenever the filters change
  useEffect(() => { setPage(0); }, [symbol, tf, days, dFrom, dTo, session, market, res, trendF, pot]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pageRows = shown.slice(Math.min(page, pages - 1) * PAGE, Math.min(page, pages - 1) * PAGE + PAGE);
  const count = (r: Result) => shown.filter((t) => t.result === r).length;
  const wins = count("target") + count("be");
  const winMoves = shown.filter((t) => t.result === "target" || t.result === "be").map((t) => maxMove(t)?.pips).filter((v): v is number => v != null);
  const moneyOf = useMemo(() => new Map(shown.map((t) => { return [t.key, money(t)]; })), [shown]);
  const totalPl = shown.reduce((sum, t) => sum + (moneyOf.get(t.key)?.pl ?? 0), 0);
  const liveOf = (t: TvTrade) => /XAU|GOLD/.test(t.symbol) ? live.get(liveKey(t.tf, t.key.split("|").pop() ?? "")) ?? [] : [];
  const liveShown = shown.flatMap(liveOf);
  const liveTotal = liveShown.reduce((sum, l) => sum + (l.usd ?? 0), 0);
  const avgRun = winMoves.length ? winMoves.reduce((sum, v) => sum + v, 0) / winMoves.length : null;

  // Kaiser's gate log columns (Excel, Gate tab)
  const GATE_COLS: [string, number][] = [["candle time UTC", 19], ["touch time UTC", 19], ["e (H1 trend)", 7], ["gap14", 7], ["gap50", 7], ["struct M30", 7], ["struct H1", 7], ["fast M15", 7], ["fast H1", 7], ["fast", 6], ["M30 EMA9/21", 8], ["zone break", 7], ["rule fired", 12], ["trend used", 8], ["gate pot", 7], ["decision", 8], ["gate reason", 50], ["virtual result", 15], ["virtual P/L Golden Strike (USD)", 14], ["virtual P/L Golden Split (USD)", 14], ["virtual P/L Golden Run (USD)", 14], ["virtual P/L Golden Guard (USD, M1-M6)", 14], ["Golden Guard exit time UTC", 19], ["virtual result source", 34],
    ["exit time UTC (virtual, last part closed)", 19], ["H4 trend at entry", 8], ["H1 against H4 (closed H1 candles in a row)", 11], ["Rule 1 skip (Monday start, H4 against)", 11], ["Rule 3 would skip", 10], ["Rule 4 would take (RANGING skips)", 11], ["Day's open (Rule 4)", 10]];
  // candle time | touch time (real first touch of E1 / E1 fill) | gate log | virtual result at 1 lot (Strike / Split / Run)
  const gateCells = (t: TvTrade): (string | number)[] => {
    const g = gateOf(t.gateInfo), v = (t.virtualInfo ?? "").split("|"), iso = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
    const touchIso = t.openedAt ?? t.closedAt, touchMs = new Date(touchIso).getTime(), tfMs = tfMinutes(t.tf) * 60000;
    // older rows (before the virtual log): the candle open from the touch time
    const candle = /^\d{9,11}$/.test(v[0] ?? "") ? iso(Number(v[0]) * 1000) : tfMs > 0 && tfMs <= 3600000 ? iso(Math.floor(touchMs / tfMs) * tfMs) : "";
    const vn = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : "");
    const virt = [v[1] ?? "", vn(v[2]), vn(v[3]), vn(v[4]), vn(v[6]), /^\d{9,11}$/.test(v[7] ?? "") ? iso(Number(v[7]) * 1000) : "", v[1] ? bounceSource(t) : ""];
    // Kaiser 9 Dec: exit time, H4 trend at entry, Rule 1 / Rule 3 (rows from Golden_Bounce v1.37 on)
    const sd = t.side === "buy" ? 1 : -1, h4 = g && g.h4 !== "" ? Number(g.h4) : null, r3 = g && g.r3 !== "" ? Number(g.r3) : null;
    const rules = [/^\d{9,11}$/.test(v[5] ?? "") ? iso(Number(v[5]) * 1000) : "", h4 === 1 ? "up" : h4 === -1 ? "down" : "", r3 ?? "",
      (t.reason ?? "").includes("MONDAY START") || g?.r1 === "1" ? "yes" : g?.r1 === "0" ? "no" : "",
      h4 == null || r3 == null || !g ? "" : g.trendUsed === sd && h4 === -sd && r3 >= 48 ? "yes" : "no",
      // Kaiser 9 Dec Rule 4: only zones skipped as RANGING (H1 ADX below 20) get yes / no; "taken" = traded by Rule 4 (v1.38 on)
      t.reason === R4_TAKEN ? "taken" : /^SKIP RANGING/.test(t.reason ?? "") && g ? (g.r4 === "1" ? "yes" : g.r4 === "0" ? "no" : "") : "", g?.dop ? Number(g.dop) : ""];
    return g ? [candle, iso(touchMs), g.e, g.gap14, g.gap50, g.structM30, g.structH1, g.fastM15, g.fastH1, g.fast, g.m30Sig, g.zoneBreak, g.rule, g.trendUsed, g.pot, g.decision, g.reason, ...virt, ...rules]
      : [candle, iso(touchMs), ...Array(15).fill(""), ...virt, ...rules];
  };
  // the trades now shown (all filters) as an Excel file (.xlsx); exceljs is loaded only when the button is clicked
  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    // sheet 1: the summary boxes of the page + the filters used
    const sum = wb.addWorksheet("Summary");
    sum.columns = [{ width: 28 }, { width: 22 }];
    const dayLabel = days === "custom" ? `${dFrom || "…"} to ${dTo || "…"}` : DAY_OPTIONS.find((d) => d.value === days)?.label ?? days;
    const rows: [string, string | number][] = [
      [NAME, `exported ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi" })} PKT`],
      ["", ""],
      ["Filters", ""],
      ["Symbol", symbol === "all" ? "All" : symbol], ["Timeframe", tf.length === 0 ? "All" : [...tf].sort((a, b) => tfMinutes(a) - tfMinutes(b)).map(tfLabel).join(", ")], ["Time", dayLabel],
      ["Session", session === "all" ? "All" : SESSION_LABELS[session]], ["Market", market === "all" ? "All" : market[0].toUpperCase() + market.slice(1)],
      ["Result", res === "all" ? "All" : res === "sl" ? "SL hit" : RESULT_LABELS[res]], ["Trend", trendF === "all" ? "All" : trendF === "with" ? "With trend" : "Against trend"], ...(bounce ? [["Pot", pot === "all" ? "All" : pot] as [string, string]] : []),
      ["", ""],
      ["Results", ""],
      ["Trades", shown.length], ["Target", count("target")], ["BE after TP", count("be")], ["Worked then SL", count("worked")], ["Fail (SL)", count("fail")],
      ["Win rate", shown.length ? `${Math.round((wins / shown.length) * 100)}%` : "—"],
      ["Total P/L (USD, lots per chart)", shown.length ? Math.round(totalPl * 100) / 100 : "—"],
      [`${LIVE} P/L (${liveShown.length} trades, USD)`, liveShown.length ? Math.round(liveTotal * 100) / 100 : "—"],
      ["Avg max move (wins)", avgRun == null ? "—" : `+${avgRun.toFixed(1)}p`],
      ["", ""],
      ["Lots per chart", LEVELS.join(" · ")],
      ...Object.entries(PLAN).map(([k, v]): [string, string] => [planUsers(k), `${v.map(lotText).join(" · ")} = ${lotText(v.reduce((x, y) => x + y, 0))}`]),
    ];
    for (const r of rows) sum.addRow(r);
    sum.getRow(1).font = { bold: true, size: 14 };
    for (const r of [3, 12, 23]) sum.getRow(r).font = { bold: true, color: { argb: "FF1B7F4B" } };
    for (const r of [19, 20]) { const c = sum.getRow(r).getCell(2); if (typeof c.value === "number") { c.numFmt = "#,##0.00"; c.font = { bold: true, color: { argb: c.value >= 0 ? "FF1B7F4B" : "FFC0392B" } }; } }
    const ws = wb.addWorksheet(NAME, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      ["Closed (PKT)", 18], ["Opened - E1 filled (PKT)", 18], ["OB time (PKT)", 18], ["Symbol", 9], ["Chart", 7], ["Session", 10], ["Side", 6], ["Result", 15], ["Trend", 9], ["Market", 9], ["H1 ADX", 8],
      ["Levels filled", 11], ["E1", 10], ["E2", 10], ["E3", 10], ["E4", 10], ["SL", 10], ["Take profit", 34], ["TPs hit", 7],
      ["P/L (USD, lots per chart)", 14], [`${LIVE} P/L (USD)`, 14], ["Max move (pips)", 11], ["Max move from", 9], ["Max move price", 12], ["Max move profit (USD)", 14],
      ["Max against (pips)", 11], ["Max against price", 12], ["After SL beyond E4 (pips)", 13], ["After SL: TP1 reached", 12], ["Max profit before SL (USD)", 15], ["Runs", 48], ...(bounce ? [["ADX pot", 8]] : []), ["Zone ID (same in every tab)", 30],
      ...(sched ? [["Traded", 7], ["Not traded: why (first touch)", 40], ["ER20", 7], ["Range ratio", 8], ["Quiet choppy day", 9]] : []),
      ...(gate ? [...GATE_COLS, ["Tag", 14] as [string, number]] : []),
      ...(lux ? [["Traded by Touch & Go", 9], ["Bounce Back result", 40], ["Bounce Back P/L (USD)", 13], ["Bounce Schedule result", 40], ["Bounce Schedule P/L (USD)", 13], ["Why Touch & Go did not trade it", 50]] : []),
    ].map(([header, width]) => ({ header: String(header), width: Number(width) }));
    const colOf = (h: string) => ws.columns.findIndex((c) => c.header === h);
    const num = (v: string | undefined) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : v ?? "");
    for (const t of shown) {
      const n = filledOf(t), m = moneyOf.get(t.key), mv = maxMove(t), ag = against(t, n), lv = liveOf(t);
      const trend = t.trend ?? (/against/i.test(lv.find((l) => l.trend)?.trend ?? "") ? "against" : lv.some((l) => l.trend) ? "with" : "");
      const ob = obTimeIso(t.key);
      const row = ws.addRow([closedText(t.closedAt).replace(" PKT", ""), t.openedAt ? closedText(t.openedAt).replace(" PKT", "") : "", ob ? closedText(ob).replace(" PKT", "") : "", t.symbol, tfLabel(t.tf), SESSION_LABELS[sessOfT(t)], t.side.toUpperCase(), RESULT_LABELS[t.result], trend, t.market ?? "", t.adx ?? "",
        slotsText(slotsOf(t, n)), num(t.limits[0]), num(t.limits[1]), num(t.limits[2]), num(t.limits[3]), num(t.stopLoss), t.takeProfit, t.tpHit ?? "",
        m?.pl == null ? "" : Math.round(m.pl * 100) / 100, lv.length ? Math.round(lv.reduce((sum, l) => sum + (l.usd ?? 0), 0) * 100) / 100 : "",
        mv?.pips ?? "", mv ? `E${mv.lvl}` : "", mv ? Number(priceText(t.symbol, mv.price)) : "", mv ? Math.round(mv.usd * 100) / 100 : "",
        ag?.pips ?? "", ag ? Number(priceText(t.symbol, ag.price)) : "", t.afterSlResult === "over" ? "70+" : t.afterSl ?? "", t.afterSlResult === "tp1" ? "yes" : t.afterSlResult === "over" ? "no" : "", m?.peak == null ? "" : Math.round(m.peak * 100) / 100, t.runs, ...(bounce ? [t.pot ?? ""] : []), zoneId(t),
        ...(sched ? [t.reason === "REOPEN SKIP" ? "paper (reopen skip)" : "yes", "", t.er20 ?? "", t.rangeRatio ?? "", quietOf(t)] : []), ...(gate ? [...gateCells(t), t.reason === "REOPEN SKIP" ? "reopen skip" : ""] : []), ...(lux ? (() => { const o = otherOf(t), r = (x: TvTrade | undefined, bs: boolean) => !x ? `not traded: ${whyNot(t, bs)}` : x.result === "blocked" ? `not traded: first touch blocked: ${x.reason ?? ""}` : RESULT_LABELS[x.result], pl = (x?: TvTrade) => { const p = x && x.result !== "blocked" ? money(x).pl : null; return p == null ? "" : Math.round(p * 100) / 100; };
          return ["yes", r(o.bb, false), pl(o.bb), r(o.bs, true), pl(o.bs), ""]; })() : [])]);
      for (const ci of [20]) { const pl = row.getCell(ci); if (typeof pl.value === "number") pl.font = { color: { argb: pl.value >= 0 ? "FF1B7F4B" : "FFC0392B" } }; }
      row.getCell(8).font = { color: { argb: t.result === "fail" ? "FFC0392B" : t.result === "worked" ? "FFB9770E" : "FF1B7F4B" } };
    }
    // Golden Gate: one row per demo-account trade with its exit profile (THE GOLDEN TARGETS, Kaiser 4 Dec)
    if (gate) {
      const gs = wb.addWorksheet("Golden Targets", { views: [{ state: "frozen", ySplit: 1 }] });
      gs.columns = [["Account", 18], ["Exit profile", 13], ["Chart", 7], ["Side", 6], ["Zone ID (same in every tab)", 30], ["Opened - E1 filled (PKT)", 18], ["E1", 10], ["SL", 10], ["Take profit", 30],
        ["TP1 time UTC", 19], ["TP1 price", 10], ["Exit time UTC", 19], ["Exit price", 10], ["Exit reason", 12], ["P/L first half (USD)", 13], ["P/L second half (USD)", 13],
        ["Golden Run: second half at TP2 would have made (USD)", 18], ["P/L total incl. markers (USD)", 14],
        ["Virtual Golden Strike (USD)", 14], ["Virtual Golden Split (USD)", 14], ["Zone depth d ($)", 9], ["Session", 10], ["Largest move for, to the daily close ($)", 14], ["Largest move against, to the daily close ($)", 14], ["Repeat flag", 7],
        ["Virtual Run with the zone stop (USD)", 14], ["Virtual 100-pip stop on an M5 close (USD)", 14], ["Virtual 100-pip stop on touch (USD)", 14], ["Stop traded", 13], ["M5 close beyond the 100-pip stop (pips)", 12], ["Virtual exit reasons (Run zone; Strike; Split; M5 close; touch)", 50]].map(([header, width]) => ({ header: String(header), width: Number(width) }));
      const utc = (x?: string) => (x && /^\d{9,11}$/.test(x) ? new Date(Number(x) * 1000).toISOString().slice(0, 19).replace("T", " ") : "");
      const nm = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : x ?? "");
      for (const t of shown) for (const l of liveOf(t)) {
        const g = (l.golden ?? "").split("|");
        const row = gs.addRow([l.account.replace(/^.*· /, ""), g[0] ?? "", tfLabel(t.tf), t.side.toUpperCase(), zoneId(t), t.openedAt ? closedText(t.openedAt).replace(" PKT", "") : "", nm(t.limits[0]), nm(t.stopLoss), t.takeProfit,
          utc(g[1]), nm(g[2]), utc(g[3]), nm(g[4]), g[5] ?? (l.result === "open" ? "OPEN" : ""), nm(g[6]), nm(g[7]), nm(g[8]), l.usd ?? "",
          nm(g[9]), nm(g[10]), nm(g[11]), g[12] ?? "", nm(g[13]), nm(g[14]), g[15] === "1" ? "yes" : g[15] === "0" ? "no" : "",
          nm(g[16]), nm(g[17]), nm(g[18]), g[19] ?? "", nm(g[20]), g[21] ?? ""]);
        for (const ci of [15, 16, 17, 18, 19, 20, 26, 27, 28]) { const c = row.getCell(ci); if (typeof c.value === "number") c.font = { color: { argb: c.value >= 0 ? "FF1B7F4B" : "FFC0392B" } }; }
      }
    }
    // order blocks NOT traded (first touch blocked): same columns, "Traded" = no + why; the first touch in "Opened"
    for (const t of shownBlocked) {
      const v: (string | number)[] = ws.columns.map(() => "");
      const set = (h: string, x: string | number | null | undefined) => { const i = colOf(h); if (i >= 0 && x != null) v[i] = x; };
      const ob = obTimeIso(t.key);
      set("Opened - E1 filled (PKT)", closedText(t.closedAt).replace(" PKT", "")); set("OB time (PKT)", ob ? closedText(ob).replace(" PKT", "") : "");
      set("Symbol", t.symbol); set("Chart", tfLabel(t.tf)); set("Session", SESSION_LABELS[sessOfT(t)]); set("Side", t.side.toUpperCase()); set("Result", RESULT_LABELS.blocked);
      set("Trend", t.trend ?? ""); set("Market", t.market ?? ""); set("H1 ADX", t.adx); ["E1", "E2", "E3", "E4"].forEach((h, k) => set(h, num(t.limits[k]))); set("SL", num(t.stopLoss)); set("Take profit", t.takeProfit);
      set("ADX pot", t.pot ?? ""); set("Zone ID (same in every tab)", zoneId(t)); set("Traded", "no"); set("Not traded: why (first touch)", t.reason ?? ""); set("ER20", t.er20); set("Range ratio", t.rangeRatio); set("Quiet choppy day", quietOf(t));
      if (gate) gateCells(t).forEach((x, k) => set(String(GATE_COLS[k][0]), x));
      const row = ws.addRow(v);
      row.font = { color: { argb: "FF7F8C8D" } };
    }
    // order blocks Touch & Go did not trade (Bounce Back / Bounce Schedule did): "Traded by Touch & Go" = no, their results + why
    for (const { t, bb, bs, why } of shownMissed) {
      const v: (string | number)[] = ws.columns.map(() => "");
      const set = (h: string, x: string | number | null | undefined) => { const i = colOf(h); if (i >= 0 && x != null) v[i] = x; };
      const ob = obTimeIso(t.key), pl = (x?: TvTrade) => { const p = x ? money(x).pl : null; return p == null ? "" : Math.round(p * 100) / 100; };
      set("Opened - E1 filled (PKT)", t.openedAt ? closedText(t.openedAt).replace(" PKT", "") : ""); set("OB time (PKT)", ob ? closedText(ob).replace(" PKT", "") : "");
      set("Symbol", t.symbol); set("Chart", tfLabel(t.tf)); set("Session", SESSION_LABELS[sessOfT(t)]); set("Side", t.side.toUpperCase()); set("Result", "NOT TRADED");
      set("Trend", t.trend ?? ""); set("Market", t.market ?? ""); set("H1 ADX", t.adx); ["E1", "E2", "E3", "E4"].forEach((h, k) => set(h, num(t.limits[k]))); set("SL", num(t.stopLoss));
      set("Zone ID (same in every tab)", zoneId(t)); set("Traded by Touch & Go", "no");
      set("Bounce Back result", bb ? RESULT_LABELS[bb.result] : "-"); set("Bounce Back P/L (USD)", pl(bb)); set("Bounce Schedule result", bs ? RESULT_LABELS[bs.result] : "-"); set("Bounce Schedule P/L (USD)", pl(bs));
      set("Why Touch & Go did not trade it", why);
      ws.addRow(v).font = { color: { argb: "FF7F8C8D" } };
    }
    for (const c of [20, 21, 25, 30]) ws.getColumn(c).numFmt = "#,##0.00";
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF14382C" } };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
    const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${flux ? "flux" : gate ? "golden-gate" : sched ? "bounce-schedule" : bounce ? "bounce-back" : "touch-and-go"}-history-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return <main className="dark-theme tv-wide">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">{flux ? "TRADINGVIEW · FLUX OB" : gate ? "TRADINGVIEW · BOUNCE GATE · EX-GGv2.2" : sched ? "TRADINGVIEW · BOUNCE BACK SCHEDULE" : bounce ? "TRADINGVIEW · BOUNCE BACK OB" : "TRADINGVIEW · OB TOUCH & GO"}</p>
      <h1>{flux ? <>Flux OB <span>History</span></> : gate ? <>Golden Gate <span>History</span></> : sched ? <>Bounce Schedule <span>History</span></> : bounce ? <>Bounce Back <span>History</span></> : <>Touch &amp; Go <span>History</span></>}</h1><p className="subhead">{sched ? "Every trade the Bounce Back Schedule script closed (Bounce Back with the session schedule - Asia P1-P4, London P1 P3, New York P1 P2, pause 02:45-04:15 PKT - news pauses, pot P4 and every trade closed at 02:45 PKT; not traded by the EA)." : bounce ? "Every trade the Bounce Back OB script closed (its own strategy: an order block is traded only in an H1 ADX / trend pot - P1 with trend ADX 25-40, P2 against trend ADX 20-25, P3 against trend ADX above 40; not traded by the EA)." : flux ? "Every trade the OB TouchGo Flux script (Flux Volumized order blocks only, not traded by the EA) closed in the last month." : "Every trade the TradingView OB Touch & Go script closed in the last month."} P/L with the lots below for every chart (M5 and M12 use the M10 lots, M30 and H1 the M20 lots; E1.5 = halfway between E1 and E2; E1 → TP1, E1.5 + E2 → TP2, E2.5 + E3 → TP3, E3.5 + E4 → TP4).</p></div></section>

    {!flux && <StrategyBox k={gate ? "bgate" : sched ? "bsched" : bounce ? "bounce" : "lux"} />}

    <section className="table-card tv-lots-card" aria-label="Lots per chart">
      <div className="table-wrap"><table className="tv-lots"><thead><tr><th></th>{LEVELS.map((l) => <th key={l}>{l}</th>)}<th>Total</th></tr></thead>
        <tbody>{Object.entries(PLAN).map(([k, v]) => <tr key={k}><th>{gate ? "All" : tfLabel(k)}<span className="tv-lots-for">{planUsers(k)}</span></th>
          {v.map((x, i) => <td key={i}><span className={x >= 0.5 ? "tv-lot-big" : x >= 0.2 ? "tv-lot-mid" : "tv-lot-low"}>{lotText(x)}</span></td>)}
          <td><b>{lotText(v.reduce((x, y) => x + y, 0))}</b></td></tr>)}</tbody></table></div>
    </section>

    <section className="history-filters" aria-label="TradingView history filters">
      <fieldset className="time-filter"><legend>Symbol</legend><div className="time-filter-buttons">
        {["all", ...symbols].map((s) => <button key={s} type="button" className={symbol === s ? "active" : ""} aria-pressed={symbol === s} onClick={() => { setSymbol(s); setTf([]); }}>{s === "all" ? "All" : s}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Timeframe (pick several)</legend><div className="time-filter-buttons">
        {["all", ...tfs].map((v) => { const on = v === "all" ? tf.length === 0 : tf.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleTf(v)}>{v === "all" ? "All" : tfLabel(v)}</button>; })}
        {TF_GROUPS.map(([label, g]) => { const on = tf.length === g.length && g.every((x) => tf.includes(x)); return <button key={label} type="button" className={`tv-tf-group${on ? " active" : ""}`} aria-pressed={on} onClick={() => setTf(on ? [] : g)}>{label}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {DAY_OPTIONS.map(({ value, label }) => <button key={value} type="button" className={days === value ? "active" : ""} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
        {days === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Session</legend><div className="time-filter-buttons">
        {(["all", "asian", "london", "newyork"] as const).map((v) => <button key={v} type="button" className={session === v ? "active" : ""} aria-pressed={session === v} onClick={() => setSession(v)} title={v === "all" ? undefined : `${SESSION_LABELS[v]}: ${rangeOf(v)} Pakistan time`}>{v === "all" ? "All" : <>{SESSION_LABELS[v]}<span className="tv-range">{rangeOf(v)}</span></>}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Market</legend><div className="time-filter-buttons">
        {(["all", "bullish", "bearish", "ranging"] as const).map((v) => <button key={v} type="button" className={market === v ? "active" : ""} aria-pressed={market === v} onClick={() => setMarket(v)}>{v === "all" ? "All" : v[0].toUpperCase() + v.slice(1)}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Result</legend><div className="time-filter-buttons">
        {([["all", "All"], ["target", "Target"], ["be", "BE after TP"], ["sl", "SL hit"], ...(sched ? [["closed", "Closed 02:45"] as const] : [])] as const).map(([v, label]) => <button key={v} type="button" className={res === v ? "active" : ""} aria-pressed={res === v} onClick={() => setRes(v)}>{label}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Trend</legend><div className="time-filter-buttons">
        {([["all", "All"], ["with", "With trend"], ["against", "Against trend"]] as const).map(([v, label]) => <button key={v} type="button" className={trendF === v ? "active" : ""} aria-pressed={trendF === v} onClick={() => setTrendF(v)}>{label}</button>)}
      </div></fieldset>
      {bounce && <fieldset className="time-filter"><legend>ADX pot</legend><div className="time-filter-buttons">
        {([["all", "All"], ["P1", "P1 with trend"], ["P2", "P2 fade weak"], ["P3", "P3 exhaustion"], ...(sched ? [["P4", "P4 weak trend"] as const] : [])] as const).map(([v, label]) => <button key={v} type="button" className={pot === v ? "active" : ""} aria-pressed={pot === v} onClick={() => setPot(v)}>{label}</button>)}
      </div></fieldset>}
    </section>

    <section className={`stats tv-stats${noLive ? " tv-stats-8" : ""}`} aria-label="TradingView results">
      <article><span>Trades</span><strong>{shown.length}</strong></article>
      <article><span>Target</span><strong className="positive">{count("target")}</strong></article>
      <article><span>BE after TP</span><strong>{count("be")}</strong></article>
      <article><span>Worked then SL</span><strong>{count("worked")}</strong></article>
      <article><span>Fail (SL)</span><strong className="negative">{count("fail")}</strong></article>
      <article><span>Win rate</span><strong>{shown.length ? `${Math.round((wins / shown.length) * 100)}%` : "—"}</strong></article>
      <article><span>Total P/L (lots per chart)</span><strong className={totalPl > 0 ? "positive" : totalPl < 0 ? "negative" : ""}>{shown.length ? usd(totalPl) : "—"}</strong></article>
      {!noLive && <article><span>{LIVE} P/L ({liveShown.length} trades)</span><strong className={liveTotal > 0 ? "positive" : liveTotal < 0 ? "negative" : ""}>{liveShown.length ? usd(liveTotal) : "—"}</strong></article>}
      <article><span>Avg max move (wins)</span><strong>{avgRun == null ? "—" : `+${avgRun.toFixed(1)}p`}</strong></article>
    </section>

    {error && <p className="notice">{error}</p>}
    <section className="table-card">
      <div className="table-title"><h2>Closed trades</h2><span className="tv-title-right">{loading ? "Loading…" : `${shown.length} trade${shown.length === 1 ? "" : "s"}`}<button type="button" className="tv-export" disabled={!shown.length && !shownBlocked.length && !shownMissed.length} onClick={() => { exportExcel().catch(() => setError("Could not make the Excel file.")); }}>Export Excel</button></span></div>
      <div className="table-wrap"><table className="entries-table tv-table"><thead><tr><th>Closed (Pakistan time) / Opened / OB time / Chart / Session</th><th>Side / Result / Trend / Market</th><th>Entries (✓ filled) / SL</th><th>Take Profit</th><th>P/L (lots per chart)</th>{!noLive && <th>{LIVE} (MT5)</th>}<th>Max Move / Profit</th><th>Max Against (after last entry)</th><th>Max Profit before SL</th>{lux && <><th>Bounce Back (lots per chart)</th><th>Bounce Schedule (lots per chart)</th></>}<th>Runs (pips per entry)</th></tr></thead>
        <tbody>{shown.length === 0 ? <tr><td className="empty" colSpan={(noLive ? 9 : 10) + (lux ? 2 : 0)}>{loading ? "Loading…" : "No TradingView trades in this period yet."}</td></tr> : pageRows.map((t) => {
          const n = filledOf(t), m = moneyOf.get(t.key), mv = maxMove(t), ag = against(t, n), lv = liveOf(t);
          const trend = t.trend ?? (/against/i.test(lv.find((l) => l.trend)?.trend ?? "") ? "against" : lv.some((l) => l.trend) ? "with" : null);
          const lvUsd = lv.reduce((sum, l) => sum + (l.usd ?? 0), 0);
          return <tr key={t.key}>
            <td><b>{closedText(t.closedAt)}</b>{t.openedAt && <span className="entry-sub tv-opened">Opened: {closedText(t.openedAt)}</span>}{obTimeIso(t.key) && <span className="entry-sub tv-obtime">OB: {closedText(obTimeIso(t.key)!)}</span>}<span className="entry-sub">{t.symbol} · {tfLabel(t.tf)}</span><span className="entry-sub tv-session">{SESSION_LABELS[sessOfT(t)]} session</span></td>
            <td><span className={`pill ${t.side === "buy" ? "gain" : "loss"}`}>{t.side === "buy" ? "BUY" : "SELL"}</span><span className="cell-stack"><span className={`pill ${RESULT_TONE[t.result]}`}>{RESULT_LABELS[t.result]}</span></span>{trend && <span className={`entry-sub ${trend === "with" ? "positive" : "negative"}`}>{trend === "with" ? "With trend" : "Against trend"}</span>}{t.market && <span className={`entry-sub tv-mkt-${t.market}`}>{t.market === "bullish" ? "Bullish market" : t.market === "bearish" ? "Bearish market" : "Ranging market"}{t.adx != null && ` · ADX ${t.adx.toFixed(1)}`}</span>}{t.pot && <span className={`entry-sub tv-pot tv-pot-${t.pot.toLowerCase()}`}>{t.pot === "P1" ? "P1 · with trend" : t.pot === "P2" ? "P2 · fade weak trend" : t.pot === "P3" ? "P3 · exhaustion fade" : "Skip pot"}</span>}{gate && (() => { const g = gateOf(t.gateInfo); return g ? <span className="entry-sub tv-gate">Gate {g.rule || "NONE"} · trend {dirText(g.trendUsed)}{g.trendUsed !== g.e ? " (flipped)" : ""}</span> : null; })()}{sched && t.er20 != null && <span className={`entry-sub${quietOf(t) === "YES" ? " negative" : ""}`}>ER20 {t.er20.toFixed(3)} · range {t.rangeRatio == null ? "—" : t.rangeRatio.toFixed(2)}{quietOf(t) === "YES" ? " · quiet choppy" : ""}</span>}</td>
            <td className="tv-levels">{(() => { const k = slotsOf(t, n), lims = t.limits.map(Number), lots = lotsOf(t); return <><span className="pill tv-active">{slotsText(k)} active</span>
              {LEVELS.map((l, i) => { const p = slotPrice(lims, i); return Number.isFinite(p) && lots[i] > 0 ? <span key={l} className={`entry-sub ${i < k ? "tv-lvl-on" : "tv-lvl-off"}`}>{i < k ? "✓" : "·"} {l} {priceText(t.symbol, p)} <span className="tv-from">{lotText(lots[i])}</span></span> : null; })}</>; })()}
              {t.stopLoss && <span className="entry-sub negative">SL {t.stopLoss}</span>}</td>
            <td className={`tv-tps ${t.takeProfit ? "positive" : ""}`}>{t.takeProfit ? t.takeProfit.split(/\s*\/\s*/).map((tp, k) => <span key={k} className="entry-sub">TP{k + 1} {tp}</span>) : "—"}</td>
            <td className={m?.pl == null ? "" : m.pl > 0 ? "positive" : m.pl < 0 ? "negative" : ""}>{m?.pl == null ? "—" : <b>{usd(m.pl)}</b>}</td>
            {!noLive && <td className={lv.length === 0 ? "" : lvUsd > 0 ? "positive" : lvUsd < 0 ? "negative" : ""}>{lv.length === 0 ? <span className="tv-from">not traded</span> : <><b>{usd(lvUsd)}</b>{lv.map((l, k) => <span key={k} className="entry-sub">{LIVE_RESULT[l.result] ?? l.result}{l.pips == null ? "" : ` ${l.pips > 0 ? "+" : ""}${l.pips}p`} · {l.account}</span>)}</>}</td>}
            <td className={mv && mv.pips > 0 ? "positive" : ""}>{mv == null ? "—" : <><b>{mv.pips >= 0 ? "+" : ""}{mv.pips}p</b> <span className="tv-from">from E{mv.lvl}</span><span className="entry-sub">Price {priceText(t.symbol, mv.price)}</span><span className="entry-sub">{slotsText(2 * mv.lvl - 1)} open: {usd(mv.usd)}</span></>}</td>
            <td className={ag && ag.pips > 0 ? "negative" : ""}>{ag == null ? "—" : <><b>-{ag.pips}p</b> <span className="tv-from">{t.side === "buy" ? "below" : "above"} E{n}</span><span className="entry-sub">Price {priceText(t.symbol, ag.price)}{(() => { const sl = Number(t.stopLoss); const hit = (t.result === "fail" || t.result === "worked") && Number.isFinite(sl) && Math.abs(ag.price - sl) <= spec(t.symbol).pip * 0.6; return hit ? <b className="negative"> · SL hit</b> : <span className="positive"> · came back</span>; })()}</span><span className="entry-sub">{slotsText(ag.k)} open: {usd(ag.usd)}</span>{t.afterSlResult && <span className={`entry-sub ${t.afterSlResult === "tp1" ? "positive" : "negative"}`}>After SL: {t.afterSlResult === "over" ? "70p+" : `-${t.afterSl}p`} beyond E4 · {t.afterSlResult === "tp1" ? "came back to TP1 ✓" : "no TP1 ✗"}</span>}</>}</td>
            <td className={m?.peak != null && m.peak > 0 ? "positive" : ""}>{m?.peak == null ? "—" : <b>{usd(m.peak)}</b>}</td>
            {lux && (() => { const o = otherOf(t); return [otherCell(t, o.bb, false), otherCell(t, o.bs, true)]; })()}
            <td className="tv-runs">{t.runs || "—"}</td>
          </tr>;
        })}</tbody></table></div>
      {shown.length > PAGE && <div className="pagination">
        <button type="button" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>← Previous</button>
        <span>Page <input key={`${page}-${pages}`} className="tv-page-input" type="number" min={1} max={pages} defaultValue={Math.min(page, pages - 1) + 1} aria-label="Go to page"
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onBlur={(e) => { const v = Math.round(Number(e.currentTarget.value)); if (Number.isFinite(v) && v >= 1) setPage(Math.min(pages, v) - 1); else e.currentTarget.value = String(Math.min(page, pages - 1) + 1); }} /> of {pages} · trades {Math.min(page, pages - 1) * PAGE + 1}–{Math.min(shown.length, (Math.min(page, pages - 1) + 1) * PAGE)} of {shown.length}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next →</button>
      </div>}
    </section>

    {lux && shownMissed.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Not traded by Touch &amp; Go - traded by Bounce Back / Bounce Schedule</h2><span className="tv-title-right">{shownMissed.length} order block{shownMissed.length === 1 ? "" : "s"}{shownMissed.length > 100 ? " (newest 100 here, all in the Excel)" : ""}</span></div>
      <p className="subhead">Touch &amp; Go keeps one setup per chart, on the fresh order block nearest to price; Bounce Back / Bounce Schedule take only an order block in an open pot, so they sometimes trade a different one. Not in the Touch &amp; Go totals above.</p>
      <div className="table-wrap"><table className="entries-table tv-table"><thead><tr><th>Opened (Pakistan time) / OB time / Chart</th><th>Side / Trend / Market</th><th>E1 / E4 / SL</th><th>Bounce Back (lots per chart)</th><th>Bounce Schedule (lots per chart)</th><th>Why Touch &amp; Go did not trade it</th></tr></thead>
        <tbody>{shownMissed.slice(0, 100).map(({ t, bb, bs, why }) => <tr key={t.key}>
          <td><b>{closedText(t.openedAt ?? t.closedAt)}</b>{obTimeIso(t.key) && <span className="entry-sub tv-obtime">OB: {closedText(obTimeIso(t.key)!)}</span>}<span className="entry-sub">{t.symbol} · {tfLabel(t.tf)} · {SESSION_LABELS[sessOfT(t)]}</span><span className="entry-sub">{zoneId(t)}</span></td>
          <td><span className={`pill ${t.side === "buy" ? "gain" : "loss"}`}>{t.side === "buy" ? "BUY" : "SELL"}</span>{t.trend && <span className="entry-sub">{t.trend === "with" ? "With trend" : "Against trend"}</span>}{t.market && <span className="entry-sub">{t.market}{t.adx != null && ` · ADX ${t.adx.toFixed(1)}`}</span>}</td>
          <td>{t.limits[0] ? <span className="entry-sub">E1 {t.limits[0]}</span> : "—"}{t.limits[3] && <span className="entry-sub">E4 {t.limits[3]}</span>}{t.stopLoss && <span className="entry-sub negative">SL {t.stopLoss}</span>}</td>
          {[bb, bs].map((x, k) => { const p = x ? money(x).pl : null; return <td key={k} className={p == null ? "" : p > 0 ? "positive" : p < 0 ? "negative" : ""}>{x ? <><span className={`pill ${RESULT_TONE[x.result]}`}>{RESULT_LABELS[x.result]}</span>{p != null && <span className="entry-sub"><b>{usd(p)}</b></span>}<span className="entry-sub">{x.pot ?? ""}</span></> : <span className="tv-from">not traded</span>}</td>; })}
          <td>{why}</td>
        </tr>)}</tbody></table></div>
    </section>}

    {sched && shownBlocked.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Not traded - first touch blocked</h2><span className="tv-title-right">{shownBlocked.length} order block{shownBlocked.length === 1 ? "" : "s"}{shownBlocked.length > 100 ? " (newest 100 here, all in the Excel)" : ""}</span></div>
      <p className="subhead">An order block is used up at its first E1 touch. These were touched while they had no limits (pot / session / news closed, or another setup was running), so they were never traded later.</p>
      <div className="table-wrap"><table className="entries-table tv-table"><thead><tr><th>First touch (Pakistan time) / OB time / Chart</th><th>Side / Pot / Trend / Market</th><th>E1 / SL</th><th>Why not traded</th><th>ER20 / Range ratio</th></tr></thead>
        <tbody>{shownBlocked.slice(0, 100).map((t) => <tr key={t.key}>
          <td><b>{closedText(t.closedAt)}</b>{obTimeIso(t.key) && <span className="entry-sub tv-obtime">OB: {closedText(obTimeIso(t.key)!)}</span>}<span className="entry-sub">{t.symbol} · {tfLabel(t.tf)} · {SESSION_LABELS[sessOfT(t)]}</span></td>
          <td><span className={`pill ${t.side === "buy" ? "gain" : "loss"}`}>{t.side === "buy" ? "BUY" : "SELL"}</span>{t.pot && <span className="entry-sub">{t.pot === "SKIP" ? "No pot" : t.pot}</span>}{t.trend && <span className="entry-sub">{t.trend === "with" ? "With trend" : "Against trend"}</span>}{t.market && <span className="entry-sub">{t.market}{t.adx != null && ` · ADX ${t.adx.toFixed(1)}`}</span>}</td>
          <td>{t.limits[0] ? <span className="entry-sub">E1 {t.limits[0]}</span> : "—"}{t.stopLoss && <span className="entry-sub negative">SL {t.stopLoss}</span>}</td>
          <td>{t.reason ?? "—"}{gate && (() => { const g = gateOf(t.gateInfo); return g ? <span className="entry-sub tv-gate">Gate {g.rule || "NONE"} · trend {dirText(g.trendUsed)} · gap {g.gap14} / {g.gap50}</span> : null; })()}</td>
          <td>{t.er20 == null ? "—" : <><span className="entry-sub">ER20 {t.er20.toFixed(3)}</span><span className="entry-sub">Range {t.rangeRatio == null ? "—" : t.rangeRatio.toFixed(2)}</span>{quietOf(t) === "YES" && <span className="entry-sub negative">Quiet choppy day</span>}</>}</td>
        </tr>)}</tbody></table></div>
    </section>}
  </main>;
}
