"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import PULSE from "./pulse.json";
import SWEEP from "./sweep.json";
import ORIGINAL from "./original.json";
import MOVING from "./moving.json";
import KMOVE from "./kmove.json";
import { RECALC, recalcNote, low6, no1min, bounceOld, bounceRecalc, bounceGuard, olderVersion, bounceSource } from "./recalc-data";

// The four Golden Gate demo accounts (Kaiser 6-7 Dec): Golden Bounce, Golden Break, Golden Rebound, Golden Reclaim.
// 1) "From the script": Golden Bounce from the TradingView Golden Gate script history (tv_trades BGXI|..., every zone the
//    gate traded, 1 lot at E1, its virtual Golden Run / Strike / Split result) - available from late October.
// 2) "Live demo accounts": every trade the four EAs send to /api/ea-log (trade_entries), from the day they run.

type Play = "Golden Bounce" | "Golden Break" | "Golden Rebound" | "Golden Reclaim";
const PLAYS: Play[] = ["Golden Bounce", "Golden Break", "Golden Rebound", "Golden Reclaim"];

// time filter (Pakistan days, like the Golden Gate History page)
type DayMode = "today" | "yesterday" | "7" | "14" | "month" | "lastmonth" | "since" | "all" | "custom";
const DAY_OPTIONS: { value: DayMode; label: string }[] = [{ value: "all", label: "All time" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "month", label: "This month" }, { value: "lastmonth", label: "Last month" }, { value: "since", label: "Since 2 Nov" }, { value: "custom", label: "Date range" }];
const PKT = 5 * 3600000;
const pktMidnight = (ms: number) => Math.floor((ms + PKT) / 86400000) * 86400000 - PKT;
const pktMonthStart = (back: number) => { const d = new Date(Date.now() + PKT); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - PKT; };
const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;
const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
const PAGE = 50;
const ALL_TFS = ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"];
const TF_GROUPS: [string, string[]][] = [["M1–M6", ["1", "2", "3", "4", "5", "6"]], ["M10–M30", ["10", "12", "15", "20", "30"]]];
// forex sessions by the trade time, with US / UK summer time (same as the history pages)
type Session = "asian" | "london" | "newyork";
const SESSION_LABELS: Record<Session, string> = { asian: "Asian", london: "London", newyork: "New York" };
const nthSunday = (y: number, m: number, from: number) => { const d = new Date(Date.UTC(y, m, from)); d.setUTCDate(from + ((7 - d.getUTCDay()) % 7)); return d; };
const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
const usSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = nthSunday(y, 2, 8), b = nthSunday(y, 10, 1); a.setUTCHours(7); b.setUTCHours(6); return d >= a && d < b; };
const ukSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = lastSunday(y, 2), b = lastSunday(y, 9); a.setUTCHours(1); b.setUTCHours(1); return d >= a && d < b; };
const sessionHours = (d: Date) => { const ny = usSummer(d) ? 12 : 13; return { ny, nyEnd: ny + 9, london: ukSummer(d) ? 7 : 8 }; };
const sessionOf = (iso: string): Session => { const d = new Date(iso), h = d.getUTCHours() + d.getUTCMinutes() / 60, s = sessionHours(d); return h >= s.ny && h < s.nyEnd ? "newyork" : h >= s.london && h < s.ny ? "london" : "asian"; };
const pktH = (gmt: number) => { const h = ((gmt + 5) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
const sessionRange = (v: Session) => { const s = sessionHours(new Date()); return v === "newyork" ? `${pktH(s.ny)}–${pktH(s.nyEnd)}` : v === "london" ? `${pktH(s.london)}–${pktH(s.ny)}` : `${pktH(s.nyEnd)}–${pktH(s.london)}`; };
const pktText = (iso: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) + " PKT" : "—");

// one row of the table, whatever the strategy / source
type Res = "win" | "be" | "loss" | "open" | "notraded";
const RES_LABEL: Record<Res, string> = { win: "WIN", be: "BREAKEVEN", loss: "LOSS", open: "OPEN", notraded: "NOT TRADED" };
const RES_TONE: Record<Res, string> = { win: "gain", be: "open", loss: "loss", open: "be", notraded: "be" };
const resOf = (v: number | null): Res => (v == null ? "open" : v > 0.5 ? "win" : v < -0.5 ? "loss" : "be");
type Row = { tk?: string; rl?: RowRules; guard?: number | null; key: string; play: number; tf: string; side: string; t: string; res: Res; usd: number | null; entry: string; stop: string; exit: string; other: [string, number | string | null][]; move: string; tps: string[];
  tLabel: string; times: [string, string][]; trend: "with" | "against" | null; market: string; pot: string; gate: string; levels: [string, string, boolean][]; exitSub: string[]; moveFor: string; moveAgainst: string; details: string[]; zid: string; strike: number | null; split: number | null };
const BLANK = { tLabel: "", times: [] as [string, string][], trend: null, market: "", pot: "", gate: "", levels: [] as [string, string, boolean][], exitSub: [] as string[], moveFor: "", moveAgainst: "", details: [] as string[], zid: "", strike: null as number | null, split: null as number | null };
// EA magic -> strategy (Bounce 9983 + the old Strike / Split / Gate builds, Break 9992 + the old Breaker build, Rebound 9990, Reclaim 9991)
const MAGIC_PLAY: Record<string, number> = { "9983": 0, "9981": 0, "9982": 0, "9988": 0, "9992": 1, "9955": 1, "9990": 2, "9991": 3 };
const isoOfUnix = (x?: string) => { const v = Number(x); return Number.isFinite(v) && v > 1e8 ? new Date((v > 1e11 ? v : v * 1000)).toISOString() : ""; };


type ScriptZone = { t1x?: string; d100?: boolean; guardSrc?: string; oldVer?: boolean; vinfo?: string; guard?: number | null; guardT?: string; recalc?: string; recalcGap?: number; key: string; tf: string; side: string; touch: string; result: string; entry: string; sl: string; tp: string; vres: string; strike: number | null; split: number | null; run: number | null; candle: string;
  closed: string; limits: string[]; filled: number | null; runs: string; maxMove: number | null; maxAgainst: number | null; trend: string; market: string; adx: number | null; pot: string; gate: string; tpHit: number | null; exitPx: number | null; reason: string; exitT?: string };
// Golden RR Feed script result of one trigger (tv_trades GRB|... / GRC|..., virtual_info = the whole item)
// Kaiser 10 Dec: Golden Flow (H1 ADX < 20 and the trade against fast M15, both gate inputs) and Golden Pulse (H1 efficiency (12),
// day range from 22:00 UTC / H1 ATR(14)) marks of a Reclaim trigger. Golden_Reclaim v1.40 sends them (fields 30-33); older rows:
// Flow from the gate inputs, Pulse readings recalculated on OANDA 1-minute candles (pulse.json).
const PULSE_V = PULSE as unknown as Record<string, [number, number]>;
const pulseRule = (e: number, r: number) => (e < 0.15 && (r < 2 || r >= 4)) || (e >= 0.15 && e < 0.3 && r < 2);
function flowPulse(key: string, side: string, p: string[]) {
  if (!key.startsWith("GRC|")) return { fl: null, eff: null, drr: null, pu: null, fpSrc: "" };
  if (p.length >= 34 && p[31] !== "") return { fl: p[30] === "1", eff: Number(p[31]), drr: p[32] === "" ? null : Number(p[32]), pu: p[33] === "1", fpSrc: "script" };
  const g = (p[26] ?? "").split(","), adx = Number(g[14]), f = Number(g[5]), dir = side === "buy" ? 1 : -1;
  const fl = g.length >= 15 && g[14] !== "" && g[5] !== "" ? adx < 20 && f === -dir : null;
  const v = PULSE_V[key];
  return { fl, eff: v ? v[0] : null, drr: v ? v[1] : null, pu: v ? pulseRule(v[0], v[1]) : null, fpSrc: v ? "recalculated (OANDA 1-minute)" : "" };
}
// Kaiser 10 Dec (Part 4): Golden Sweep marks of a Break fill - Golden_Break v1.40 sends them (fields 33-35: high swept, low swept,
// 0 no / 1 would skip / 2 skipped); older rows recalculated on OANDA 1-minute candles (sweep.json, days 22:00-22:00 UTC)
const SWEEP_V = SWEEP as unknown as Record<string, [number, number]>;
// Kaiser 11 Dec: a rule change must not rewrite what ran. original.json = the rows of 9 Dec as they ran before the scripts were
// updated (the Fed block was then applied backwards by the script history); the sheets show these, the current rule as a mark.
const ORIG_V = ORIGINAL as unknown as Record<string, string>;
// Fed block mark: FOMC (14:00 New York) - a time from 30 min after the decision to the daily close 16:45 NY was outside the old
// news block and is blocked by the current rule (built 10 Dec, live from the script update of 10-11 Dec)
const FOMC_MS = [Date.parse("2026-10-28T18:00:00Z"), Date.parse("2026-12-09T19:00:00Z")];
const fedMark = (unixS: number | null) => unixS != null && FOMC_MS.some((f) => unixS * 1000 >= f + 30 * 60000 && unixS * 1000 < f + 165 * 60000);
// Kaiser 11 Dec: THE RULES. "With the rules" = what the demo script takes with every rule on: a trade a rule marks YES is not
// taken (its result stays in the export as the paper result); the moving day ADDS the Bounce RANGING skips it takes. "Without the
// rules" = what the script really traded. Old trigger = Reclaim mark only. Rows from before a rule's switch-on keep their result.
const COST = 17;
const RULES = ["Rule 1", "Rule 2", "Golden Flow", "Golden Pulse", "Golden Sweep", "News rule", "Moving day", "Old trigger", "New York first hour", "Late hours", "Break switch A", "Break switch B", "Clear 15-minute trend", "Cold brake"] as const;
type Rule = (typeof RULES)[number];
const SWITCH_ON = "11 Dec 2026 14:00 UTC (19:00 PKT)";
const PZ_ON = "14 Dec 2026 14:00 UTC (19:00 PKT)";
const RULE_INFO: Record<Rule, [string, string, string]> = {   // play, what, on from
  "Rule 1": ["Golden Bounce", "skips", "11 Dec 2026 14:00 UTC (it acts only Sunday 19:00-22:00 New York: first 13 Dec)"],
  "Rule 2": ["Golden Break", "skips", "9 Dec 2026 23:15 UTC (18:15 New York)"],
  "Golden Flow": ["Golden Reclaim", "skips", SWITCH_ON],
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
};
const SKIP_RULES = new Set<Rule>(["Rule 1", "Rule 2", "Golden Flow", "Golden Pulse", "Golden Sweep", "News rule", "Old trigger", "New York first hour", "Late hours", "Break switch A", "Break switch B", "Clear 15-minute trend"]);
// Kaiser 11 Dec evening: the New York first hour (08:00-09:00) and the late hours (16:00-19:00), New York time (summer time by itself)
const nyMinOf = (ms: number) => { const p = Object.fromEntries(NY_FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
const nyFirst = (iso: string) => { const ms = Date.parse(iso); if (!Number.isFinite(ms)) return false; const m = nyMinOf(ms); return m >= 480 && m < 540; };
const lateHours = (iso: string) => { const ms = Date.parse(iso); if (!Number.isFinite(ms)) return false; const m = nyMinOf(ms); return m >= 960 && m < 1140; };
// Kaiser 12 Dec Part K, read at the entry from closed candles (scratchpad kread.py on 1-minute candles: OANDA exports + the M1 feed):
// [M15 EMA50 vs EMA200 with the trade 1/0, H4 Supertrend (10, 3, candles from 22:00 UTC) with the trade 1/0, range position of the
// last 1,440 1-minute candles, EMA 50 cell 1/0 ('' = not used), clear 15-minute trend 1/0, its direction 1 up / -1 down]
const KM = (KMOVE as unknown as { to: number; v: Record<string, (number | string)[]> }).v;
type KInfo = { t15: boolean; s4: boolean; pos: number; gh: boolean; ms: number; cell: boolean | null; lot: number; clear: boolean; kdir: string; k3: boolean };
const kOf = (key: string, side: string, play: number): KInfo | null => {
  const v = KM[key.replace("XAUUSD|", "")]; if (!v) return null;
  const dir = side.toLowerCase() === "buy" ? 1 : -1, t15 = v[0] === 1, s4 = v[1] === 1, pos = Number(v[2]), gh = (pos - 0.5) * dir > 0, ms = +t15 + +s4 + +gh;
  const cell = play === 0 || play === 2 ? v[3] === 1 : null, lot = cell && ms >= 2 ? 2 : cell || ms >= 2 ? 1.5 : 1;
  return { t15, s4, pos, gh, ms, cell, lot, clear: v[4] === 1, kdir: v[5] === 1 ? "up" : "down", k3: play === 0 && v[4] === 1 && v[5] === -dir };
};
// the gate's reason of a Break zone (script v1.42 field 40; older rows: from the ADX / trend / session at the touch, the same test)
function brGate(p: string[]) {
  if (p.length >= 42) return { ga: p[38] ?? "", gb: p[39] ?? "", gw: p[40] ?? "" };
  const a = num(p[17]), t = Number(p[18]), asia = (p[24] ?? "") === "ASIA";
  if (a == null || !t) return { ga: "", gb: "", gw: "" };
  const sa = t === -1 && a >= 25, sb = t === 1 && a >= 20 && a < 25 && !asia;
  return { ga: sa ? "1" : "0", gb: sb ? "1" : "0", gw: a < 20 ? "SKIP RANGING" : sa ? "SKIP DONT FIGHT IT" : t === 1 && a > 40 ? "SKIP OVEREXTENDED" : `P4 ${sb ? `NOT IN ${p[24]}` : "ASIA"}` };
}
// rl: the rules of one row. inR = taken with the rules, raw = really traded, pl = its result (or paper result), t0 = entry time
type RowRules = { inR: boolean; raw: boolean; pl: number | null; marks: Rule[]; t0: string; sk: number | null; sp: number | null; gd: number | null; k: KInfo | null };   // sk/sp/gd = Strike / Split / Guard (or paper)
// the New York trading day (from 16:45 New York) of a time and the Monday of its week
const nyDayOf = (ms: number) => new Date(ms + 7.25 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const nyWeekOf = (day: string) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
// news of the scripts (FOMC 28 Oct / 9 Dec, CPI 10 Nov / 10 Dec, NFP 6 Nov / 4 Dec): 60 min before to 30 min after, FOMC to 16:45 NY
const NEWS_MS: [number, number][] = [["2026-10-28T18:00:00Z", 165], ["2026-11-06T13:30:00Z", 30], ["2026-11-10T13:30:00Z", 30], ["2026-12-04T13:30:00Z", 30], ["2026-12-09T19:00:00Z", 165], ["2026-12-10T13:30:00Z", 30]]
  .map(([t, a]) => [Date.parse(t as string) - 3600000, Date.parse(t as string) + (a as number) * 60000]);
const newsAt = (ms: number) => NEWS_MS.some(([a, b]) => ms >= a && ms < b);
const NY_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
// the Bounce session pause: 16:45-18:15 New York, Friday 16:45 to Sunday 19:00
const pauseAt = (ms: number) => { const p = Object.fromEntries(NY_FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); const m = Number(p.hour) * 60 + Number(p.minute), wd = p.weekday;
  const eve = (wd === "Sun" && m >= 19 * 60) || (["Mon", "Tue", "Wed", "Thu"].includes(wd) && m >= 18 * 60 + 15); const day = !["Sat", "Sun"].includes(wd) && m < 16 * 60 + 45; return !(eve || day); };
// Kaiser 11 Dec C2 moving day: a Bounce RANGING skip (no other block, Rule 1 applies) is taken when E1 lies 2.0 x H1 ATR(14) or more
// beyond the day's open in its direction. Golden_Bounce v1.41 logs the distance (gate log field 5); older rows: moving.json
// (day's open = the script's, H1 ATR from OANDA 1-minute candles).
const MD_V = MOVING as unknown as Record<string, [number, number]>;
function sweepOf(key: string, p: string[]) {
  if (p[10] !== "1") return { hs: null, ls: null, sw: "", swSrc: "" };
  if (p.length >= 36 && p[33] !== "") return { hs: p[33] === "1", ls: p[34] === "1", sw: p[35], swSrc: "script" };
  const v = SWEEP_V[key];
  if (!v) return { hs: null, ls: null, sw: "", swSrc: "" };
  const hs = v[0] === 1, ls = v[1] === 1, buy = p[1] === "1";
  return { hs, ls, sw: (buy ? ls && !hs : hs && !ls) ? "1" : "0", swSrc: "recalculated (OANDA 1-minute)" };
}
type RrRow = { t1x?: string; exitT?: string; exitU?: number | null; key: string; tf: string; side: string; trig: string; traded: boolean; why: string; gate: string; lvl: string; stp: string; d: number | null; own: number | null; v: (number | null)[]; mfe: number | null; mae: number | null; m5: boolean; beyond: string; brk: string; touch: string; ginp: string; zid: string; e1: string; sl0: string; strike: number | null; split: number | null; fl: boolean | null; eff: number | null; drr: number | null; pu: boolean | null; fpSrc: string; fed: boolean; nowWhy: string; brkU?: number | null };
const RR_V = ["own runner (zone stop)", "other runner", "all out 1 zone", "all out 3 zones", "all out 4 zones", "100-pip stop on M5 close", "100-pip stop on touch"];
// Golden Break Script result of one breaker (tv_trades GBRK|...)
type BrRow = { ny?: string; lh?: string; ga?: string; gb?: string; gw?: string; t1x?: string; fed?: boolean; nowWhy?: string; hs?: boolean | null; ls?: boolean | null; sw?: string; swSrc?: string; paperTrig?: boolean; dop?: string; r2?: string; recalc?: string; key: string; tf: string; side: string; t: string; trig: boolean; why: string; entry: string; stp: string; tp: string; res: number | null; exit: string; size: string; speed: string; adx: string; v100c: number | null; v100t: number | null; mfe: number | null; mae: number | null; beyond: string; sess: string; touch: string; d: number | null; v1: number | null; zid: string; e1: string; sl0: string; exitPx: string; trend: string; strike: number | null; split: number | null; runE4: number | null; m5stop: boolean };
type Live = { id: string; date: string; created: string; bot: string; play: Play | null; tf: string; side: string; entry: string; result: string; usd: number | null; pips: number | null; golden: string[]; eaKey: string };

const tfLabel = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);
const usd = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
// 100 pips (gold: $10) from the entry against the side: the M5-close stop (Kaiser 2b, Golden Break from 7 Dec)
const stop100 = (entry: string, side: string) => { const e = num(entry); return e == null ? "" : (e - (side.toLowerCase() === "sell" ? -10 : 10)).toFixed(2); };
// Data check 7 Dec (script results rebuilt from OANDA 1-minute candles):
// - M5 charts: TradingView gave the scripts NO 1-minute candles before the week of 16 Nov, the script then used the whole M5 candle
//   (fills at the candle open, no M5-close stop, only the 200-pip emergency stop) -> those results are not shown.
// (scripts v1.31 do this themselves: Break / Rebound / Reclaim do not send such a result, Bounce sends the virtual result "NO 1-MIN DATA")
// - Golden Break charts M5, M10, M12, M15, M20, M30, H1 (an M6 alert ran by mistake); results of the current script only (31 fields, v1.30)
const BREAK_TFS = new Set(["5", "10", "12", "15", "20", "30", "60"]);
const utc = (s?: string | null) => (s ? new Date(s).toISOString().slice(0, 19).replace("T", " ") : "");
const unixUtc = (x?: string) => (x && /^\d{9,11}$/.test(x) ? new Date(Number(x) * 1000).toISOString().slice(0, 19).replace("T", " ") : "");
const playOf = (bot: string): Play | null => PLAYS.find((p) => bot.includes(p)) ?? null;
// Monday of the week (UTC) of an ISO time
const weekOf = (iso: string) => { const d = new Date(iso); const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))); return m.toISOString().slice(0, 10); };

// the golden field columns of each play (what the EA sends, "|" separated)
const GOLDEN_COLS: Record<Play, string[]> = {
  "Golden Bounce": ["exit profile", "TP1 time UTC", "TP1 price", "exit time UTC", "exit price", "exit reason", "P/L first half", "P/L second half", "Run: 2nd half at TP2", "virtual Strike", "virtual Split", "zone depth d", "session", "move for", "move against", "repeat", "virtual Run zone stop", "virtual 100p M5 close", "virtual 100p touch", "stop traded", "M5 close beyond (pips)", "virtual reasons"],
  "Golden Break": ["play", "zone depth d", "session", "entry level", "fill", "slippage", "spread", "exit time UTC", "exit price", "result", "move for", "move against", "repeat", "virtual 100p M5 close", "virtual 100p touch", "virtual reasons", "M5 close beyond (pips)"],
  "Golden Rebound": ["play", "trigger time UTC", "session", "gate", "entry level", "fill", "slippage", "spread", "stop traded", "exit time UTC", "exit price", "exit reason", "lot", "cost", "result", "repeat", "v own runner (zone stop)", "v other runner", "v all out 1 zone", "v all out 3 zones", "v all out 4 zones", "v 100p M5 close", "v 100p touch", "move for", "move against", "v M5 close beyond (pips)", "M5 close beyond (pips)", "virtual reasons", "gate inputs"],
  "Golden Reclaim": [],
};
GOLDEN_COLS["Golden Reclaim"] = GOLDEN_COLS["Golden Rebound"];
// the Golden Break EA v1.30 is the same engine as Rebound / Reclaim (the old Breaker-based build sent the shorter list above)
const BREAK_OLD = GOLDEN_COLS["Golden Break"];
// + the reopen swap fill log (Golden Break EA v1.50, Kaiser 8 Dec): "trigger time" = time placed, "gate" = REOPEN SWAP, "entry level" = level asked
GOLDEN_COLS["Golden Break"] = [...GOLDEN_COLS["Golden Rebound"], "fill time UTC", "status"];
const TIME_COLS = new Set(["TP1 time UTC", "exit time UTC", "trigger time UTC", "fill time UTC"]);
// tags of the reopen window test (Kaiser 8 Dec): Bounce paper trade (script) / Break stop order at the Bounce SL (demo)
const isSwap = (t: Live) => t.golden[3] === "REOPEN SWAP";
const tagOf = (t: Live) => (isSwap(t) ? "reopen swap" : "");

export default function GoldenDemosPage() {
  const [script, setScript] = useState<ScriptZone[]>([]);
  const [skipped, setSkipped] = useState<ScriptZone[]>([]);
  const [live, setLive] = useState<Live[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [brk, setBrk] = useState<BrRow[]>([]);
  const [rr, setRr] = useState<{ rb: RrRow[]; rc: RrRow[] }>({ rb: [], rc: [] });
  const [strat, setStrat] = useState<number>(-1);              // -1 = all four, else index in PLAYS
  const [demo, setDemo] = useState(false);                     // false = the TradingView script, true = the demo account EA
  const [tf, setTf] = useState<string[]>([]);
  const toggleTf = (v: string) => setTf((cur) => (v === "all" ? [] : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState(() => new Date(Date.now() + PKT - 7 * 86400000).toISOString().slice(0, 10));
  const [dTo, setDTo] = useState(pktToday);
  const [session, setSession] = useState<"all" | Session>("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [res, setRes] = useState<"all" | Res>("all");
  const [page, setPage] = useState(0);

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      const rows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("*")
          .like("key", "BGXI|%").gte("closed_at", "2026-10-01").order("closed_at", { ascending: true }).range(from, from + 999);
        if (res.error) { setError("Could not load the TradingView history."); break; }
        rows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const toZone = (r: Record<string, unknown>): ScriptZone => {
        const v = String(r.virtual_info ?? "").split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), touch: String(r.opened_at ?? r.closed_at), result: String(r.result), entry: String(r.entry ?? "").split(",")[0] ?? "", sl: String(r.stop_loss ?? ""), tp: String(r.take_profit ?? ""),
          vres: v[1] ?? "", strike: num(v[2]), split: num(v[3]), run: num(v[4]), candle: unixUtc(v[0]), exitT: unixUtc(v[5]), guard: num(v[6]), guardT: unixUtc(v[7]), t1x: unixUtc(v[8]), d100: String(r.gate_info ?? "").split("~")[6] === "1",
          closed: String(r.closed_at ?? ""), limits: r.entry ? String(r.entry).split(/\s*,\s*/) : [], filled: r.filled == null ? null : Number(r.filled), runs: String(r.runs ?? ""), maxMove: r.max_move == null ? null : Number(r.max_move), maxAgainst: r.max_against == null ? null : Number(r.max_against),
          trend: String(r.trend ?? ""), market: String(r.market ?? ""), adx: r.adx == null ? null : Number(r.adx), pot: String(r.pot ?? ""), gate: String(r.gate_info ?? ""), tpHit: r.tp_hit == null ? null : Number(r.tp_hit), exitPx: r.exit_price == null ? null : Number(r.exit_price), reason: r.reason === "REOPEN SKIP" && String(r.opened_at ?? r.closed_at) < "2026-12-08T23:00" ? "" : String(r.reason ?? ""),
          vinfo: String(r.virtual_info ?? ""), oldVer: olderVersion(r.virtual_info == null ? null : String(r.virtual_info)) };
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
      const szFix: ScriptZone[] = rows.filter((r) => String(r.result) !== "blocked").map(toZone).map(fixZone);
      // Kaiser 9 Dec: the zones the gate skipped, with their paper results (own sheet in the export)
      const skFix: ScriptZone[] = rows.filter((r) => String(r.result) === "blocked").map(toZone).map(fixZone).filter((z) => !no1min(z.tf, z.touch, z.vres) || z.recalc);
      const hideB = (z: ScriptZone) => !z.recalc && no1min(z.tf, z.touch, z.vres);
      const bOld = szFix.filter((z) => !z.recalc && bounceOld(z.tf, z.touch, z.vres, z.strike)).length;
      const bNo1 = szFix.filter((z) => !(!z.recalc && bounceOld(z.tf, z.touch, z.vres, z.strike)) && hideB(z)).length;
      const bRec = szFix.filter((z) => z.recalc).length;
      const sz = szFix.filter((z) => (z.recalc || !bounceOld(z.tf, z.touch, z.vres, z.strike)) && !hideB(z));
      const { data: eaRows, error: eaErr } = await supabase.from("trade_entries").select("*")
        .or("bot_name.ilike.%Golden Bounce%,bot_name.ilike.%Golden Break%,bot_name.ilike.%Golden Rebound%,bot_name.ilike.%Golden Reclaim%")
        .order("created_at", { ascending: false }).limit(5000);
      if (eaErr) setError("Could not load the demo account trades.");
      const lv: Live[] = (eaRows ?? []).map((r: Record<string, unknown>) => ({ id: String(r.id), date: String(r.trade_date ?? ""), created: String(r.created_at ?? ""), bot: String(r.bot_name ?? ""), play: playOf(String(r.bot_name ?? "")),
        tf: String(r.timeframe ?? ""), side: String(r.side ?? ""), entry: String(r.entry ?? ""), result: String(r.result ?? ""), usd: r.profit_usd == null ? null : Number(r.profit_usd), pips: r.pips == null ? null : Number(r.pips),
        golden: r.golden_info ? String(r.golden_info).split("|") : [], eaKey: String(r.ea_key ?? "") }));
      // Golden Rebound / Reclaim script results
      const rrRows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("key, tf, side, closed_at, virtual_info").or("key.like.GRB|%,key.like.GRC|%").order("closed_at", { ascending: true }).range(from, from + 999);
        if (res.error) break;
        rrRows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const toRr = (r: Record<string, unknown>): RrRow => {
        const cur = String(r.virtual_info ?? ""), orig = ORIG_V[String(r.key)];
        const p = (orig ?? cur).split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), trig: String(r.closed_at), traded: p[9] === "1", why: p[10] ?? "", gate: p[11] ?? "", lvl: p[7] ?? "", stp: p[8] ?? "", d: num(p[6]), own: num(p[12]),
          v: [13, 14, 15, 16, 17, 18, 19].map((i) => num(p[i])), mfe: num(p[20]), mae: num(p[21]), brk: unixUtc(p[22]), brkU: num(p[22]), touch: unixUtc(p[23]), m5: p[24] === "1", beyond: p[25] ?? "", ginp: p[26] ?? "", zid: p[3] ?? "", e1: p[4] ?? "", sl0: p[5] ?? "", strike: num(p[27]), split: num(p[28]), exitT: unixUtc(p[29]), exitU: num(p[29]), t1x: unixUtc(p[34]), ...flowPulse(String(r.key), String(r.side), p), fed: fedMark(num(p[0])), nowWhy: orig ? cur.split("|")[10] ?? "" : "" };
      };
      const brRows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("key, tf, side, opened_at, closed_at, virtual_info").like("key", "GBRK|%").order("opened_at", { ascending: true }).range(from, from + 999);
        if (res.error) break;
        brRows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const toBr = (r: Record<string, unknown>): BrRow => {
        const cur = String(r.virtual_info ?? ""), orig = ORIG_V[String(r.key)];
        const p = (orig ?? cur).split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), t: String(r.opened_at ?? r.closed_at), trig: p[10] === "1" && [32, 35, 36, 37, 38, 39].every((i) => p[i] !== "2"), paperTrig: p[10] === "1", ny: p[36] ?? "", lh: p[37] ?? "", ...brGate(p), t1x: unixUtc(p[41]), ...sweepOf(String(r.key), p), fed: p[10] === "1" && fedMark(num(p[0])), nowWhy: orig ? (cur.split("|")[10] === "1" ? "traded" : cur.split("|")[11] ?? "") : "", dop: p[31] ?? "", r2: p[32] ?? "", why: p[11] ?? "", entry: p[7] ?? "", stp: p[8] ?? "", tp: p[9] ?? "", res: num(p[12]), exit: unixUtc(p[13]), size: p[15] ?? "", speed: p[16] ?? "", adx: p[17] ?? "",
          v100c: num(p[19]), v100t: num(p[20]), mfe: num(p[21]), mae: num(p[22]), beyond: p[23] ?? "", sess: p[24] ?? "", touch: unixUtc(p[25]), d: num(p[6]), v1: num(p[26]), zid: p[2] ?? "", e1: p[4] ?? "", sl0: p[5] ?? "", exitPx: p[14] ?? "", trend: p[18] ?? "", strike: num(p[27]), split: num(p[28]), runE4: num(p[29]), m5stop: p[30] === "M5" };
      };
      if (!alive) return;
      const brAll = brRows.map((r) => {
        const n = String(r.virtual_info ?? "").split("|").length, rc = RECALC.break[String(r.key)];
        const use = !!rc && BREAK_TFS.has(String(r.tf)) && n >= 31 && no1min(String(r.tf), String(r.opened_at ?? r.closed_at));
        const r2 = use ? { ...r, virtual_info: rc.v, opened_at: new Date(Number(rc.v.split("|")[0]) * 1000).toISOString() } : r;
        return { row: { ...toBr(r2), recalc: use ? rc.src : undefined }, n };
      });
      const brBad = (x: { row: BrRow; n: number }) => !BREAK_TFS.has(x.row.tf) || x.n < 31;
      const hideK = (x: { row: BrRow; n: number }) => !x.row.recalc && no1min(x.row.tf, x.row.t);
      const kOld = brAll.filter(brBad).length, kNo1 = brAll.filter((x) => !brBad(x) && hideK(x)).length, kRec = brAll.filter((x) => x.row.recalc).length;
      setBrk(brAll.filter((x) => !brBad(x) && !hideK(x)).map((x) => x.row));
      // only the results that cannot be exact are worth a note; old-version / wrong-chart rows are simply replaced or left out
      setHidden([
        bRec + kRec ? `${bRec + kRec} results were recalculated on 1-minute candles (Bounce ${bRec}, Break ${kRec}): TradingView gives the script 1-minute candles only from 16 Nov. Same rules as the script (checked: same result to the cent where both exist). They are marked in the row details.` : "",
        bNo1 + kNo1 ? `${bNo1 + kNo1} results are not counted yet (Bounce ${bNo1}, Break ${kNo1}): no 1-minute candles to recalculate them.` : "",
        kOld + bOld ? `${kOld + bOld} results of old script versions or of a chart the play does not use are left out (Break ${kOld}, Bounce ${bOld}).` : "",
      ].filter(Boolean));
      setRr({ rb: rrRows.filter((r) => String(r.key).startsWith("GRB|")).map(toRr), rc: rrRows.filter((r) => String(r.key).startsWith("GRC|")).map(toRr) });
      setScript(sz); setSkipped(skFix); setLive(lv); setLoading(false);
    }
    // read what is stored, then let the website collect the newest TradingView alerts and read again
    load().then(() => fetch("/api/tv-sync", { method: "POST" })).catch(() => undefined).then(() => (alive ? load() : undefined));
    return () => { alive = false; };
  }, []);

  // filters shared by everything on the page (time, chart, session, side)
  const today = pktMidnight(Date.now());
  const [from, to] = days === "today" ? [today, Infinity] : days === "yesterday" ? [today - 86400000, today]
    : days === "all" ? [0, Infinity] : days === "since" ? [pktDayStart("2026-11-02"), Infinity] : days === "month" ? [pktMonthStart(0), Infinity] : days === "lastmonth" ? [pktMonthStart(1), pktMonthStart(0)]
    : days === "custom" ? [dFrom ? pktDayStart(dFrom) : 0, dTo ? pktDayStart(dTo) + 86400000 : Infinity] : [Date.now() - Number(days) * 86400000, Infinity];
  const dayLabel = days === "custom" ? `${dFrom || "…"} to ${dTo || "…"}` : DAY_OPTIONS.find((d) => d.value === days)?.label ?? days;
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
    for (const z of sShown) { const w = weekOf(z.touch); const o = m.get(w) ?? { n: 0, run: 0, strike: 0, split: 0, gn: 0, guard: 0, grun: 0 }; o.n++; o.run += z.run ?? 0; o.strike += z.strike ?? 0; o.split += z.split ?? 0; if (z.guard != null) { o.gn++; o.guard += z.guard; o.grun += z.run ?? 0; } m.set(w, o); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  })();
  const rrSum = (which: "rbs" | "rcs") => { const xs = rrOf(which), t = xs.filter((x) => x.traded); return { n: xs.length, traded: t.length, wins: t.filter((x) => (x.own ?? 0) > 0).length, usd: sum(t.map((x) => x.own)) }; };
  const rbS = rrSum("rbs"), rcS = rrSum("rcs");
  const brT = brShown.filter((x) => x.trig);
  const brS = { n: brShown.length, traded: brT.length, wins: brT.filter((x) => (x.res ?? 0) > 0).length, usd: sum(brT.map((x) => x.res)) };
  // Kaiser 11 Dec: the rule marks of one row (see RULES above)
  const r1Yes = (z: ScriptZone) => z.reason.includes("MONDAY START") || z.gate.split("~")[3] === "1";
  const mdLive = (z: ScriptZone) => { const g = z.gate.split("~"); return g[0].split(",")[31] === "SKIP" && (g[4] ?? "").includes(".") && Number(g[4]) >= 2; };
  const mdOf = (z: ScriptZone): { dist: number | null; take: boolean } => {
    if (!z.reason.startsWith("SKIP RANGING")) return { dist: null, take: false };
    const g = z.gate.split("~"), sd = g[4] ?? "";
    if (sd.includes(".")) { const dist = Number(sd), ms = Date.parse(z.touch), own = z.reason.includes(" / ") && !z.reason.split(" / ")[1].includes("FLIP");
      return { dist, take: dist >= 2 && !own && !newsAt(ms) && !pauseAt(ms) && g[3] !== "1" }; }
    const v = MD_V[z.key]; return v ? { dist: v[0], take: v[1] === 1 } : { dist: null, take: false };
  };
  const oldH = (x: RrRow) => (x.brkU == null || !Number.isFinite(Date.parse(x.trig)) ? null : Math.round((Date.parse(x.trig) - x.brkU * 1000) / 360000) / 10);
  const rlMake = (marks: (Rule | false)[], raw: boolean, inBase: boolean, pl: number | null, t0: string, ex: (number | null)[] = [], k: KInfo | null = null): RowRules => {
    const m = marks.filter(Boolean) as Rule[]; return { marks: m, raw, pl, t0, inR: inBase && !m.some((r) => SKIP_RULES.has(r)), sk: pl == null ? null : ex[0] ?? null, sp: pl == null ? null : ex[1] ?? null, gd: pl == null ? null : ex[2] ?? null, k };
  };
  const per = (p: Play) => { const t = lShown.filter((x) => x.play === p); const closed = t.filter((x) => x.result !== "open"); return { n: t.length, open: t.length - closed.length, wins: closed.filter((x) => (x.usd ?? 0) > 0).length, closed: closed.length, usd: sum(closed.map((x) => x.usd)) }; };

  // the rows of one strategy, from the script or from its demo account
  const mv = (a: number | null, b: number | null) => (a == null && b == null ? "" : `+${a ?? "—"} / -${Math.abs(b ?? 0) || "—"}`);
  const fx = (v: number) => v.toFixed(2);
  const isoUtc = (u: string) => (u ? new Date(`${u.replace(" ", "T")}${u.length <= 16 ? ":00" : ""}Z`).toISOString() : "");   // "2026-12-05 02:05[:00]" (UTC) -> ISO
  const money = (v: number | null) => (v == null ? "—" : usd(v));
  // gate inputs of Rebound / Reclaim: base, gap14, gap50, struct M30, struct H1, fast M15, fast H1, fast, M30 EMA, zone break, rule, trend used, pot, session, H1 ADX
  const gin = (s: string) => { const f = s.split(","); return { rule: f[10] ?? "", trend: Number(f[11]), pot: f[12] ?? "", sess: f[13] ?? "", adx: f[14] ?? "", zoneBreak: f[9] ?? "" }; };
  const rrTps = (x: RrRow, i: number) => { const l = num(x.lvl), d = x.d, dir = x.side.toLowerCase() === "buy" ? 1 : -1; if (l == null || d == null) return [];
    return [`TP1 (half) ${fx(l + dir * (i === 2 ? 0.5 : 1) * d)}`, `1 zone ${fx(l + dir * d)}`, `3 zones ${fx(l + dir * 3 * d)}`, `4 zones ${fx(l + dir * 4 * d)}`]; };
  const trendOf = (side: string, t: number) => (!Number.isFinite(t) || t === 0 ? null : (side.toLowerCase() === "buy" ? 1 : -1) * t > 0 ? "with" as const : "against" as const);
  const bounceRow = (z: ScriptZone): Row => {
    const n = Math.max(1, Math.min(4, z.filled ?? 1)), obIso = isoOfUnix(z.key.split("|").pop()?.split("_")[0]);
    return { ...BLANK, tk: z.key, key: z.key + z.touch, play: 0, tf: z.tf, side: z.side, t: z.closed || z.touch, res: resOf(z.run), usd: z.run, entry: z.entry, stop: low6(z.tf) ? `${stop100(z.entry, z.side)} (100p M5 close)` : z.sl, exit: z.vres || z.result,
      strike: z.strike, split: z.split, guard: z.guard ?? null, other: [], move: "", tps: z.tp ? z.tp.split(/\s*\/\s*/).map((p, k) => `TP${k + 1} ${p}`) : [],
      times: [["Opened (E1 filled)", z.touch], ["Closed", z.exitT ? isoUtc(z.exitT) : ""], ["OB", obIso]], trend: z.trend === "with" || z.trend === "against" ? z.trend : null, market: z.market ? `${z.market[0].toUpperCase()}${z.market.slice(1)} market${z.adx != null ? ` · ADX ${z.adx.toFixed(1)}` : ""}` : z.adx != null ? `H1 ADX ${z.adx.toFixed(1)}` : "",
      pot: z.pot, gate: z.gate ? `Gate ${z.gate.split(",")[29] || "NONE"} · ${z.gate.split(",")[32] || ""}` : "",
      levels: [...z.limits.map((p, k) => [`E${k + 1}`, p, k < n] as [string, string, boolean]), ...(low6(z.tf) ? [["Stop 100p (M5 close)", stop100(z.entry, z.side), false] as [string, string, boolean]] : []), [low6(z.tf) ? "Zone SL" : "SL", z.sl, false]],
      exitSub: [`Script: ${z.result}${z.tpHit ? ` · TP hit ${z.tpHit}` : ""}`, ...(z.exitPx != null ? [`Exit ${z.exitPx}`] : []), ...(z.reason ? [z.reason] : [])],
      moveFor: z.maxMove == null ? "" : `+${z.maxMove.toFixed(1)}p`, moveAgainst: z.maxAgainst == null ? "" : `-${Math.abs(z.maxAgainst).toFixed(1)}p`, details: [...(z.recalc ? [recalcNote(z.recalc, z.recalcGap)] : []), ...(z.runs ? [`Runs: ${z.runs}`] : [])], zid: (z.key.split("|").pop() ?? "").split("_")[0],
      rl: rlMake([r1Yes(z) && "Rule 1", fedMark(Date.parse(z.touch) / 1000) && "News rule", mdLive(z) && "Moving day", nyFirst(z.touch) && "New York first hour", lateHours(z.touch) && "Late hours", !!kOf(z.key, z.side, 0)?.k3 && "Clear 15-minute trend"], true, true, z.run, z.touch, [z.strike, z.split, z.guard ?? null], kOf(z.key, z.side, 0)) };
  };
  // a zone the gate skipped that a rule concerns: Rule 1 skipped it (live) or the moving day takes it (paper result until it is on)
  const bounceSkRow = (z: ScriptZone): Row[] => {
    const md = mdOf(z), r1 = z.reason.includes("MONDAY START"), pz = z.reason.startsWith("PAUSE:");
    if (!md.take && !r1 && !pz) return [];
    const b = bounceRow(z);
    return [{ ...b, res: "notraded", usd: null, strike: null, split: null, guard: null, tLabel: "Touch",
      exit: md.take ? `MOVING DAY TAKES IT: E1 ${md.dist?.toFixed(2)} x H1 ATR beyond the day's open (paper ${money(z.run)})` : `${z.reason} (paper ${money(z.run)})`,
      rl: rlMake([r1 && "Rule 1", md.take && "Moving day", (md.take || pz) && nyFirst(z.touch) && "New York first hour", (md.take || pz) && lateHours(z.touch) && "Late hours", (md.take || pz) && !!kOf(z.key, z.side, 0)?.k3 && "Clear 15-minute trend"], false, md.take, z.run, z.touch, [z.strike, z.split, z.guard ?? null], kOf(z.key, z.side, 0)) }];
  };
  const breakRow = (x: BrRow): Row => ({ ...BLANK, tk: x.key, key: x.key, play: 1, tf: x.tf, side: x.side, t: x.t, res: x.trig ? resOf(x.res) : "notraded", usd: x.trig ? x.res : null, entry: x.entry, stop: x.m5stop ? `${stop100(x.entry, x.side)} (100p M5 close)` : x.stp, exit: x.r2 === "2" ? `NOT PLACED: WRONG SIDE OF DAY'S OPEN ${x.dop} (paper ${x.res ?? "—"})` : x.sw === "2" ? `SKIP: GOLDEN SWEEP (high swept ${x.hs ? "yes" : "no"}, low swept ${x.ls ? "yes" : "no"}; paper ${x.res ?? "—"})` : x.why,
    strike: x.trig ? x.strike : null, split: x.trig ? x.split : null, other: [...(x.m5stop ? [["Runner with the zone stop E4", x.runE4] as [string, number | null]] : []), ["Version 1 (TP / E4 / 4 h)", x.v1], ["100p stop M5 close", x.v100c], ["100p stop touch", x.v100t]], move: mv(x.mfe, x.mae), tps: x.tp ? [`TP1 (half) ${x.tp}`, "rest: runner"] : [],
    tLabel: x.trig ? "Opened" : x.paperTrig ? "Filled (paper)" : "Touch", times: [[x.trig ? "Closed" : "Closed (paper)", isoUtc(x.exit)], ["First touch", isoUtc(x.touch)], ["Zone", isoOfUnix(x.zid)]],
    trend: trendOf(x.side, Number(x.trend)), market: x.adx ? `H1 ADX ${x.adx}` : "", pot: "", gate: "Gate SKIP zone (Break)",
    levels: [["Zone E1", x.e1, false], ["Zone SL", x.sl0, false], ["d", x.d == null ? "" : `$${x.d}`, false], ["Stop entry", x.entry, x.trig], ...(x.m5stop ? [["Stop 100p (M5 close)", stop100(x.entry, x.side), false] as [string, string, boolean]] : []), ["SL (E4)", x.stp, false]],
    exitSub: [...(x.exitPx ? [`Exit ${x.exitPx}`] : []), ...(x.size ? [`Size ${x.size}`] : []), ...(x.speed ? [`Speed15 ${x.speed}`] : [])],
    moveFor: x.mfe == null ? "" : `+$${x.mfe}`, moveAgainst: x.mae == null ? "" : `-$${Math.abs(x.mae)}`, details: [...(x.recalc ? [recalcNote(x.recalc)] : []), ...(x.beyond ? [`M5 close beyond the stop: ${x.beyond}p`] : []), `Session: ${x.sess}`], zid: x.zid,
    rl: rlMake(x.paperTrig ? [(x.r2 === "1" || x.r2 === "2") && "Rule 2", (x.sw === "1" || x.sw === "2") && "Golden Sweep", !!x.fed && "News rule", nyFirst(x.t) && "New York first hour", lateHours(x.t) && "Late hours",
      (x.ga === "1" || x.ga === "2") && "Break switch A", (x.gb === "1" || x.gb === "2") && "Break switch B"] : [], x.trig, x.trig, x.paperTrig ? x.res : null, x.t, [x.strike, x.split], kOf(x.key, x.side, 1)) });
  const rrRow = (x: RrRow, i: number): Row => { const g = gin(x.ginp);
    return { ...BLANK, tk: x.key, key: x.key, play: i, tf: x.tf, side: x.side, t: x.trig, res: x.traded ? resOf(x.own) : "notraded", usd: x.traded ? x.own : null, entry: x.lvl, stop: x.stp, exit: x.why || (x.m5 ? "M5 close 100p stop" : "zone stop"),
      strike: x.traded ? x.strike : null, split: x.traded ? x.split : null, other: RR_V.map((v, k) => [v, x.v[k]] as [string, number | null]), move: mv(x.mfe, x.mae), tps: rrTps(x, i),
      tLabel: x.traded ? "Opened" : "Trigger", times: [[x.traded ? "Closed" : "Closed (paper)", isoUtc(x.exitT ?? "")], ["First touch", isoUtc(x.touch)], ["Zone broke", isoUtc(x.brk)], ["Zone", isoOfUnix(x.zid)]],
      trend: trendOf(x.side, g.trend), market: g.adx ? `H1 ADX ${g.adx}` : "", pot: g.pot, gate: `Gate ${x.gate || "—"}${g.rule && g.rule !== "NONE" ? ` · rule ${g.rule}` : ""}`,
      levels: [["Zone E1", x.e1, false], ["Zone SL", x.sl0, false], ["d", x.d == null ? "" : `$${x.d}`, false], [i === 2 ? "Limit (125%)" : "Stop entry (75%)", x.lvl, x.traded], ["Stop", x.stp, false]],
      exitSub: [x.m5 ? "Stop: 100p on M5 close (M1-M6)" : "Stop: zone stop"], moveFor: x.mfe == null ? "" : `+$${x.mfe}`, moveAgainst: x.mae == null ? "" : `-$${Math.abs(x.mae)}`,
      details: [...(x.beyond ? [`M5 close beyond the stop: ${x.beyond}p`] : []), ...(g.sess ? [`Session (script): ${g.sess}`] : []), ...(x.ginp ? [`Gate inputs: ${x.ginp}`] : [])], zid: x.zid,
      rl: (() => { const live = x.traded || /^(SKIP|PAUSE): /.test(x.why), h = i === 3 ? oldH(x) : null, rc = i === 3;
        return rlMake([(x.traded || x.why.startsWith("NEWS")) && x.fed && "News rule", rc && live && !!x.fl && "Golden Flow", rc && live && !!x.pu && "Golden Pulse", rc && live && h != null && h > 72 && "Old trigger",
          rc && live && nyFirst(x.trig) && "New York first hour", !rc && live && lateHours(x.trig) && "Late hours"], x.traded, x.traded, live ? x.own : null, x.trig, [x.strike, x.split], kOf(x.key, x.side, i)); })() };
  };
  const rowsBy = (i: number, pf: typeof pass): Row[] => i === 0 ? [...script.filter((z) => pf(z.touch, z.tf, z.side)).map(bounceRow), ...skipped.filter((z) => pf(z.touch, z.tf, z.side)).flatMap(bounceSkRow)]
    : i === 1 ? brk.filter((x) => pf(x.t, x.tf, x.side)).map(breakRow) : (i === 2 ? rr.rb : rr.rc).filter((x) => pf(x.trig, x.tf, x.side)).map((x) => rrRow(x, i));
  const scriptRows = (i: number): Row[] => rowsBy(i, pass);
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
  const all = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(rowsOf).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  const shown = res === "all" ? all : all.filter((r) => r.res === res);
  const st = statOf(all);
  // Kaiser 11 Dec: the script WITH the rules (what the demo script takes) and WITHOUT them (what it really traded), 1 lot
  const ruleStat = (rows: Row[]) => {
    const pl = (r: Row) => r.rl?.pl ?? 0, w = rows.filter((r) => r.rl?.inR && r.rl.pl != null), raw = rows.filter((r) => r.rl?.raw && r.rl.pl != null);
    return { n: w.length, wins: w.filter((r) => pl(r) > 0.5).length, be: w.filter((r) => Math.abs(pl(r)) <= 0.5).length, losses: w.filter((r) => pl(r) < -0.5).length,
      usd: sum(w.map(pl)), cost: sum(w.map(pl)) - COST * w.length, notTaken: rows.filter((r) => r.rl && !r.rl.inR).length,
      rawN: raw.length, rawUsd: sum(raw.map(pl)), rawCost: sum(raw.map(pl)) - COST * raw.length,
      // Kaiser 12 Dec K1 / K2: the result at the lot used (1, 1.5 or 2; cost $17 a lot)
      lotUsd: sum(w.map((r) => pl(r) * (r.rl!.k?.lot ?? 1))), lotCost: sum(w.map((r) => (pl(r) - COST) * (r.rl!.k?.lot ?? 1))),
      strike: sum(w.map((r) => r.rl!.sk)), split: sum(w.map((r) => r.rl!.sp)), hasTargets: w.some((r) => r.rl!.sk != null || r.rl!.sp != null),
      ...(() => { const g = w.filter((r) => r.rl!.gd != null); return { gN: g.length, guard: sum(g.map((r) => r.rl!.gd)), gRun: sum(g.map(pl)) }; })() };
  };
  // a chart cell / total: the script WITH the rules (the skips on), the demo account as traded
  const cellOf = (rows: Row[]) => { if (demo) return statOf(rows); const r = ruleStat(rows); return { ...r, closed: r.n, skipped: r.notTaken }; };
  const stR = ruleStat(all);
  // Kaiser 11 Dec evening (items 1, 2): the label of every order block. DOUBLE = in the 15 minutes before the entry the bot took
  // (with the rules) a trade on the same side that was a Bounce on M10+ or a Rebound on M15+, of another block (a block = trades
  // of one play and side within 5 minutes of each other). GRADE (Bounce) = TOP on M20+ or with a double, else STANDARD. Seven
  // win-rate groups (inside = touch 00:00-13:00 UTC = 05:00-18:00 PKT): trades taken with the rules from 1 Nov 22:00 UTC, closed
  // before the last New York close (17:00 New York), a win = above the $17 cost. Recommended lot 1.5 = Bounce TOP inside (paper).
  type Lab = { dbl: boolean; grade: "TOP" | "STANDARD" | ""; inside: boolean; group: string; lot: number };
  const lab = useMemo(() => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script, skipped, brk, rr]);
  const labelOf = (r: Row) => { const l = lab.info.get(`${r.play}|${r.key}`); if (!l) return "";
    const k = r.rl?.k, mv = k ? ` · Move score ${k.ms} of 3 · lot used ${k.lot}` : "";
    return r.play === 0 ? `${l.grade} ${lab.wr(l.group)} · ${l.inside ? "inside" : "outside"} · recommended lot ${l.lot}${l.dbl ? " · DOUBLE" : ""}${mv}` : `${l.group} ${lab.wr(l.group)}${l.dbl ? " · double" : ""}${mv}`; };
  // the rules block: every trade a rule marks (skipped, or taken by the moving day) and what it made / would have made
  const passNT = (iso: string, rowTf: string, rowSide: string) => Number.isFinite(Date.parse(iso)) && (tf.length === 0 || tf.includes(rowTf)) && (session === "all" || sessionOf(iso) === session) && (side === "all" || rowSide.toLowerCase() === side);
  const thisWeek = nyWeekOf(nyDayOf(Date.now()));
  const rulesFor = (ps: number[]) => {
    const rows = ps.flatMap((i) => rowsBy(i, passNT)).filter((r) => r.rl && r.rl.pl != null);
    return RULES.map((rule) => { const xs = rows.filter((r) => rule === "Cold brake" ? r.play === 0 && r.rl!.inR && lab.brake.has(nyDayOf(Date.parse(r.rl!.t0))) : r.rl!.marks.includes(rule)), wk = xs.filter((r) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0))) === thisWeek);
      return { rule, wkN: wk.length, wkUsd: sum(wk.map((r) => r.rl!.pl)), n: xs.length, usd: sum(xs.map((r) => r.rl!.pl)) }; });
  };
  const rulesTable = demo || loading ? [] : rulesFor(strat < 0 ? [0, 1, 2, 3] : [strat]);
  // by New York day (from 16:45 New York) and by week: with the rules / without
  type DayAgg = { n: number; usd: number; rn: number; rusd: number };
  const byDay = (() => {
    const d = new Map<string, DayAgg>(), w = new Map<string, DayAgg>();
    for (const r of all) {
      if (!r.rl || r.rl.pl == null) continue;
      const day = nyDayOf(Date.parse(r.rl.t0));
      for (const [m, k] of [[d, day], [w, nyWeekOf(day)]] as const) { const o = m.get(k) ?? { n: 0, usd: 0, rn: 0, rusd: 0 }; if (r.rl.inR) { o.n++; o.usd += r.rl.pl; } if (r.rl.raw) { o.rn++; o.rusd += r.rl.pl; } m.set(k, o); }
    }
    const srt = (m: Map<string, DayAgg>) => [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    return { days: srt(d), weeks: srt(w) };
  })();
  // every chart: trades, win rate and P/L of each strategy (script or demo, the filters above)
  const tfTable = (() => {
    const ps = strat < 0 ? [0, 1, 2, 3] : [strat];
    const per = ps.map((i) => rowsOf(i).filter((r) => res === "all" || r.res === res));
    const tfs = ALL_TFS.filter((t) => per.some((rows) => rows.some((r) => r.tf === t)));
    return { ps, rows: tfs.map((t) => ({ tf: t, cells: per.map((rows) => cellOf(rows.filter((r) => r.tf === t))) })), total: per.map((rows) => cellOf(rows)) };
  })();
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pageRows = shown.slice(Math.min(page, pages - 1) * PAGE, Math.min(page, pages - 1) * PAGE + PAGE);
  useEffect(() => { setPage(0); }, [strat, demo, tf, days, dFrom, dTo, session, side, res]);

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const sumWs = wb.addWorksheet("Summary");
    sumWs.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 }];
    sumWs.addRow(["Golden Gate demos", dayLabel, tf.length ? tf.map(tfLabel).join(" ") : "all charts", session === "all" ? "all sessions" : SESSION_LABELS[session], side === "all" ? "both sides" : side]).font = { bold: true, size: 14 };
    sumWs.addRow([]);
    sumWs.addRow(["Golden Bounce from the script (1 lot at E1)", "Zones", "Golden Run", "Golden Strike", "Golden Split"]).font = { bold: true };
    sumWs.addRow(["Total", sShown.length, Math.round(sRun * 100) / 100, Math.round(sStrike * 100) / 100, Math.round(sSplit * 100) / 100]);
    for (const [w, o] of weeks) sumWs.addRow([`Week of ${w}`, o.n, Math.round(o.run * 100) / 100, Math.round(o.strike * 100) / 100, Math.round(o.split * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Golden Guard, M1-M6 zones with a Guard result (same zones)", "Zones", "Golden Guard", "Golden Run", "Golden Strike", "Golden Split"]).font = { bold: true };
    sumWs.addRow(["Total", sGuard.n, Math.round(sGuard.guard * 100) / 100, Math.round(sGuard.run * 100) / 100, Math.round(sGuard.strike * 100) / 100, Math.round(sGuard.split * 100) / 100]);
    for (const [w, o] of weeks) if (o.gn > 0) sumWs.addRow([`Week of ${w}`, o.gn, Math.round(o.guard * 100) / 100, Math.round(o.grun * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Rebound / Reclaim from the script (1 lot)", "Triggers", "Traded", "Wins", "P/L traded (USD)"]).font = { bold: true };
    sumWs.addRow(["Golden Break (breakers armed / triggered)", brS.n, brS.traded, brS.wins, Math.round(brS.usd * 100) / 100]);
    sumWs.addRow(["Golden Rebound", rbS.n, rbS.traded, rbS.wins, Math.round(rbS.usd * 100) / 100]);
    sumWs.addRow(["Golden Reclaim", rcS.n, rcS.traded, rcS.wins, Math.round(rcS.usd * 100) / 100]);
    sumWs.addRow([]);
    // Kaiser 11 Dec: the Golden Run with the rules (what the demo script takes) and without them (what the script really traded)
    sumWs.addRow(["Golden Run from the script, 1 lot (cost $17 a trade)", "Trades with the rules", "With the rules (USD)", "With the rules, after cost", "Trades without the rules", "Without the rules (USD)", "Without, after cost", "Golden Strike with the skips on", "Golden Split with the skips on", "Golden Guard with the skips on (trades)"]).font = { bold: true };
    const rsRow = (name: string, r: ReturnType<typeof ruleStat>) => sumWs.addRow([name, r.n, Math.round(r.usd * 100) / 100, Math.round(r.cost * 100) / 100, r.rawN, Math.round(r.rawUsd * 100) / 100, Math.round(r.rawCost * 100) / 100, Math.round(r.strike * 100) / 100, Math.round(r.split * 100) / 100, r.gN ? `${Math.round(r.guard * 100) / 100} (${r.gN})` : ""]);
    PLAYS.forEach((p, i) => rsRow(p, ruleStat(scriptRows(i))));
    rsRow("All four", ruleStat([0, 1, 2, 3].flatMap(scriptRows))).font = { bold: true };
    sumWs.addRow([]);
    sumWs.addRow(["Rules (a mark YES = not taken; the moving day: taken). Rows from before the switch-on keep their result.", "Strategy", "Switched on (UTC)", `This week (${thisWeek}): trades`, "This week: made / would have made (USD)", "All time: trades", "All time: made / would have made (USD)"]).font = { bold: true };
    for (const r of rulesFor([0, 1, 2, 3])) sumWs.addRow([`${r.rule} (${RULE_INFO[r.rule][1]})`, RULE_INFO[r.rule][0], RULE_INFO[r.rule][2], r.wkN, Math.round(r.wkUsd * 100) / 100, r.n, Math.round(r.usd * 100) / 100]);
    sumWs.addRow(["Reclaim daily limit", "Golden Reclaim", "OFF from 11 Dec 2026 21:45 UTC"]);
    sumWs.addRow(["Rule 3 (paper mark)", "Golden Bounce", "mark only"]);
    sumWs.addRow([]);
    sumWs.addRow([`By week and New York day (from 16:45 New York), ${strat < 0 ? "all four" : PLAYS[strat]}`, "Trades with the rules", "With the rules (USD)", "With the rules, after cost", "Trades without the rules", "Without the rules (USD)", "Without, after cost"]).font = { bold: true };
    for (const [w, o] of byDay.weeks) {
      sumWs.addRow([`Week of ${w}`, o.n, Math.round(o.usd * 100) / 100, Math.round((o.usd - COST * o.n) * 100) / 100, o.rn, Math.round(o.rusd * 100) / 100, Math.round((o.rusd - COST * o.rn) * 100) / 100]).font = { bold: true };
      for (const [d, x] of byDay.days.filter(([d]) => nyWeekOf(d) === w)) sumWs.addRow([`   ${d}`, x.n, Math.round(x.usd * 100) / 100, Math.round((x.usd - COST * x.n) * 100) / 100, x.rn, Math.round(x.rusd * 100) / 100, Math.round((x.rusd - COST * x.rn) * 100) / 100]);
    }
    sumWs.addRow([]);
    // Kaiser 12 Dec K5: by Move score, at each lot, dollars added by the larger lots by week, the clear 15-minute trend and the cold brake
    {
      const r2 = (x: number) => Math.round(x * 100) / 100, all4 = [0, 1, 2, 3].flatMap(scriptRows).filter((r) => r.rl && r.rl.pl != null);
      const kRows = all4.filter((r) => r.rl!.inR), P = (r: Row) => r.rl!.pl ?? 0, LT = (r: Row) => r.rl!.k?.lot ?? 1, wkOf = (r: Row) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0)));
      sumWs.addRow(["Move score (trades with the rules; K1)", "Trades", "Win rate (after $17)", "Result at 1 lot (USD)", "Result at the lot used (USD)"]).font = { bold: true };
      for (const n of [0, 1, 2, 3, -1]) { const xs = kRows.filter((r) => (r.rl!.k?.ms ?? -1) === n);
        sumWs.addRow([n < 0 ? "no reading (1-minute data missing)" : `Move score ${n}`, xs.length, xs.length ? `${Math.round((xs.filter((r) => P(r) - COST > 0).length / xs.length) * 100)}%` : "", r2(sum(xs.map(P))), r2(sum(xs.map((r) => P(r) * LT(r))))]); }
      sumWs.addRow([]);
      sumWs.addRow(["Lot used (K1 Move score + K2 EMA 50 cell)", "Trades", "Result at 1 lot (USD)", "Result at the lot used (USD)", "At the lot used, after $17 a lot"]).font = { bold: true };
      for (const l of [1, 1.5, 2]) { const xs = kRows.filter((r) => LT(r) === l); sumWs.addRow([`${l} lot`, xs.length, r2(sum(xs.map(P))), r2(sum(xs.map((r) => P(r) * l))), r2(sum(xs.map((r) => (P(r) - COST) * l)))]); }
      sumWs.addRow([]);
      sumWs.addRow(["By week (New York)", "Dollars added by the larger lots", "Clear 15-minute trend: Bounces skipped", "Its paper result (USD)", "Cold brake: Bounces marked", "Their result (USD)"]).font = { bold: true };
      const k3 = all4.filter((r) => r.rl!.marks.includes("Clear 15-minute trend")), cb = kRows.filter((r) => r.play === 0 && lab.brake.has(nyDayOf(Date.parse(r.rl!.t0))));
      for (const w of [...new Set(all4.map(wkOf))].sort().reverse()) { const a = kRows.filter((r) => wkOf(r) === w), b = k3.filter((r) => wkOf(r) === w), c = cb.filter((r) => wkOf(r) === w);
        sumWs.addRow([`Week of ${w}`, r2(sum(a.map((r) => P(r) * (LT(r) - 1)))), b.length, r2(sum(b.map(P))), c.length, r2(sum(c.map(P)))]); }
      sumWs.addRow([]);
    }
    sumWs.addRow(["Live demo accounts (MT5 demos not connected yet)", "Trades", "Closed", "Wins", "P/L (USD)"]).font = { bold: true };
    for (const p of PLAYS) { const s = per(p); sumWs.addRow([p, s.n, s.closed, s.wins, Math.round(s.usd * 100) / 100]); }
    // Kaiser 11 Dec evening (item 7): big chart, double, first target, grade / recommended lot / 100-day mark, the new rules
    const yN = (b: boolean) => (b ? "yes" : "no"), lb = (k: string) => lab.info.get(k);
    const labCols = (k: string, tf: string, t1: number | string | null, t1x?: string) => { const l = lb(k); return [yN(Number(tf) >= 20), l ? yN(l.dbl) : "", t1 ?? "", t1x ?? ""]; };
    // Kaiser 12 Dec Part K columns: the three readings, Move score, EMA 50 cell, lot used, result at the lot used, order-block candle
    const kCols = (key: string, side: string, play: number, res: number | null, zid: string) => { const k = kOf(key, side, play), wa = (b: boolean) => (b ? "with" : "against");
      return [...(k ? [wa(k.t15), wa(k.s4), k.pos, yN(k.gh), k.ms, k.cell == null ? "" : yN(k.cell), k.lot, res == null ? "" : Math.round(res * k.lot * 100) / 100] : ["", "", "", "", "", "", "", ""]), utc(isoOfUnix(zid) || null)]; };
    const zidOf = (key: string) => key.split("|").pop()?.split("_")[0] ?? "";
    const labB = (z: ScriptZone) => { const e = num(z.entry), dir = z.side.toLowerCase() === "buy" ? 1 : -1, l = lb(`0|${z.key}${z.touch}`);
      const t1 = low6(z.tf) ? (e == null ? "" : Math.round((e + dir * 7) * 1000) / 1000) : num(z.tp.split("/")[0]?.trim()) ?? "";
      return [...labCols(`0|${z.key}${z.touch}`, z.tf, t1, z.t1x), l?.grade ?? "", l ? l.lot : "", dir === -1 && z.d100 ? "yes" : z.gate.split("~").length > 6 ? "no" : "", yN(nyFirst(z.touch)), yN(lateHours(z.touch)),
        ...kCols(z.key, z.side, 0, z.run, zidOf(z.key)), ...(() => { const k = kOf(z.key, z.side, 0); return k ? [yN(k.clear), k.clear ? k.kdir : "", yN(k.k3)] : ["", "", ""]; })(), yN(lab.brake.has(nyDayOf(Date.parse(z.touch))))]; };
    const labBr = (x: BrRow) => { const ny = !!x.paperTrig && nyFirst(x.t), lh = !!x.paperTrig && lateHours(x.t), ga = x.ga === "1" || x.ga === "2", gb = x.gb === "1" || x.gb === "2";
      return [x.gw ?? "", x.ga ? yN(ga) : "", x.gb ? yN(gb) : "", x.paperTrig ? yN(ny) : "", x.paperTrig ? yN(lh) : "", (ga || gb || ny || lh) && x.paperTrig ? x.res ?? "" : "", ...labCols(`1|${x.key}`, x.tf, num(x.tp), x.t1x), ...kCols(x.key, x.side, 1, x.res, x.zid)]; };
    const labRr = (x: RrRow, i: number) => { const live = x.traded || /^(SKIP|PAUSE): /.test(x.why), h = oldH(x), l = num(x.lvl), dir = x.side.toLowerCase() === "buy" ? 1 : -1;
      const marks = i === 3 ? [live && h != null && h > 72, live && nyFirst(x.trig)] : [live && lateHours(x.trig)];
      const t1 = l == null || x.d == null ? "" : Math.round((l + dir * (x.m5 ? 7 : (i === 2 ? 0.5 : 1) * x.d)) * 1000) / 1000;
      return [...marks.map((m) => (live ? yN(m) : "")), marks.some(Boolean) ? x.own ?? "" : "", ...labCols(`${i}|${x.key}`, x.tf, t1, x.t1x), ...kCols(x.key, x.side, i, x.own, x.zid)]; };
    const zs = wb.addWorksheet("Bounce from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    zs.columns = [["Zone ID", 30], ["Chart", 7], ["Side", 6], ["Touch candle UTC", 19], ["Touch / fill time UTC", 17], ["Script result", 12], ["E1", 10], ["SL", 10], ["Take profit", 26], ["Virtual result", 14], ["Golden Run (USD)", 13], ["Golden Strike (USD)", 13], ["Golden Split (USD)", 13], ["Golden Guard (USD, M1-M6)", 13], ["Golden Guard exit UTC", 17], ["Result source", 34], ["Tag", 12],
      ["Exit time UTC (virtual, last part closed)", 17], ["H4 trend at entry", 8], ["H1 against H4 (closed H1 candles in a row)", 11], ["Rule 1 skip (Monday start, H4 against)", 11], ["Rule 3 would skip", 10], ["Day's open", 10], ["Taken by Moving day", 9], ["Moving day: E1 beyond the day's open (H1 ATRs)", 11], ["Skipped by the news rule (Fed block: FOMC to 16:45 NY, mark only before 10 Dec)", 14], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["Grade (at the touch)", 10], ["Recommended lot (paper)", 8], ["100-day mark (SELL, mark only)", 9], ["Skipped by the New York pause (08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (16:00-19:00 NY)", 10], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19], ["Clear 15-minute trend", 8], ["Its direction", 7], ["Skipped by the clear 15-minute trend", 9], ["Cold brake would skip", 8]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    // Kaiser 9 Dec: gate log + "~H4 trend~Rule 3 count~Rule 1 hit" (Golden_Bounce v1.37 on)
    // Golden_Bounce v1.38 Rule 4: a traded zone with gate pot SKIP was taken by Rule 4
    const rulesOf = (z: ScriptZone) => {
      const [g0, ...ex] = z.gate.split("~"), tu = Number(g0.split(",")[30]), sd = z.side.toLowerCase() === "buy" ? 1 : -1;
      const h4 = ex[0] ? Number(ex[0]) : null, r3 = ex[1] ? Number(ex[1]) : null;
      return [z.exitT ?? "", h4 === 1 ? "up" : h4 === -1 ? "down" : "", r3 ?? "", z.reason.includes("MONDAY START") || ex[2] === "1" ? "yes" : ex[2] === "0" ? "no" : "",
        h4 == null || r3 == null ? "" : tu === sd && h4 === -sd && r3 >= 48 ? "yes" : "no", num(ex[4] ?? "") ?? "", mdLive(z) ? "yes" : "no",
        (ex[3] ?? "").includes(".") ? Number(ex[3]) : "", fedMark(Date.parse(z.touch) / 1000) ? "yes" : "no"];
    };
    const srcOf = (z: ScriptZone) => bounceSource(z);
    for (const z of sShown) zs.addRow([z.key.replace(/^BGXI\|/, "").replace(/\|/g, "-"), tfLabel(z.tf), z.side.toUpperCase(), z.candle, utc(z.touch), z.result, num(z.entry) ?? z.entry, num(z.sl) ?? z.sl, z.tp, z.vres, z.run ?? "", z.strike ?? "", z.split ?? "", z.guard ?? "", z.guardT ?? "", srcOf(z), z.reason === "REOPEN SKIP" ? "reopen skip" : mdLive(z) ? "TAKEN: MOVING DAY" : "", ...rulesOf(z), ...labB(z)]);
    // Kaiser 9 Dec: every zone the gate skipped, with its paper results (the same exits, 1 lot at E1, from the touch minute)
    const kw = wb.addWorksheet("Bounce skipped by the gate", { views: [{ state: "frozen", ySplit: 1 }] });
    kw.columns = [["Zone ID", 30], ["Chart", 7], ["Side", 6], ["Touch time UTC", 17], ["Why the gate skipped it", 44], ["E1", 10], ["Paper result", 14], ["Golden Run (USD)", 13], ["Golden Strike (USD)", 13], ["Golden Split (USD)", 13], ["Golden Guard (USD, M1-M6)", 13],
      ["Exit time UTC (Run, last part closed)", 17], ["Golden Guard exit UTC", 17], ["Result source", 40], ["Day's open", 10], ["Taken by Moving day (RANGING skips)", 10], ["Moving day: E1 beyond the day's open (H1 ATRs)", 11], ["Moving day distance source", 16], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["Grade (at the touch)", 10], ["Recommended lot (paper)", 8], ["100-day mark (SELL, mark only)", 9], ["Skipped by the New York pause (08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (16:00-19:00 NY)", 10], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19], ["Clear 15-minute trend", 8], ["Its direction", 7], ["Skipped by the clear 15-minute trend", 9], ["Cold brake would skip", 8]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    const mdCols = (z: ScriptZone) => { const g = z.gate.split("~"), dop = num(g[5] ?? "") ?? ""; if (!z.reason.startsWith("SKIP RANGING")) return [dop, "", "", ""];
      const m = mdOf(z); return [dop, m.dist == null ? "" : m.take ? "yes" : "no", m.dist ?? "", m.dist == null ? "" : (g[4] ?? "").includes(".") ? "script" : "recalculated (H1 ATR from OANDA 1-minute)"]; };
    for (const z of skShown) kw.addRow([z.key.replace(/^BGXI\|/, "").replace(/\|/g, "-"), tfLabel(z.tf), z.side.toUpperCase(), utc(z.touch), z.reason, num(z.entry) ?? z.entry, z.vres, z.run ?? "", z.strike ?? "", z.split ?? "", z.guard ?? "", z.exitT ?? "", z.guardT ?? "", srcOf(z), ...mdCols(z), ...labB(z)]);
    const bw = wb.addWorksheet("Break from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    bw.columns = [["Zone ID", 30], ["Chart", 7], ["Breaker side", 8], ["First touch UTC", 17], ["Fill / touch UTC", 17], ["d ($)", 8], ["Stop entry", 10], ["SL (E4)", 10], ["TP", 10], ["Triggered", 8], ["Exit / why", 26], ["Result runner exit, 1 lot (USD)", 12], ["Exit UTC", 17], ["Size", 6], ["Speed15", 8], ["H1 ADX", 7], ["Session", 9],
      ["Virtual 100-pip stop on M5 close (USD)", 14], ["Virtual 100-pip stop on touch (USD)", 14], ["Move for ($)", 9], ["Move against ($)", 9], ["M5 close beyond the stop (pips)", 11], ["Virtual version 1: all out at TP / SL E4 / 4 h (USD)", 14], ["Golden Strike: all out at the TP (USD)", 13], ["Golden Split: half at the TP, half at TP2 (USD)", 13], ["Traded stop", 12], ["Virtual runner with the zone stop E4 (USD)", 13],
      ["Day's open used", 10], ["Rule 2 skip (wrong side of the day's open)", 11], ["Rule 2: paper result, runner exit (USD)", 13],
      ["Yesterday's high swept today", 10], ["Yesterday's low swept today", 10], ["Skipped by Golden Sweep", 10], ["Golden Sweep: paper result, runner exit (USD)", 13], ["Golden Sweep marks source", 16],
      ["Skipped by the Fed block (FOMC to 02:45 PKT; rule from 10 Dec, older rows: mark only)", 14], ["Script history after the update (9 Dec rows: the Fed block applied backwards)", 30], ["Gate's reason for the zone", 24], ["Skipped by switch A (gate reason DON'T FIGHT)", 10], ["Skipped by switch B (gate reason P4)", 10], ["Skipped by the New York pause (fill 08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (fill 16:00-19:00 NY)", 10], ["Switch A / B / pauses: paper result, runner exit (USD)", 13], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    const ynB = (b: boolean | null | undefined) => (b == null ? "" : b ? "yes" : "no");
    for (const x of brShown) bw.addRow([x.key.replace(/^GBRK\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, utc(x.t), x.d ?? "", num(x.entry) ?? x.entry, num(x.stp) ?? x.stp, num(x.tp) ?? x.tp, x.trig ? "yes" : x.r2 === "2" ? "no (Rule 2)" : x.sw === "2" ? "no (Golden Sweep)" : "no", x.r2 === "2" ? `NOT PLACED: WRONG SIDE OF DAY'S OPEN (paper: ${x.why})` : x.sw === "2" ? `SKIP: GOLDEN SWEEP (high swept ${x.hs ? "yes" : "no"}, low swept ${x.ls ? "yes" : "no"}; paper: ${x.why})` : x.why, x.trig ? x.res ?? "" : "", x.exit, x.size, num(x.speed) ?? x.speed, num(x.adx) ?? x.adx, x.sess, x.v100c ?? "", x.v100t ?? "", x.mfe ?? "", x.mae ?? "", x.beyond, x.v1 ?? "", x.strike ?? "", x.split ?? "", x.m5stop ? `100p M5 close (${stop100(x.entry, x.side)})` : "E4", x.runE4 ?? "",
      num(x.dop) ?? x.dop ?? "", x.r2 === "2" || x.r2 === "1" ? "yes" : x.r2 === "0" ? "no" : "", (x.r2 === "2" || x.r2 === "1") && x.paperTrig ? x.res ?? "" : "",
      ynB(x.hs), ynB(x.ls), x.sw === "2" ? "yes" : x.sw === "1" ? "yes (mark only)" : x.sw === "0" ? "no" : "", x.sw === "2" ? x.res ?? "" : "", x.swSrc ?? "", x.fed ? "yes" : x.paperTrig ? "no" : "", x.nowWhy ?? "", ...labBr(x)]);
    // Kaiser 9 Dec: Reclaim daily loss limit (Reclaim EA v1.61: -20,000 USD at 1 lot, closed Reclaim trades of the New York
    // trading day from 16:45 NY, Reclaim charts M1-H1): would the bot have skipped this trigger? A skipped trigger adds nothing.
    const RC_LIMIT = 20000, RC_TFS = new Set(["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"]);
    const nyDay = (ms: number) => new Date(ms + 7.25 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const yn = (b: boolean | null) => (b == null ? "" : b ? "yes" : "no");
    const rcLimit = new Map<string, string>();
    {
      const done: { day: string; ex: number; pl: number }[] = [];
      for (const x of rr.rc.filter((r) => r.traded && RC_TFS.has(r.tf)).sort((a, b) => Date.parse(a.trig) - Date.parse(b.trig))) {
        const t = Date.parse(x.trig), day = nyDay(t);
        const sum = done.filter((d) => d.day === day && d.ex <= t / 1000).reduce((acc, d) => acc + d.pl, 0);
        const skip = sum <= -RC_LIMIT;
        rcLimit.set(x.key, skip ? "yes" : "no");
        if (!skip && x.exitU != null && x.own != null) done.push({ day, ex: x.exitU, pl: x.own });
      }
    }
    for (const [nm, which] of [["Rebound from the script", "rbs"], ["Reclaim from the script", "rcs"]] as const) {
      const ws = wb.addWorksheet(nm, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = [["Zone ID", 30], ["Chart", 7], ["Trade side", 7], ["First touch UTC", 17], ["Break UTC", 17], ["Trigger UTC", 17], ["d ($)", 8], ["Entry level", 10], ["Stop", 10], ["Traded", 7], ["Why not", 30], ["Gate", 7], ["Result own exit (USD)", 13], ["Exit time UTC (own result)", 17],
        ...RR_V.map((v) => [`Virtual ${v} (USD)`, 13]), ["Move for ($)", 9], ["Move against ($)", 9], ["Stop traded", 12], ["M5 close beyond the stop (pips)", 11], ["Golden Strike: all out at TP1 (USD)", 13], ["Golden Split: half at TP1, half at TP2 (USD)", 13], ["Gate inputs (base, gap14, gap50, struct M30, struct H1, fast M15, fast H1, fast, M30 EMA, zone break, rule, trend used, pot, session, H1 ADX)", 60],
        ...(which === "rcs" ? [["Skipped by the daily limit (-20,000 at 1 lot, New York day; OFF from 11 Dec 21:45 UTC: paper mark only)", 14], ["Skipped by Golden Flow", 10], ["H1 efficiency (12)", 10], ["Day range / H1 ATR", 10], ["Skipped by Golden Pulse", 10], ["Golden Pulse readings source", 16], ["Golden Flow / Golden Pulse: paper result of the skipped trade (USD)", 13], ["Hours from the break to the trigger", 9], ["Skipped by old trigger (more than 72 h after the break; mark only)", 10]] : []),
        ["News window: paper result, the script's own exit (USD; M1-M6 Reclaim: 100-pip M5 close stop, else own runner)", 14],
        ["Skipped by the Fed block (FOMC to 02:45 PKT; rule from 10 Dec, older rows: mark only)", 14], ["Script history after the update (9 Dec rows: the Fed block applied backwards)", 30], ...(which === "rcs" ? [["Skipped by the old-trigger skip (more than 72 h)", 10], ["Skipped by the New York pause (trigger 08:00-09:00 NY)", 10]] : [["Skipped by the late-hours pause (trigger 16:00-19:00 NY)", 10]]), ["Old trigger / pause: paper result, own exit (USD)", 13], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      // Kaiser 11 Dec: a trigger blocked by the news window, its paper result with the script's own exit (= v 100p M5 close when that
      // stop is traded, else v own runner: the same value as "Result own exit" on every traded row)
      const newsPaper = (x: RrRow) => (x.why.startsWith("NEWS") ? (x.m5 ? x.v[5] : x.v[0]) ?? "" : "");
      for (const x of rrOf(which)) ws.addRow([x.key.replace(/^GR[BC]\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, x.brk, utc(x.trig), x.d ?? "", num(x.lvl) ?? x.lvl, num(x.stp) ?? x.stp, x.traded ? "yes" : "no", x.why, x.gate, x.own ?? "", x.exitT ?? "", ...x.v.map((v) => v ?? ""), x.mfe ?? "", x.mae ?? "", x.m5 ? "M5 close 100p" : "zone", x.beyond, x.strike ?? "", x.split ?? "", x.ginp, ...(which === "rcs" ? [x.traded ? rcLimit.get(x.key) ?? "" : "", yn(x.fl), x.eff ?? "", x.drr ?? "", yn(x.pu), x.fpSrc, !x.traded && x.why.startsWith("SKIP: GOLDEN") ? x.own ?? "" : "", oldH(x) ?? "", oldH(x) == null ? "" : (oldH(x) ?? 0) > 72 ? "yes" : "no"] : []), newsPaper(x), x.fed ? "yes" : "no", x.nowWhy, ...labRr(x, which === "rcs" ? 3 : 2)]);
    }
    for (const p of PLAYS) {
      const ws = wb.addWorksheet(p, { views: [{ state: "frozen", ySplit: 1 }] });
      const gc = GOLDEN_COLS[p];
      ws.columns = [["Date", 11], ["Account", 26], ["Tag", 12], ["Chart", 7], ["Side", 6], ["Entry", 20], ["Result", 8], ["Pips", 8], ["P/L (USD)", 12], ...gc.map((c) => [c, c === "gate inputs" || c === "virtual reasons" ? 50 : 14])].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      for (const t of lShown.filter((x) => x.play === p)) ws.addRow([t.date, t.bot, tagOf(t), t.tf, t.side.toUpperCase(), t.entry, isSwap(t) && !t.golden[5] ? t.golden[30] || "not filled" : t.result, t.pips ?? "", t.usd ?? "", ...gc.map((c, k) => (TIME_COLS.has(c) ? unixUtc(t.golden[k]) : num(t.golden[k]) ?? t.golden[k] ?? ""))]);
    }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `golden-gate-updated-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
  }

  const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const SRC = demo ? "Demo account" : "Script";

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GATE · 4 STRATEGIES</p><h1>Golden Gate <span>Updated</span></h1>
      <p className="subhead">The four Golden Gate strategies: Golden Bounce (first touch, gate trade), Golden Break (first touch, gate skip), Golden Rebound and Golden Reclaim (second touch after a broken zone). Script = the TradingView script of the strategy (every zone, 1 lot, runner exit: half at the first target, the rest stop at the fill, out on the M5 EMA50 close or the daily close). Demo account = the real trades of the strategy&apos;s EA on its MT5 demo account.</p></div></section>

    <section className="stats golden4" aria-label="The four strategies">
      {PLAYS.map((p, i) => {
        const r = ruleStat(scriptRows(i)), d = statOf(demoRows(i));
        return <article key={p} className={strat === i ? "active" : ""} onClick={() => setStrat(strat === i ? -1 : i)}>
          <span>{p} · script with the skips on</span>
          <strong className={cls(r.usd)}>{r.n || r.rawN ? usd(r.usd) : loading ? "…" : "no data yet"}</strong>
          <span>{r.n} trades{r.n ? `, ${pct(r.wins, r.n)} wins` : ""}{r.notTaken ? `, ${r.notTaken} not taken` : ""}</span>
          {r.hasTargets && <span>Strike <b className={cls(r.strike)}>{usd(r.strike)}</b> · Split <b className={cls(r.split)}>{usd(r.split)}</b>{r.gN > 0 ? <> · Guard <b className={cls(r.guard)}>{usd(r.guard)}</b> ({r.gN})</> : null}</span>}
          {r.rawN > 0 && <span>Without the rules: <b className={cls(r.rawUsd)}>{usd(r.rawUsd)}</b> ({r.rawN} trades)</span>}
          {(r.n > 0 || r.rawN > 0) && <span>After cost ($17 a trade): {usd(r.cost)} with / {usd(r.rawCost)} without</span>}
          <span>Demo: {d.closed ? `${usd(d.usd)} (${d.closed} trades${d.open ? `, ${d.open} open` : ""})` : d.open ? `${d.open} open` : "no trades yet"}</span>
        </article>;
      })}
    </section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Strategy</legend><div className="time-filter-buttons">
        <button type="button" className={strat < 0 ? "active" : ""} aria-pressed={strat < 0} onClick={() => setStrat(-1)}>All 4</button>
        {PLAYS.map((p, i) => <button key={p} type="button" className={strat === i ? "active" : ""} aria-pressed={strat === i} onClick={() => setStrat(i)}>{p.replace("Golden ", "")}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Results from</legend><div className="time-filter-buttons">
        <button type="button" className={!demo ? "active" : ""} aria-pressed={!demo} onClick={() => setDemo(false)}>Script (TradingView)</button>
        <button type="button" className={demo ? "active" : ""} aria-pressed={demo} onClick={() => setDemo(true)}>Demo account (EA)</button>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Timeframe (pick several)</legend><div className="time-filter-buttons">
        {["all", ...ALL_TFS].map((v) => { const on = v === "all" ? tf.length === 0 : tf.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleTf(v)}>{v === "all" ? "All" : tfLabel(v)}</button>; })}
        {TF_GROUPS.map(([label, gr]) => { const on = tf.length === gr.length && gr.every((x) => tf.includes(x)); return <button key={label} type="button" className={`tv-tf-group${on ? " active" : ""}`} aria-pressed={on} onClick={() => setTf(on ? [] : gr)}>{label}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {DAY_OPTIONS.map(({ value, label }) => <button key={value} type="button" className={days === value ? "active" : ""} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
        {days === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Session</legend><div className="time-filter-buttons">
        {(["all", "asian", "london", "newyork"] as const).map((v) => <button key={v} type="button" className={session === v ? "active" : ""} aria-pressed={session === v} onClick={() => setSession(v)} title={v === "all" ? undefined : `${SESSION_LABELS[v]}: ${sessionRange(v)} Pakistan time`}>{v === "all" ? "All" : <>{SESSION_LABELS[v]}<span className="tv-range">{sessionRange(v)}</span></>}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Side</legend><div className="time-filter-buttons">
        {([["all", "All"], ["buy", "Buy"], ["sell", "Sell"]] as const).map(([v, label]) => <button key={v} type="button" className={side === v ? "active" : ""} aria-pressed={side === v} onClick={() => setSide(v)}>{label}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Result</legend><div className="time-filter-buttons">
        {([["all", "All"], ["win", "Win"], ["be", "Breakeven"], ["loss", "Loss"], ["notraded", "Not traded"], ["open", "Open"]] as const).map(([v, label]) => <button key={v} type="button" className={res === v ? "active" : ""} aria-pressed={res === v} onClick={() => setRes(v)}>{label}</button>)}
      </div></fieldset>
    </section>

    {!demo && <section className="stats tv-stats tv-stats-10" aria-label="Results with the skips on">
      <article><span>Trades (script with the skips on)</span><strong>{stR.n}</strong></article>
      <article><span>Win</span><strong className="positive">{stR.wins}</strong></article>
      <article><span>Breakeven</span><strong>{stR.be}</strong></article>
      <article><span>Loss</span><strong className="negative">{stR.losses}</strong></article>
      <article><span>Not traded</span><strong>{stR.notTaken}</strong></article>
      <article><span>Win rate</span><strong>{pct(stR.wins, stR.n)}</strong></article>
      <article><span>Golden Run P/L (skips on, 1 lot)</span><strong className={cls(stR.usd)}>{stR.n ? usd(stR.usd) : "—"}</strong>
        <small>As traded: {usd(stR.rawUsd)} ({stR.rawN})</small><small>After $17 cost: {usd(stR.cost)}</small><small>At the lot used (Move score / EMA 50 cell): {usd(stR.lotUsd)} · after cost {usd(stR.lotCost)}</small></article>
      <article><span>Golden Strike P/L (all at TP1)</span><strong className={cls(stR.strike)}>{stR.hasTargets ? usd(stR.strike) : "—"}</strong><small>As traded: {usd(st.strike)}</small></article>
      <article><span>Golden Split P/L (half TP1, half TP2)</span><strong className={cls(stR.split)}>{stR.hasTargets ? usd(stR.split) : "—"}</strong><small>As traded: {usd(st.split)}</small></article>
      <article><span>Golden Guard P/L (M1-M6, 30% at TP1)</span><strong className={cls(stR.guard)}>{stR.gN ? usd(stR.guard) : "—"}</strong><small>{stR.gN ? `${stR.gN} trades · Run same ${usd(stR.gRun)}` : "from v1.39"}</small></article>
    </section>}

    {demo && <section className="stats tv-stats" aria-label="Results">
      <article><span>Trades ({SRC.toLowerCase()})</span><strong>{st.closed}</strong></article>
      <article><span>Win</span><strong className="positive">{st.wins}</strong></article>
      <article><span>Breakeven</span><strong>{st.be}</strong></article>
      <article><span>Loss</span><strong className="negative">{st.losses}</strong></article>
      <article><span>Not traded</span><strong>{st.skipped}</strong></article>
      <article><span>Win rate</span><strong>{pct(st.wins, st.closed)}</strong></article>
      <article><span>Golden Run P/L ({SRC.toLowerCase()}, 1 lot)</span><strong className={cls(st.usd)}>{st.closed ? usd(st.usd) : "—"}</strong></article>
    </section>}

    {error && <p className="notice">{error}</p>}
    {hidden.length > 0 && <details style={{ margin: "0 0 14px", color: "#9caaa6", fontSize: 13 }}><summary style={{ cursor: "pointer" }}>Data check: {hidden.length === 1 ? "1 note" : `${hidden.length} notes`} on the script results</summary>{hidden.map((h) => <p key={h} style={{ margin: "6px 0 0" }}>{h}</p>)}</details>}
    <section className="table-card">
      <div className="table-title"><h2>{strat < 0 ? "All 4 strategies" : PLAYS[strat]} · {SRC}</h2><span className="tv-title-right">{loading ? "Loading…" : `${shown.length} row${shown.length === 1 ? "" : "s"}`}<button type="button" className="tv-export" disabled={loading} onClick={() => { exportExcel().catch(() => setError("Could not make the Excel file.")); }}>Export Excel</button></span></div>
      <div className="table-wrap"><table className="entries-table tv-table"><thead><tr><th>Time (Pakistan) / Opened / Zone / Chart / Session</th><th>Strategy / Side / Result / Trend / Gate</th><th>Zone / Entry (✓ filled) / Stop</th><th>Take Profit</th><th>P/L 1 lot: Run / Strike / Split · Exit</th>{!demo && <th>Demo account (MT5)</th>}<th>Max Move for / against</th><th>Other results (virtual, 1 lot)</th><th>Details</th></tr></thead>
        <tbody>{shown.length === 0 ? <tr><td className="empty" colSpan={demo ? 8 : 9}>{loading ? "Loading…" : demo ? "No demo account trades yet - the EA sends its trades from the day it runs." : "No script results for these filters yet - they come when the strategy's TradingView alerts run."}</td></tr> : pageRows.map((r) => { const dm = demo ? [] : demoOf(r); return <tr key={r.key}>
          <td><b>{r.tLabel ? `${r.tLabel}: ` : ""}{pktText(r.t)}</b>{r.times.filter(([, v]) => v).map(([k, v]) => <span key={k} className="entry-sub tv-opened">{k}: {pktText(v)}</span>)}<span className="entry-sub">XAUUSD · {tfLabel(r.tf)}</span><span className="entry-sub tv-session">{SESSION_LABELS[sessionOf(r.t)]} session</span></td>
          <td><span className="entry-sub"><b>{PLAYS[r.play]}</b></span>{!demo && labelOf(r) && <span className="entry-sub tv-gate" title="Label: grade (Bounce), win rate of its group (closed trades with the rules since 2 Nov, after $17 cost, recalculated at 17:00 New York), recommended lot (paper)">{labelOf(r)}</span>}<span className={`pill ${r.side.toLowerCase() === "buy" ? "gain" : "loss"}`}>{r.side.toUpperCase()}</span><span className="cell-stack"><span className={`pill ${RES_TONE[r.res]}`}>{RES_LABEL[r.res]}</span></span>
            {r.trend && <span className={`entry-sub ${r.trend === "with" ? "positive" : "negative"}`}>{r.trend === "with" ? "With trend" : "Against trend"}</span>}{r.market && <span className="entry-sub">{r.market}</span>}
            {r.pot && <span className={`entry-sub tv-pot tv-pot-${r.pot.toLowerCase()}`}>{r.pot === "P1" ? "P1 · with trend" : r.pot === "P2" ? "P2 · fade weak trend" : r.pot === "P3" ? "P3 · exhaustion fade" : r.pot === "P4" ? "P4 · weak trend" : `Pot ${r.pot}`}</span>}{r.gate && <span className="entry-sub tv-gate">{r.gate}</span>}</td>
          <td className="tv-levels">{r.levels.filter(([, v]) => v).map(([k, v, on]) => <span key={k} className={`entry-sub ${on ? "tv-lvl-on" : k.startsWith("SL") || k.startsWith("Stop") || k === "Zone SL" ? "negative" : ""}`}>{on ? "✓ " : ""}{k} {v}</span>)}</td>
          <td className={`tv-tps ${r.tps.length ? "positive" : ""}`}>{r.tps.length ? r.tps.map((p) => <span key={p} className="entry-sub">{p}</span>) : "—"}</td>
          <td><b className={cls(r.usd ?? 0)}>Run {money(r.usd)}</b>{r.res !== "notraded" && !demo && <><span className={`entry-sub ${cls(r.strike ?? 0)}`}>Strike {money(r.strike)}</span><span className={`entry-sub ${cls(r.split ?? 0)}`}>Split {money(r.split)}</span>{r.guard != null && <span className={`entry-sub ${cls(r.guard)}`}>Guard {money(r.guard)}</span>}</>}<span className="entry-sub" style={{ whiteSpace: "normal", minWidth: 150 }}>{r.exit || "—"}</span>{r.exitSub.map((x, k) => <span key={k} className="entry-sub">{x}</span>)}</td>
          {!demo && <td>{dm.length ? dm.map((t) => <span key={t.id} className="entry-sub"><b className={cls(t.usd ?? 0)}>{t.result === "open" ? "Running" : money(t.usd)}</b> · {t.result.toUpperCase()}{t.pips != null ? ` · ${t.pips}p` : ""}</span>) : <span className="entry-sub">not traded</span>}</td>}
          <td>{r.moveFor ? <span className="entry-sub positive">{r.moveFor}</span> : null}{r.moveAgainst ? <span className="entry-sub negative">{r.moveAgainst}</span> : null}{!r.moveFor && !r.moveAgainst ? "—" : null}</td>
          <td>{r.other.map(([k, v]) => <span key={k} className="entry-sub">{k}: {typeof v === "number" ? <span className={cls(v)}>{usd(v)}</span> : v == null || v === "" ? "—" : v}</span>)}</td>
          <td style={{ whiteSpace: "normal", minWidth: 220 }}>{r.details.length ? r.details.map((x, k) => <span key={k} className="entry-sub">{x}</span>) : "—"}</td></tr>; })}</tbody></table></div>
      {shown.length > PAGE && <div className="pagination">
        <button type="button" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>← Previous</button>
        <span>Page {Math.min(page, pages - 1) + 1} of {pages} · rows {Math.min(page, pages - 1) * PAGE + 1}–{Math.min(shown.length, (Math.min(page, pages - 1) + 1) * PAGE)} of {shown.length}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next →</button>
      </div>}
    </section>

    <section className="table-card">
      <div className="table-title"><h2>Every chart · {SRC}</h2><span className="tv-title-right">{demo ? "" : "with the skips on · "}Golden Run / Strike / Split · trades · win rate (1 lot)</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Chart</th>{tfTable.ps.map((i) => <th key={i}>{PLAYS[i]}</th>)}</tr></thead>
        <tbody>{tfTable.rows.length === 0 ? <tr><td className="empty" colSpan={1 + tfTable.ps.length}>{loading ? "Loading…" : "No results for these filters yet."}</td></tr> : <>
          {tfTable.rows.map((r) => <tr key={r.tf}><td><b>{tfLabel(r.tf)}</b></td>{r.cells.map((c, k) => <td key={k}>{c.closed ? <><b className={cls(c.usd)}>Run {usd(c.usd)}</b>{c.hasTargets && <><span className={`entry-sub ${cls(c.strike)}`}>Strike {usd(c.strike)}</span><span className={`entry-sub ${cls(c.split)}`}>Split {usd(c.split)}</span></>}{c.gN > 0 && <span className={`entry-sub ${cls(c.guard)}`}>Guard {usd(c.guard)} ({c.gN})</span>}<span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins{c.skipped ? ` · ${c.skipped} not ${demo ? "traded" : "taken"}` : ""}</span></> : c.skipped ? <span className="entry-sub">{c.skipped} not {demo ? "traded" : "taken"}</span> : "—"}</td>)}</tr>)}
          <tr><td><b>Total</b></td>{tfTable.total.map((c, k) => <td key={k}><b className={cls(c.usd)}>{c.closed ? `Run ${usd(c.usd)}` : "—"}</b>{c.hasTargets && <><span className={`entry-sub ${cls(c.strike)}`}>Strike {usd(c.strike)}</span><span className={`entry-sub ${cls(c.split)}`}>Split {usd(c.split)}</span></>}{c.gN > 0 && <span className={`entry-sub ${cls(c.guard)}`}>Guard {usd(c.guard)} ({c.gN})</span>}<span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins{c.skipped ? ` · ${c.skipped} not ${demo ? "traded" : "taken"}` : ""}</span></td>)}</tr></>}</tbody></table></div>
    </section>


    {!demo && !loading && <section className="table-card">
      <div className="table-title"><h2>Win rate by group · label</h2><span className="tv-title-right">trades taken with the rules since 2 Nov, closed before {pktText(new Date(lab.cut).toISOString())} (17:00 New York) · a win = above $17 cost · under 30 trades: count only · inside = touch 05:00-18:00 PKT</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr>{lab.groups.map(([k]) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody><tr>{lab.groups.map(([k, v]) => <td key={k}><b>{v}</b>{k === "Bounce TOP inside" && <span className="entry-sub">recommended lot 1.5 (paper)</span>}</td>)}</tr></tbody></table></div>
    </section>}

    {!demo && !loading && <section className="table-card">
      <div className="table-title"><h2>Rules · script</h2><span className="tv-title-right">a rule marks YES = not taken (the moving day: taken) · 1 lot, before cost · this week = New York week of {thisWeek}</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Rule</th><th>Strategy</th><th>On from (UTC)</th><th>This week: trades</th><th>This week: made / would have made</th><th>All time: trades</th><th>All time: made / would have made</th></tr></thead>
        <tbody>{rulesTable.map((r) => <tr key={r.rule}><td><b>{r.rule}</b><span className="entry-sub">{RULE_INFO[r.rule][1]}</span></td><td>{RULE_INFO[r.rule][0]}</td><td style={{ whiteSpace: "normal", minWidth: 180 }}>{RULE_INFO[r.rule][2]}</td>
          <td>{r.wkN}</td><td className={cls(r.wkUsd)}>{r.wkN ? usd(r.wkUsd) : "—"}</td><td>{r.n}</td><td className={cls(r.usd)}>{r.n ? usd(r.usd) : "—"}</td></tr>)}</tbody></table></div>
    </section>}

    {!demo && byDay.weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>By week and New York day · script</h2><span className="tv-title-right">New York day from 16:45 New York · 1 lot · cost $17 a trade</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of / day</th><th>Trades with the rules</th><th>With the rules</th><th>With the rules, after cost</th><th>Trades without</th><th>Without the rules</th><th>Without, after cost</th></tr></thead>
        <tbody>{byDay.weeks.map(([w, o]) => <Fragment key={w}>
          <tr><td><b>Week of {w}</b></td><td>{o.n}</td><td className={cls(o.usd)}><b>{usd(o.usd)}</b></td><td className={cls(o.usd - COST * o.n)}>{usd(o.usd - COST * o.n)}</td><td>{o.rn}</td><td className={cls(o.rusd)}>{usd(o.rusd)}</td><td className={cls(o.rusd - COST * o.rn)}>{usd(o.rusd - COST * o.rn)}</td></tr>
          {byDay.days.filter(([d]) => nyWeekOf(d) === w).map(([d, x]) => <tr key={d}><td style={{ paddingLeft: 24 }}>{d}</td><td>{x.n}</td><td className={cls(x.usd)}>{usd(x.usd)}</td><td className={cls(x.usd - COST * x.n)}>{usd(x.usd - COST * x.n)}</td><td>{x.rn}</td><td className={cls(x.rusd)}>{usd(x.rusd)}</td><td className={cls(x.rusd - COST * x.rn)}>{usd(x.rusd - COST * x.rn)}</td></tr>)}
        </Fragment>)}</tbody></table></div>
    </section>}

    {!demo && (strat === 0 || strat < 0) && weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Golden Bounce from the script, by week</h2></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Zones</th><th>Golden Run</th><th>Golden Strike</th><th>Golden Split</th><th>Golden Guard (M1-M6 zones)</th><th>Golden Run on the same zones</th></tr></thead>
        <tbody>{weeks.map(([w, o]) => <tr key={w}><td>{w}</td><td>{o.n}</td><td className={cls(o.run)}><b>{usd(o.run)}</b></td><td className={cls(o.strike)}>{usd(o.strike)}</td><td className={cls(o.split)}>{usd(o.split)}</td><td className={o.gn ? cls(o.guard) : ""}>{o.gn ? `${usd(o.guard)} (${o.gn})` : "—"}</td><td className={o.gn ? cls(o.grun) : ""}>{o.gn ? usd(o.grun) : "—"}</td></tr>)}</tbody></table></div>
    </section>}
  </main>;
}
