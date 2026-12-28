// Touch & Go / Bounce / Golden Gate history: the data and the numbers of the page, shared by the page and the website connector (/api/mcp)
import { bounceRecalc, bounceGuard, olderVersion } from "../golden-demos/recalc-data";
import { LIVE_FILL } from "../live-fill";
import { isSiteRow } from "../golden-demos/site-rows";
export type Result = "target" | "be" | "worked" | "fail" | "closed" | "blocked";
// the reopen swap test (8 Dec) starts with the 9 Dec window: an older "REOPEN SKIP" tag came from a recalculation, not the test
export const RS_FROM = "2026-12-08T23:00";
export type TvTrade = { guardSrc?: string; oldVer?: boolean; key: string; symbol: string; tf: string; side: "buy" | "sell"; closedAt: string; result: Result; bestRun: number | null; runs: string; limits: string[]; stopLoss: string; takeProfit: string; tpHit: number | null; filled: number | null; maxMove: number | null; maxAgainst: number | null; trend: string | null; market: string | null; adx: number | null; afterSl: number | null; afterSlResult: string | null; openedAt: string | null; pot: string | null; exitPrice: number | null; reason: string | null; er20: number | null; rangeRatio: number | null; gateInfo: string | null; virtualInfo: string | null; recalc?: string; recalcGap?: number };

export const RESULT_LABELS: Record<Result, string> = { target: "TARGET", be: "BE after TP", worked: "WORKED then SL", fail: "FAIL (SL)", closed: "CLOSED 02:45", blocked: "NOT TRADED" };
export const RESULT_TONE: Record<Result, string> = { target: "gain", be: "open", worked: "be", fail: "loss", closed: "be", blocked: "be" };
/** Quiet choppy day: daily ER20 <= 0.15 and range ratio < 1.0 (logged by Bounce Schedule) */
// Bounce Gate log (tv_trades.gate_info, comma list from bouncebackGate.pine gateInfo()):
// 0 base, 1 gap14, 2 gap50, 3 struct M30, 4 struct H1, 5 M30 EMA9/21, 6 fast M15, 7 fast H1, 8 fast, 9 zone-SL dir, 10 its age (min),
// 11 its zone, 12-19 gate flags, 20-25 trend used by G1..GGv2.2, 26 session unlock, 27 would trade (14 x Y/N),
// 28 zone break, 29 rule fired, 30 trend used, 31 pot, 32 decision, 33 combo, 34+ reason (may contain commas)
// Golden_Bounce v1.37 adds "~H4 trend~Rule 3 count~Rule 1 hit" after the reason (9 Dec), v1.38 "~Rule 4 would take~day's open"
export const gateOf = (gi: string | null) => {
  if (!gi) return null;
  const [g0, ...ex] = gi.split("~"), f = g0.split(","), n = (i: number) => (f[i] === undefined || f[i] === "" ? "" : Number.isFinite(Number(f[i])) ? Number(f[i]) : f[i]);
  return { e: n(0), gap14: n(1), gap50: n(2), structM30: n(3), structH1: n(4), m30Sig: n(5), fastM15: n(6), fastH1: n(7), fast: n(8), zoneBreak: n(28),
    rule: f[29] ?? "", trendUsed: n(30), pot: f[31] ?? "", decision: f[32] ?? "", combo: f[33] ?? "", reason: f.slice(34).join(","),
    h4: ex[0] ?? "", r3: ex[1] ?? "", r1: ex[2] ?? "", r4: ex[3] ?? "", dop: ex[4] ?? "" };
};
// Rule 4 (Golden_Bounce v1.38): a traded zone with pot SKIP was taken by Rule 4 (a RANGING skip with the H4 trend)
export const R4_TAKEN = "TAKEN: RULE 4, RANGING WITH H4";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a row straight from Supabase
export const r4Taken = (row: Record<string, any>) => String(row.key ?? "").startsWith("BGXI|") && row.result !== "blocked" && String(row.gate_info ?? "").split("~")[0].split(",")[31] === "SKIP";
export const dirText = (v: string | number) => (v === 1 ? "UP" : v === -1 ? "DOWN" : v === 0 ? "0" : String(v));
export const quietOf = (t: { er20: number | null; rangeRatio: number | null }) => (t.er20 == null || t.rangeRatio == null ? "" : t.er20 <= 0.15 && t.rangeRatio < 1 ? "YES" : "NO");
// time filter: Today / Yesterday (Pakistan days), 7 / 14 days, this month (1st until now), last month (1st - 30th / 31st),
// or a custom From - To date range (Pakistan dates)
export type DayMode = "today" | "yesterday" | "7" | "14" | "month" | "lastmonth" | "all" | "custom";
export const DAY_OPTIONS: { value: DayMode; label: string }[] = [{ value: "all", label: "All time" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "month", label: "This month" }, { value: "lastmonth", label: "Last month" }, { value: "custom", label: "Date range" }];
export const PKT = 5 * 3600000;
export const pktMidnight = (ms: number) => Math.floor((ms + PKT) / 86400000) * 86400000 - PKT;          // start of that Pakistan day (UTC ms)
// 1st of this Pakistan month (back = 0) or of an earlier month (back = 1: last month), 00:00 PKT as UTC ms
export const pktMonthStart = (back: number) => { const d = new Date(Date.now() + 5 * 3600000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - 5 * 3600000; };
export const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;                      // "2026-11-20" -> 20 Nov 00:00 PKT
export const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
export const PAGE = 50;                                                                                  // trades per page

/** Pine timeframe -> label: "5" -> M5, "60" -> H1, "D" -> D */
export const tfLabel = (tf: string) => /^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf;
export const ALL_TFS = ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60", "120", "180", "240"];      // M1 .. H4 (timeframe filter)
// timeframe groups (one click picks the whole group): low charts, high charts up to M30, hours
export const TF_GROUPS: [string, string[]][] = [["M1–M6", ["1", "2", "3", "4", "5", "6"]], ["M10–M30", ["10", "12", "15", "20", "30"]], ["H1–H4", ["60", "120", "180", "240"]]];
export const tfMinutes = (tf: string) => /^\d+$/.test(tf) ? Number(tf) : 100000;
// Lots per entry level, per chart (the website P/L): E1, E1.5, E2, E2.5, E3, E3.5, E4 - E1.5 = halfway between E1 and E2 etc.
// Orders take the TP of their level: E1 -> TP1, E1.5 + E2 -> TP2, E2.5 + E3 -> TP3, E3.5 + E4 -> TP4 (TP list capped at 4)
export const LEVELS = ["E1", "E1.5", "E2", "E2.5", "E3", "E3.5", "E4"];
export const LOT_PLAN: Record<string, number[]> = {
  "10": [0.75, 0.01, 0.25, 0.01, 0.01, 0.01, 0.01],
  "15": [0.65, 0.01, 0.35, 0.01, 0.01, 0.01, 0.01],
  "20": [0.50, 0.01, 0.50, 0.01, 0.01, 0.01, 0.01],
};
// every chart uses one of the 3 plans: below M15 (M5, M10, M12) -> M10 lots, M15 -> M15 lots, M20 and above (M30, H1) -> M20 lots
export const planOf = (tf: string) => (LOT_PLAN[tf] ? tf : tfMinutes(tf) < 15 ? "10" : "20");
// Gate v2.2 (keys "BG..."): 100% of the lot at E1 on every chart, the other levels 0.01 markers (4 Dec)
// Golden Gate demo accounts: 1.00 lot at E1, the other levels 0.01 markers
export const GATE_LOTS = [1, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01];
export const lotsOf = (t: { tf: string; key: string }) => (t.key.startsWith("BG") ? GATE_LOTS : LOT_PLAN[planOf(t.tf)]);
export const PLAN_USERS: Record<string, string> = { "10": "M5 · M10 · M12", "15": "M15", "20": "M20 · M30 · H1" };
export const lotText = (v: number) => v.toFixed(2);
/** price of level slot i (0..6): E1..E4 on the even slots, the half levels in between */
export const slotPrice = (lims: number[], i: number) => (i % 2 === 0 ? lims[i / 2] : (lims[(i - 1) / 2] + lims[(i + 1) / 2]) / 2);
/** "E1" / "E1–E2.5": the levels open (k slots) */
export const slotsText = (k: number) => (k <= 1 ? "E1" : `E1–${LEVELS[k - 1]}`);
export const BE_PIPS = 10;                // TP1 hit -> the rest closes at E1 + 10 pips (later TPs: one TP behind)
export const spec = (symbol: string) => /XAU|GOLD/.test(symbol) ? { pip: 0.1, contract: 100 } : /BTC/.test(symbol) ? { pip: 1, contract: 1 } : { pip: 0.0001, contract: 100000 };
// a price with the decimals of its symbol (gold 2, BTC 1, forex 5)
export const priceText = (symbol: string, v: number) => v.toFixed(spec(symbol).pip >= 1 ? 1 : spec(symbol).pip >= 0.1 ? 2 : 5);
export const usd = (v: number) => `${v < 0 ? "-" : "+"}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Entries filled (1..4): stored count, else the deepest entry in the runs. */
export function filledOf(t: TvTrade) {
  const lv = [...t.runs.matchAll(/E(\d)/g)].map((m) => Number(m[1]));
  return Math.max(1, Math.min(4, t.filled ?? (lv.length ? Math.max(...lv) : 1)));
}

/** Level slots filled: E1..En (2n-1 slots) + the half level after En when price went that far against (max against after En). */
export function slotsOf(t: TvTrade, n: number): number {
  const lims = t.limits.map(Number);
  let k = 2 * n - 1;
  if (n < 4 && t.maxAgainst != null && Number.isFinite(lims[n]) && Number.isFinite(lims[n - 1])) {
    const half = Math.abs(lims[n] - lims[n - 1]) / 2;
    if (t.maxAgainst * spec(t.symbol).pip >= half - 1e-9) k += 1;
  }
  return k;
}

/** Open profit of the first k level slots at a price, with the lots of this chart. */
export function openUsd(t: TvTrade, k: number, price: number): number {
  const lims = t.limits.map(Number), lots = lotsOf(t), { contract } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1;
  let sum = 0;
  for (let i = 0; i < k; i++) { const p = slotPrice(lims, i); if (Number.isFinite(p)) sum += lots[i] * (price - p) * dir * contract; }
  return sum;
}

/** The trade's max move: the entry run with the MOST total profit of the levels open then (E1..that entry), e.g. "E2 +176.8p".
 *  (E1 +0.0p beats E4 +10.2p when E1-E4 open at that E4 peak are still in loss.) */
export function maxMove(t: TvTrade): { pips: number; lvl: number; usd: number; price: number } | null {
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
export function against(t: TvTrade, n: number): { pips: number; usd: number; price: number; k: number } | null {
  const lims = t.limits.map(Number);
  if (t.maxAgainst == null || !Number.isFinite(lims[n - 1])) return null;
  const { pip } = spec(t.symbol), dir = t.side === "buy" ? 1 : -1;
  const price = lims[n - 1] - dir * t.maxAgainst * pip, k = slotsOf(t, n);
  return { pips: t.maxAgainst, usd: openUsd(t, k, price), price, k };
}

export function money(t: TvTrade): { pl: number | null; peak: number | null } {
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
export type LiveTrade = { tf: string; obId: string; account: string; result: string; pips: number | null; usd: number | null; trend: string | null; golden: string | null };
export const liveKey = (tf: string, obId: string) => `${tf}|${obId}`;
export const LIVE_RESULT: Record<string, string> = { tp: "TP", sl: "SL", be: "BE", open: "Running" };

// always Pakistan time (PKT, UTC+5), whatever the viewer's computer is set to
// Forex sessions (of the candle the trade closed on), with the US / UK summer time:
//   New York 13:00-22:00 GMT = 6 PM-3 AM Pakistan (US summer time, mid-March .. early November: 5 PM-2 AM)
//   London   08:00 GMT (UK summer time 07:00) until New York opens = 1 PM-6 PM Pakistan
//   Asian    the rest (after New York closes until London opens)
export type Session = "asian" | "london" | "newyork" | "pause";
export const SESSION_LABELS: Record<Session, string> = { asian: "Asian", london: "London", newyork: "New York", pause: "Pause" };
export const nthSunday = (y: number, m: number, from: number) => { const d = new Date(Date.UTC(y, m, from)); d.setUTCDate(from + ((7 - d.getUTCDay()) % 7)); return d; };
export const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
// US: 2nd Sunday of March 07:00 GMT .. 1st Sunday of November 06:00 GMT; UK: last Sunday of March .. last Sunday of October, 01:00 GMT
export const usSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = nthSunday(y, 2, 8), b = nthSunday(y, 10, 1); a.setUTCHours(7); b.setUTCHours(6); return d >= a && d < b; };
export const ukSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = lastSunday(y, 2), b = lastSunday(y, 9); a.setUTCHours(1); b.setUTCHours(1); return d >= a && d < b; };
export const sessionHours = (d: Date) => { const ny = usSummer(d) ? 12 : 13; return { ny, nyEnd: ny + 9, london: ukSummer(d) ? 7 : 8 }; };
export const sessionOf = (iso: string): Session => {
  const d = new Date(iso), h = d.getUTCHours() + d.getUTCMinutes() / 60, s = sessionHours(d);
  return h >= s.ny && h < s.nyEnd ? "newyork" : h >= s.london && h < s.ny ? "london" : "asian";
};
export const pkt = (gmt: number) => { const h = ((gmt + 5) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
export const sessionRange = (v: Session) => { const s = sessionHours(new Date()); return v === "newyork" ? `${pkt(s.ny)}–${pkt(s.nyEnd)}` : v === "london" ? `${pkt(s.london)}–${pkt(s.ny)}` : `${pkt(s.nyEnd)}–${pkt(s.london)}`; };
// Bounce Schedule: the sessions of its own schedule, on New York time (PKT winter): Asia 04:15-12:00, London 12:00-18:00,
// New York 18:00-02:45, pause 02:45-04:15 (Monday until 05:00, weekend) - New York 18:15-02:00 / 02:00-08:00 / 08:00-16:45
export const nyLocal = (d: Date) => new Date(d.getTime() - (usSummer(d) ? 4 : 5) * 3600000);
export const schedSessionOf = (iso: string): Session => {
  const ny = nyLocal(new Date(iso)), m = ny.getUTCHours() * 60 + ny.getUTCMinutes(), wd = ny.getUTCDay();
  const eve = (wd === 0 && m >= 19 * 60) || (wd >= 1 && wd <= 4 && m >= 18 * 60 + 15), day = wd >= 1 && wd <= 5 && m < 16 * 60 + 45;
  return eve ? "asian" : !day ? "pause" : m < 120 ? "asian" : m < 480 ? "london" : "newyork";
};
// New York minutes -> "4:15 AM" Pakistan time (today's US summer / winter time)
export const nyToPkt = (nyMin: number) => { const off = usSummer(new Date()) ? 4 : 5, t = ((nyMin + (off + 5) * 60) % 1440 + 1440) % 1440, h = Math.floor(t / 60), mm = t % 60;
  return `${h % 12 || 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`; };
export const schedRange = (v: Session) => v === "asian" ? `${nyToPkt(18 * 60 + 15)}–${nyToPkt(120)}` : v === "london" ? `${nyToPkt(120)}–${nyToPkt(480)}` : v === "newyork" ? `${nyToPkt(480)}–${nyToPkt(16 * 60 + 45)}` : `${nyToPkt(16 * 60 + 45)}–${nyToPkt(18 * 60 + 15)}`;
// the OB id in the key is the start time of the order block candle (ms)
/** Zone id: symbol, chart, side and the OB start time (unix ms - the number in the alert "id", e.g. 1796195040000_bs).
 *  The same order block gets the same id in every tab, so trades of the three strategies can be matched 1:1. */
export const zoneId = (t: { key: string; symbol: string; tf: string; side: string }) => `${t.symbol}-${tfLabel(t.tf)}-${t.side.toUpperCase()}-${t.key.split("|").pop()}`;
export const obTimeIso = (key: string) => { const v = Number(key.split("|").pop()); return Number.isFinite(v) && v > 1e12 ? new Date(v).toISOString() : null; };
export const closedText = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) + " PKT";

/** source: "lux" = the OB Touch & Go script (TradingView History), "flux" = the Flux OB script (keys "FLUX|..."),
 *  "bounce" = the Bounce Back OB script (keys "BOUNCE|...", its own strategy: only the H1 ADX / trend pots P1-P3). */

export type TvSource = "lux" | "flux" | "bounce" | "bsched" | "bgate";
export const tvFlags = (source: TvSource) => { const gate = source === "bgate"; const flux = source === "flux", sched = source === "bsched" || gate, bounce = source === "bounce" || sched; return { gate, flux, sched, bounce, noLive: flux, lux: source === "lux" }; };
// MT5 EA trades shown next to each TradingView trade: Touch & Go = the live accounts, Bounce Back / Schedule = their demo EA
// (told apart by the bot name the EA sends or the default magic in the ea_key)
export const eaStrat = (magic: string, bot: string) => (/Golden (Break|Rebound|Reclaim)/i.test(bot) || ["9955", "9990", "9991", "9992"].includes(magic) ? "golden" : /Gate|Golden/i.test(bot) || ["9988", "9981", "9982", "9983"].includes(magic) ? "bgate" : /Bounce Schedule/i.test(bot) || magic === "9977" ? "bsched" : /Bounce Back/i.test(bot) || magic === "9966" ? "bounce" : "lux");
// session of a trade: Bounce Schedule = its own schedule, by the OPEN time (the schedule gates entries); others = by the close
export const sessOfFor = (source: TvSource) => (t: TvTrade): Session => (tvFlags(source).sched ? schedSessionOf(t.openedAt ?? t.closedAt) : sessionOf(t.closedAt));

// read the trades of one history page from Supabase (client = any Supabase client with read access)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadTv(supabase: any, source: TvSource): Promise<{ trades: TvTrade[]; live: Map<string, LiveTrade[]>; otherRows: TvTrade[]; error: string }> {
  const { gate, flux, sched, bounce, noLive, lux } = tvFlags(source);
  const eaMagicOk = (magic: string, bot: string) => eaStrat(magic, bot) === source;
  const from = new Date(Date.now() - 400 * 86400000).toISOString();   // "All time": the last 400 days
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows straight from Supabase
  const data: Record<string, any>[] = [];
  let loadError: unknown = null;
  // 17 Dec (speed): count the rows once, then read every 1,000-row page at the same time (was one page after the other);
  // ordered by closed_at and key, so no row is read twice or missed between pages
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase query builder
  const sel = (cols: string, opt?: any) => { const base = supabase.from("tv_trades").select(cols, opt).gte("closed_at", from);
    return flux ? base.like("key", "FLUX|%") : bounce ? base.like("key", gate ? "BGXI|%" : sched ? "BSCHED|%" : "BOUNCE|%") : base.not("key", "like", "FLUX|%").not("key", "like", "BG%").not("key", "like", "BOUNCE|%").not("key", "like", "BSCHED|%"); };
  const cnt = await sel("key", { count: "exact", head: true });
  if (cnt.error) loadError = cnt.error;
  else {
    const pages = Math.min(20, Math.floor((cnt.count ?? 0) / 1000) + 1);
    const res = await Promise.all(Array.from({ length: pages }, (_, i) => sel("*").order("closed_at", { ascending: false }).order("key", { ascending: true }).range(i * 1000, i * 1000 + 999)));
    const seen = new Set<string>();
    for (const r of res) { if (r.error) { loadError = r.error; break; } for (const row of r.data ?? []) if (!seen.has(String(row.key))) { seen.add(String(row.key)); data.push(row); } }
  }
  const error = loadError ? "Could not load the TradingView history." : "";
  // the live account trades of the same period (MT5 EA -> Trade History), matched by chart + order block
  // golden_info (Golden Gate EA exit profile log) only once the column exists - older databases load without it
  const eaSel = async (cols: string) => supabase.from("trade_entries").select(cols).not("ea_key", "is", null).not("ea_key", "like", "GF_%").gte("created_at", new Date(Date.now() - 33 * 86400000).toISOString()).limit(2000);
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
  // (28 Dec: a Golden Bounce written at its live fill has no result yet: it comes here with the script's report at its close)
  const trades = (data ?? []).filter((r) => (r as { reason?: string }).reason !== LIVE_FILL && !isSiteRow(r)).map(toTrade);
  let otherRows: TvTrade[] = [];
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
    otherRows = other.map(toTrade);
  }
  return { trades, live: byKey, otherRows, error };
}

export type TvFilters = { symbol: string; tf: string[]; days: DayMode; dFrom: string; dTo: string; session: "all" | Session; market: "all" | "bullish" | "bearish" | "ranging"; res: "all" | "target" | "be" | "sl" | "closed"; trendF: "all" | "with" | "against"; pot: "all" | "P1" | "P2" | "P3" | "P4" };
// the trades the filters show: [closed trades, not traded order blocks, missed order blocks]
export function filterTv<M extends { t: TvTrade }>(trades: TvTrade[], missed: M[], f: TvFilters, source: TvSource): [TvTrade[], TvTrade[], M[]] {
  const { symbol, tf, days, dFrom, dTo, session, market, res, trendF, pot } = f, sessOfT = sessOfFor(source);
    const today = pktMidnight(Date.now());
    const [from, to] = days === "today" ? [today, Infinity] : days === "yesterday" ? [today - 86400000, today]
      : days === "all" ? [0, Infinity] : days === "month" ? [pktMonthStart(0), Infinity] : days === "lastmonth" ? [pktMonthStart(1), pktMonthStart(0)]
      : days === "custom" ? [dFrom ? pktDayStart(dFrom) : 0, dTo ? pktDayStart(dTo) + 86400000 : Infinity] : [Date.now() - Number(days) * 86400000, Infinity];
    const pass = (t: TvTrade) => (symbol === "all" || t.symbol === symbol) && (tf.length === 0 || tf.includes(t.tf)) && (session === "all" || sessOfT(t) === session) && (market === "all" || t.market === market) && (trendF === "all" || t.trend === trendF) && (pot === "all" || t.pot === pot) && new Date(t.closedAt).getTime() >= from && new Date(t.closedAt).getTime() < to;
    // "blocked" = an order block NOT traded (Bounce Schedule first touch rule): never a trade, listed apart (only with result "All")
    return [trades.filter((t) => t.result !== "blocked" && pass(t) && (res === "all" || (res === "sl" ? t.result === "fail" || t.result === "worked" : t.result === res))),
      res === "all" ? trades.filter((t) => t.result === "blocked" && pass(t)) : [],
      res === "all" ? missed.filter((m) => pass(m.t)) : []];
}

// the summary boxes of the page (lots per chart, live / demo account trades of the same order blocks)
export function tvStats(shown: TvTrade[], live: Map<string, LiveTrade[]>) {
  const liveOf = (t: TvTrade) => /XAU|GOLD/.test(t.symbol) ? live.get(liveKey(t.tf, t.key.split("|").pop() ?? "")) ?? [] : [];
  const count = (r: Result) => shown.filter((t) => t.result === r).length;
  const wins = count("target") + count("be");
  const winMoves = shown.filter((t) => t.result === "target" || t.result === "be").map((t) => maxMove(t)?.pips).filter((v): v is number => v != null);
  const moneyOf = new Map(shown.map((t) => [t.key, money(t)] as const));
  const totalPl = shown.reduce((sum, t) => sum + (moneyOf.get(t.key)?.pl ?? 0), 0);
  const liveShown = shown.flatMap(liveOf);
  const liveTotal = liveShown.reduce((sum, l) => sum + (l.usd ?? 0), 0);
  const avgRun = winMoves.length ? winMoves.reduce((sum, v) => sum + v, 0) / winMoves.length : null;
  return { count, wins, winMoves, moneyOf, totalPl, liveOf, liveShown, liveTotal, avgRun };
}
