// Golden Signals (the team's developer note v9 of 12 Dec 2026): a record beside the Golden Gate demo script - nothing in the
// script's own trading changes. Built from the same rows as the Golden Gate Updated page (app/golden-demos/engine.ts).
//
// - Only Bounce (moving-day Bounces included) and Rebound trades the script really took with every rule and the five switches
//   of 11 Dec (rl.inS: the clear-15-minute-trend skip of 12 Dec is ignored here). One lot, the script's own exit, after $17.
// - Every time comparison on times cut to the minute (as the export shows them).
// - Block: same play and side, a trade joins when it comes 5 minutes or less after the block's last trade. One signal a block
//   per list: its first qualifying trade (same minute: the higher chart first). Signal hours 00:00-12:59 UTC.
// - Wide: Bounce M5+, Rebound M15+. Core: Bounce M10+, Rebound M15+. Top: a Core signal on M20+ or with a double.
// - Double: 1 to 14 minutes before the signal, another block on the same side had a Core-qualifying trade (signal hours).
// - Confirmed (each list on its own): a signal with a double (Top: on M20+ with a double) while no signal with the same label
//   is still open (open = entry minute until the exit minute; closed in the same minute or earlier no longer blocks).
// - Wide tier lot: Top 2, Core 1, Wide only 0.5 (settings).
// 15 Dec (time sections, PKT = UTC + 5): Early 00:00-03:59 UTC (05:00-08:59 PKT, the team), Community 04:00-12:59 UTC
// (09:00-17:59 PKT), Night 19:00-21:59 UTC (00:00-02:59 PKT, data only). Early + Community = the signal hours above, unchanged.
// The Night is built on its own (its own blocks, doubles and confirmed labels inside 19:00-21:59 UTC) and also takes the trades
// the bot's late-hours pause left out (from 21:00 UTC = 02:00 PKT) with their paper result (own exit, 1 lot), marked "bot paused".

import { COST, type Row } from "../golden-demos/engine";
import { tradingDayOf, tradingWeekOf } from "../trading-day";

export type ListName = "Top" | "Core" | "Wide" | "Confirmed Top" | "Confirmed Core" | "Confirmed Wide";
export const LISTS: ListName[] = ["Top", "Core", "Wide", "Confirmed Top", "Confirmed Core", "Confirmed Wide"];
export const TIER_LOTS_DEFAULT = { top: 2, core: 1, wide: 0.5 };
export type Section = "Early" | "Community" | "Night";
export const SECTIONS: Section[] = ["Early", "Community", "Night"];
export const SECTION_INFO: Record<Section, string> = { Early: "05:00-08:59 PKT (00:00-03:59 UTC) · the team", Community: "09:00-17:59 PKT (04:00-12:59 UTC) · the community", Night: "00:00-02:59 PKT (19:00-21:59 UTC) · data only" };
const sectionOf = (h: number): Section | null => (h < 4 ? "Early" : h < 13 ? "Community" : h >= 19 && h < 22 ? "Night" : null);

export type Trade = {
  key: string; zone: string; play: "Bounce" | "Rebound" | "Reclaim" | "Break"; tf: number; side: "buy" | "sell"; t0: string; min: number;   // entry minute (unix minutes)
  exitIso: string; exitMin: number;   // Infinity while open
  exitGuess: boolean;                 // closed but the script sent no exit time: the daily close (16:45 New York) is used, the latest it can be
  entry: string; pl: number | null;  // one lot, before cost (Run: the play's own exit)
  mapPl: number | null; mapHow: string;   // 16 Dec: the Golden Map exit of the same trade (one lot, before cost) and which exit it is
  block: number; hours: boolean;     // in the signal hours
  section: Section | null; paused: boolean;   // paused = the bot's late-hours pause left it out (Night, paper result)
  m15x: boolean;                     // 23 Dec Signals M15 filter: the last closed M15 candle at the entry minute closed against the trade's side of its EMA 50
  alone?: boolean;                   // 29 Dec: a level that only waits (golden-demos/waiting.ts): it joins a block that is there, never one of other waiting levels
  daily?: boolean | null;            // 23 Dec Community view: the daily-trend part of the tide (false = against the daily label)
};
export type Signal = Trade & {
  net: number | null;                // one lot after cost
  mapNet: number | null; mapTierNet: number | null;   // the Golden Map exit, one lot / tier lot, after cost
  double: boolean; wide: boolean; core: boolean; top: boolean;
  tier: "Top" | "Core" | "Wide"; tierLot: number; tierNet: number | null;
  confirmed: { Top: boolean; Core: boolean; Wide: boolean };
};

const cutMin = (iso: string) => Math.floor(Date.parse(iso) / 60000);
// 23 Dec "Signals M15 filter": the last M15 candle closed at or before the entry minute (quarter hours, built from the same
// 1-minute prices as the page) against its EMA 50: a buy below it, a sell above it; a close exactly on the EMA 50 does not count
const m15Against = (r: Row) => { const c = r.f4?.tide?.m15c ?? null; return r.side.toLowerCase() === "sell" ? c === "+" : c === "-"; };
// wide = on for the Wide-tier signals (not Top, not Core); rny / bm5 = the Reclaim New York and Break M5 tests (paper while off)
export type M15Set = { wide: boolean; rny: boolean; bm5: boolean };
export const M15_DEFAULT: M15Set = { wide: true, rny: false, bm5: false };
// a signal the switch holds back: only left out (blocks, doubles, confirmed labels and every count stay as they were worked out)
export const m15Held = (s: { tier: "Top" | "Core" | "Wide"; m15x: boolean }) => s.tier === "Wide" && s.m15x;
export const M15_TESTS: Partial<Record<TestName, keyof M15Set>> = { "Reclaim New York": "rny", "Break M5": "bm5" };
// the daily close 16:45 New York at or after minute m (both plays close there at the latest)
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const nyClose = (m: number) => {
  const p = Object.fromEntries(NY.formatToParts(new Date(m * 60000)).map((x) => [x.type, x.value]));
  const offMin = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 60000) - m);   // New York minus UTC, in minutes
  let c = Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day, 16, 45) / 60000) - offMin;
  if (c < m) c += 1440;
  return c;
};
const coreOk = (t: Trade) => t.hours && (t.play === "Bounce" ? t.tf >= 10 : t.tf >= 15);
const wideOk = (t: Trade) => t.hours && (t.play === "Bounce" ? t.tf >= 5 : t.tf >= 15);
const zoneOf = (key: string) => key.replace(/^(BGXI|GRB|GRC|GBRK)\|/, "").replace(/\|/g, "-");
// time order: the minute, then the higher chart first
const byTime = (a: Trade, b: Trade) => a.min - b.min || b.tf - a.tf || a.key.localeCompare(b.key);

// rows = the Bounce (play 0) and Rebound (play 2) rows of the Golden Gate Updated engine; night = build the Night section
export function buildSignals(rows: Row[], lots = TIER_LOTS_DEFAULT, night = false) {
  const trades: Trade[] = [];
  for (const r of rows) {
    if ((r.play !== 0 && r.play !== 2) || !r.rl || !(r.rl.inS || (night && r.rl.lh)) || !Number.isFinite(Date.parse(r.rl.t0))) continue;
    const exitIso = r.times.find(([k]) => k.startsWith("Closed"))?.[1] ?? "";
    const min = cutMin(r.rl.t0), h = new Date(min * 60000).getUTCHours();
    const hasExit = !!exitIso && Number.isFinite(Date.parse(exitIso)), closed = r.rl.pl != null;
    trades.push({ key: r.tk ?? r.key, zone: zoneOf(r.tk ?? r.key), play: r.play === 0 ? "Bounce" : "Rebound", tf: Number(r.tf), side: r.side.toLowerCase() === "sell" ? "sell" : "buy",
      t0: new Date(min * 60000).toISOString(), min, exitIso: hasExit ? exitIso : "", exitMin: hasExit ? cutMin(exitIso) : closed ? nyClose(min) : Infinity, exitGuess: !hasExit && closed,
      entry: r.entry, pl: r.rl.pl, mapPl: r.map ?? null, mapHow: r.mapHow ?? "", block: -1, hours: night ? h >= 19 && h < 22 : h < 13, section: sectionOf(h), paused: !r.rl.inS, m15x: m15Against(r), ...(r.alone ? { alone: true } : {}), daily: r.f4?.tide?.daily ?? null });
  }
  trades.sort(byTime);
  // blocks: per play and side, 5 minutes or less after the block's last trade
  let nb = 0;
  const last = new Map<string, { block: number; min: number }>();
  for (const t of trades) {
    const k = `${t.play}|${t.side}`, o = last.get(k);
    if (t.alone) { t.block = o && t.min - o.min <= 5 ? o.block : nb++; continue; }
    if (o && t.min - o.min <= 5) { t.block = o.block; o.min = t.min; } else { t.block = nb++; last.set(k, { block: t.block, min: t.min }); }
  }
  // the Core-qualifying trades by side (for the double)
  const coreBySide: Record<string, Trade[]> = { buy: [], sell: [] };
  for (const t of trades) if (coreOk(t)) coreBySide[t.side].push(t);
  const hasDouble = (t: Trade) => coreBySide[t.side].some((q) => q.block !== t.block && q.min >= t.min - 14 && q.min <= t.min - 1);
  // one signal a block for each list
  const firstOf = (ok: (t: Trade) => boolean) => { const seen = new Set<number>(), out = new Set<Trade>(); for (const t of trades) if (ok(t) && !seen.has(t.block)) { if (!t.alone) seen.add(t.block); out.add(t); } return out; };
  const wideSet = firstOf(wideOk), coreSet = firstOf(coreOk);
  const all = trades.filter((t) => wideSet.has(t) || coreSet.has(t));
  const signals: Signal[] = all.map((t) => {
    const double = hasDouble(t), core = coreSet.has(t), top = core && (t.tf >= 20 || double);
    // the tier of the trade itself at the moment it fires (for the Wide tier lot)
    const tier: Signal["tier"] = coreOk(t) && (t.tf >= 20 || double) ? "Top" : coreOk(t) ? "Core" : "Wide";
    const tierLot = tier === "Top" ? lots.top : tier === "Core" ? lots.core : lots.wide;
    const net = t.pl == null ? null : t.pl - COST, mapNet = t.mapPl == null ? null : t.mapPl - COST;
    return { ...t, net, mapNet, mapTierNet: mapNet == null ? null : mapNet * tierLot, double, wide: wideSet.has(t), core, top, tier, tierLot, tierNet: net == null ? null : net * tierLot, confirmed: { Top: false, Core: false, Wide: false } };
  });
  // the confirmed label, one at a time in each group
  for (const [g, inList, may] of [["Top", (s: Signal) => s.top, (s: Signal) => s.tf >= 20 && s.double], ["Core", (s: Signal) => s.core, (s: Signal) => s.double], ["Wide", (s: Signal) => s.wide, (s: Signal) => s.double]] as const) {
    let openUntil = -Infinity;
    for (const s of signals) {
      if (!inList(s) || !may(s)) continue;
      if (s.min < openUntil) continue;   // a labelled signal still open (closed in the same minute or earlier: no longer blocks)
      s.confirmed[g] = true; openUntil = s.exitMin;
    }
  }
  return { trades, signals };
}

export const listOf = (signals: Signal[], name: ListName) => signals.filter((s) =>
  name === "Top" ? s.top : name === "Core" ? s.core : name === "Wide" ? s.wide : name === "Confirmed Top" ? s.confirmed.Top : name === "Confirmed Core" ? s.confirmed.Core : s.confirmed.Wide);

// 15 Dec: the trading day (to 17:00 New York = 22:00 UTC in winter, 21:00 UTC in summer; named by the date it ends on),
// a week from Sunday 17:00 New York (named by its Monday)
export const dayOf = (min: number) => tradingDayOf(min * 60000);
export const weekOf = (min: number) => tradingWeekOf(tradingDayOf(min * 60000));

export type Figures = {
  n: number; wins: number; losses: number; winRate: number | null; total: number; open: number;
  drop: { amount: number; from: string; to: string };
  days: { withSignal: number; winning: number; losing: number; none: number; worst: [string, number] | null; best: [string, number] | null; mostInOneDay: number; list: { day: string; n: number; total: number }[] };
  weeks: { n: number; losing: number; list: { week: string; n: number; total: number }[] };
  perWeek: number; perDay: number; byPlay: Record<string, number>;
};
// the figures of item 2 for one list; val = the result used (one lot after cost, or the tier lot); tradingDays / weeks of the period
export function figures(xs: { min: number; play: string }[], val: (i: number) => number | null, period: { tradingDays: number; weeks: number }): Figures {
  const idx = xs.map((_, i) => i).sort((a, b) => xs[a].min - xs[b].min);
  let n = 0, wins = 0, losses = 0, total = 0, open = 0, run = 0, high = 0, highAt = "", drop = { amount: 0, from: "", to: "" };
  const day = new Map<string, number>(), dayN = new Map<string, number>(), week = new Map<string, { n: number; total: number }>();
  const byPlay: Record<string, number> = { Bounce: 0, Rebound: 0 };
  for (const i of idx) {
    const v = val(i), x = xs[i], when = new Date(x.min * 60000).toISOString();
    byPlay[x.play] = (byPlay[x.play] ?? 0) + 1;
    n++;
    const d = dayOf(x.min), w = weekOf(x.min);
    dayN.set(d, (dayN.get(d) ?? 0) + 1);
    const wk = week.get(w) ?? { n: 0, total: 0 }; wk.n++;
    if (v == null) { open++; week.set(w, wk); continue; }
    if (v > 0) wins++; else losses++;
    total += v; run += v; wk.total += v; week.set(w, wk);
    day.set(d, (day.get(d) ?? 0) + v);
    if (run > high) { high = run; highAt = when; }
    if (high - run > drop.amount) drop = { amount: high - run, from: highAt || "start", to: when };
  }
  const dl = [...day.entries()];
  const worst = dl.length ? dl.reduce((a, b) => (b[1] < a[1] ? b : a)) : null, best = dl.length ? dl.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const wl = [...week.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([wkName, o]) => ({ week: wkName, ...o }));
  const closedN = wins + losses;
  return { n, wins, losses, winRate: closedN ? (wins / closedN) * 100 : null, total, open, drop: { ...drop, amount: -drop.amount },
    days: { withSignal: dayN.size, winning: dl.filter(([, v]) => v > 0).length, losing: dl.filter(([, v]) => v < 0).length, none: Math.max(0, period.tradingDays - dayN.size), worst, best, mostInOneDay: Math.max(0, ...dayN.values()), list: [...dayN.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, k]) => ({ day: d, n: k, total: day.get(d) ?? 0 })) },
    weeks: { n: wl.length, losing: wl.filter((w) => w.total < 0).length, list: wl },
    perWeek: period.weeks ? n / period.weeks : 0, perDay: period.tradingDays ? n / period.tradingDays : 0, byPlay };
}

// 15 Dec: three TAGGED TESTS of the Reclaim and the Break, apart from the signals (not in the Community view). Trades the
// script takes with every current rule on (rl.inR: news rule, New York first-hour and late-hours pauses included). Blocks over the
// whole day from the test's own charts (same play and side, 5 minutes or less after the block's last trade); the test lists the
// block's first trade (same minute: the higher chart first) when it falls inside the test's hours (PKT = UTC + 5). Entry, stop and
// exit: the play's own. Results at 1 lot and at the test lot 0.5, after $17 a lot.
// 22 Dec item 15: "Reclaim M5-M6" is now its own list beside Top (demo only, not in the Community view): Reclaim M5 / M6
// entered 00:00-12:59 UTC (05:00-17:59 PKT), one per side per 15 minutes (M5 and M6 in the same minute: M5), the Golden Map exit,
// lot = the Core tier lot on Golden Signals (0.2 on Golden Harvest), tagged "with the tide and quiet" at tide 3-4 with H1 ADX
// under 20. Item 17: paper lists (data only, not traded, not on Harvest): R1 / R1-18 (Reclaim M1-M6, tide 3-4, H1 ADX under 20 /
// 18, 05:00-17:59 PKT, one per side per 15 minutes), RT (Reclaim M3-M6 at tide 3-4), BT (Break at tide 4 or 3); the lowest
// chart wins in the same minute. mode "block" = the old test blocks (5 minutes); "q15" = one per side per 15 minutes; "minute" =
// one per side per minute.
export type TestName = "Reclaim M5-M6" | "Reclaim New York" | "Break M5" | "R1" | "R1-18" | "RT" | "BT";
type TestDef = { name: TestName; play: number; tfs: number[] | null; hours: string; inHours: (utcMin: number) => boolean; mode: "block" | "q15" | "minute"; paper?: boolean;
  keep?: (r: Row) => boolean; lot?: "core"; tag?: (r: Row) => string; what: string };
const tideOf = (r: Row) => r.f4?.tide?.n ?? null, adxOf = (r: Row) => r.hadx ?? r.h1s?.adx ?? null;
const t34 = (r: Row) => { const t = tideOf(r); return t === 3 || t === 4; };
const q20 = (n: number) => (r: Row) => { const a = adxOf(r); return t34(r) && a != null && a < n; };
export const TESTS: TestDef[] = [
  { name: "Reclaim M5-M6", play: 3, tfs: [5, 6], hours: "05:00-17:59 PKT (00:00-12:59 UTC)", inHours: (m) => m < 780, mode: "q15", lot: "core", tag: (r) => (q20(20)(r) ? "with the tide and quiet" : ""),
    what: "Reclaim M5 / M6, one per side per 15 minutes (M5 first in the same minute), Golden Map exit, the Core tier lot; tag: tide 3-4 with H1 ADX under 20" },
  { name: "Reclaim New York", play: 3, tfs: null, hours: "19:00-20:59 PKT (14:00-15:59 UTC)", inHours: (m) => m >= 840 && m < 960, mode: "block", what: "every Reclaim chart, the block's first trade" },
  { name: "Break M5", play: 1, tfs: [5], hours: "all hours (outside the rule pauses)", inHours: () => true, mode: "block", what: "Break M5, the block's first trade" },
  { name: "R1", play: 3, tfs: [1, 2, 3, 4, 5, 6], hours: "05:00-17:59 PKT (00:00-12:59 UTC)", inHours: (m) => m < 780, mode: "q15", paper: true, keep: q20(20), what: "Reclaim M1-M6 at tide 3-4 with H1 ADX under 20, one per side per 15 minutes" },
  { name: "R1-18", play: 3, tfs: [1, 2, 3, 4, 5, 6], hours: "05:00-17:59 PKT (00:00-12:59 UTC)", inHours: (m) => m < 780, mode: "q15", paper: true, keep: q20(18), what: "as R1 with H1 ADX under 18" },
  { name: "RT", play: 3, tfs: [3, 4, 5, 6], hours: "all hours", inHours: () => true, mode: "minute", paper: true, keep: t34, what: "every Reclaim M3-M6 at tide 3-4" },
  { name: "BT", play: 1, tfs: null, hours: "all hours", inHours: () => true, mode: "minute", paper: true, keep: t34, what: "every Break at tide 3-4" },
];
export const TEST_LOT = 0.5;
export const testLot = (T: { lot?: "core" }, lots: { core: number } = TIER_LOTS_DEFAULT) => (T.lot === "core" ? lots.core : TEST_LOT);
export type TestSignal = Trade & { test: TestName; lot: number; tag: string; tide: number | null; adx: number | null; net: number | null; lotNet: number | null; mapNet: number | null; mapLotNet: number | null };
const PLAY_NAME = ["Bounce", "Break", "Rebound", "Reclaim"] as const;
export function buildTests(rows: Row[], lots: { core: number } = TIER_LOTS_DEFAULT): Record<TestName, TestSignal[]> {
  const out = {} as Record<TestName, TestSignal[]>;
  for (const T of TESTS) {
    const trades: (Trade & { r: Row })[] = [];
    for (const r of rows) {
      if (r.play !== T.play || !r.rl || !r.rl.inR || !Number.isFinite(Date.parse(r.rl.t0)) || (T.tfs && !T.tfs.includes(Number(r.tf))) || (T.keep && !T.keep(r))) continue;
      const exitIso = r.times.find(([k]) => k.startsWith("Closed"))?.[1] ?? "", min = cutMin(r.rl.t0);
      const hasExit = !!exitIso && Number.isFinite(Date.parse(exitIso)), closed = r.rl.pl != null;
      trades.push({ r, key: r.tk ?? r.key, zone: zoneOf(r.tk ?? r.key), play: PLAY_NAME[r.play], tf: Number(r.tf), side: r.side.toLowerCase() === "sell" ? "sell" : "buy",
        t0: new Date(min * 60000).toISOString(), min, exitIso: hasExit ? exitIso : "", exitMin: hasExit ? cutMin(exitIso) : closed ? nyClose(min) : Infinity, exitGuess: !hasExit && closed,
        entry: r.entry, pl: r.rl.pl, mapPl: r.map ?? null, mapHow: r.mapHow ?? "", block: -1, hours: true, section: null, paused: false, m15x: m15Against(r), ...(r.alone ? { alone: true } : {}) });
    }
    let firsts: (Trade & { r: Row })[] = [];
    if (T.mode === "block") {
      trades.sort(byTime);
      let nb = 0;
      const last = new Map<string, { block: number; min: number }>();
      for (const t of trades) {
        const k = t.side, o = last.get(k);
        if (t.alone) { if (o && t.min - o.min <= 5) t.block = o.block; else { t.block = nb++; firsts.push(t); } continue; }
        if (o && t.min - o.min <= 5) { t.block = o.block; o.min = t.min; } else { t.block = nb++; last.set(k, { block: t.block, min: t.min }); firsts.push(t); }
      }
      firsts = firsts.filter((t) => T.inHours(t.min % 1440));
    } else {
      // the lowest chart first in the same minute; q15: the next one of a side 15 minutes or more after the last one taken
      trades.sort((a, b) => a.min - b.min || a.tf - b.tf);
      const last = new Map<string, number>();
      for (const t of trades) {
        if (!T.inHours(t.min % 1440)) continue;
        const o = last.get(t.side);
        if (o != null && (T.mode === "minute" ? t.min === o : t.min - o < 15)) continue;
        if (!t.alone) last.set(t.side, t.min);
        firsts.push(t);
      }
    }
    const L = testLot(T, lots);
    out[T.name] = firsts.map(({ r, ...t }) => { const net = t.pl == null ? null : t.pl - COST, mapNet = t.mapPl == null ? null : t.mapPl - COST;
      return { ...t, test: T.name, lot: L, tag: T.tag ? T.tag(r) : "", tide: tideOf(r), adx: adxOf(r), net, lotNet: net == null ? null : net * L, mapNet, mapLotNet: mapNet == null ? null : mapNet * L }; });
  }
  return out;
}
// 23 Dec Community view, item 2: the "Reclaim M5-M6" line beside Top. A signal = the first taken Reclaim on M5 or M6 of a move:
// the same side and more than 5 minutes after the Reclaim M5 or M6 before it on that side (either chart, any hour, a signal or
// not); M5 and M6 in the same minute: the M6. rows = the Golden Grid rows (its switches on), as the team worked it out; the hours
// (10:00-17:59 PKT) are cut by the caller. Golden Map exit, after $17 a lot.
export function buildReclaimLine(rows: Row[]): Trade[] {
  const ts: Trade[] = [];
  for (const r of rows) {
    if (r.play !== 3 || !r.rl || !r.rl.inR || !Number.isFinite(Date.parse(r.rl.t0)) || ![5, 6].includes(Number(r.tf))) continue;
    const exitIso = r.times.find(([k]) => k.startsWith("Closed"))?.[1] ?? "", min = cutMin(r.rl.t0);
    const hasExit = !!exitIso && Number.isFinite(Date.parse(exitIso)), closed = r.rl.pl != null;
    ts.push({ key: r.tk ?? r.key, zone: zoneOf(r.tk ?? r.key), play: "Reclaim", tf: Number(r.tf), side: r.side.toLowerCase() === "sell" ? "sell" : "buy",
      t0: new Date(min * 60000).toISOString(), min, exitIso: hasExit ? exitIso : "", exitMin: hasExit ? cutMin(exitIso) : closed ? nyClose(min) : Infinity, exitGuess: !hasExit && closed,
      entry: r.entry, pl: r.rl.pl, mapPl: r.map ?? null, mapHow: r.mapHow ?? "", block: -1, hours: true, section: null, paused: false, m15x: m15Against(r), daily: r.f4?.tide?.daily ?? null });
  }
  ts.sort(byTime);   // same minute: the higher chart (M6) first
  const last = new Map<string, number>(), out: Trade[] = [];
  for (const t of ts) { const o = last.get(t.side); if (o == null || t.min - o > 5) out.push(t); last.set(t.side, t.min); }
  return out;
}

// the most trades and the most lots open at the same time (entry minute to exit minute; a trade closed in a minute no longer
// counts in that minute)
export function concurrency(xs: { min: number; exitMin: number; lot: number }[]) {
  const ev: [number, number, number][] = [];
  for (const x of xs) { ev.push([x.min, 1, x.lot]); if (Number.isFinite(x.exitMin)) ev.push([Math.max(x.exitMin, x.min), -1, -x.lot]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0, lots = 0, maxN = 0, maxLots = 0, atN = 0, atL = 0;
  for (const [m, dn, dl] of ev) { n += dn; lots += dl; if (n > maxN) { maxN = n; atN = m; } if (lots > maxLots + 1e-9) { maxLots = lots; atL = m; } }
  return { trades: maxN, tradesAt: atN ? new Date(atN * 60000).toISOString() : "", lots: Math.round(maxLots * 100) / 100, lotsAt: atL ? new Date(atL * 60000).toISOString() : "" };
}

// trading days (Mon-Fri trading days) and weeks in a period [fromMs, toMs)
export function periodOf(fromMs: number, toMs: number) {
  const seen = new Set<string>();
  for (let t = fromMs; t < toMs; t += 3600000) { const d = tradingDayOf(t), w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w >= 1 && w <= 5) seen.add(d); }
  const tradingDays = seen.size;
  return { tradingDays, weeks: tradingDays / 5 };
}
