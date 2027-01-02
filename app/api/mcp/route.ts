import { came5, days5, numbers, numbers5, readings, record, record5, report5, results, rows5, status, status5, views5, waiting, waiting5 } from "../../judge/store";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { TICK_COLS } from "../../tick-data/cols";
import { timingSafeEqual } from "node:crypto";
import { COST, GRID_BASE_LOT, ONE_LOT, GRID_ACCT_SW, GRID_SW, loadGolden, computeGolden, preLive, SWITCH_LIVE, PRE_LIVE_NOTE, reasonOf, PLAYS as GOLDEN_PLAYS, SKIP_RULES, tfLabel as gTf, EXIT_FIX_NOTE, MIN_NOTE, RUN_LATE_NOTE, TP1_FIX_NOTE, type DayMode as GDay, type Row as GRow } from "../../golden-demos/engine";
import { goldenForTools, goldenSnapReadAt, toolTimer } from "../../golden-snapshot";
// 17 Dec (A4): ONE time format in every answer. Every string that is a full date-time WITH its zone ("...Z", "+00:00",
// with or without milliseconds) is written "2026-12-17T03:16:36+00:00" (UTC, seconds); dates alone and texts are left as they are.
const ISO_T = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/;
const isoAll = (v: unknown): unknown => {
  if (typeof v === "string") { if (!ISO_T.test(v)) return v; const ms = Date.parse(v.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")); return Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(0, 19)}+00:00` : v; }
  if (Array.isArray(v)) return v.map(isoAll);
  if (v && typeof v === "object") { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = isoAll(x); return o; }
  return v;
};
// 17 Dec (A2): one short fixed name for why a row was not taken: the first skip rule in its rules list, else the script's
// own reason from the exit text without its numbers ("SKIP RANGING ADX 17.9 / GGv2.2 ..." -> "SKIP RANGING", "NEWS 12-10 08:30" -> "NEWS")
// 18 Dec v2 (row fields): which new switch acted on the row (held back, released or exit changed)
const newActed = (r: GRow, b24On = true): string[] | null => { const f = r.f4, o: string[] = [];
  if (f?.hit.includes("Double turn pause")) o.push("Double turn pause: held back");
  if (f?.hit.includes("Bull→Bear Asia only")) o.push("Bull→Bear Asia only: held back");
  if (r.t4 === "rel") o.push("Tide 4 release: released");
  if (r.nyr === "rel") o.push("NY first hour release: released");
  if (r.a1?.on) o.push("Rebound 3-zone target: exit changed");
  if (r.q1?.on) o.push("Q1: kept Strike");
  if (r.n1 === "hit") o.push("N1 New York lock: held back");
  if (r.gb === "hit") o.push("Give-back lock: held back");
  if (r.ssd === "hit") o.push("Side stop: held back");
  if (r.qtd === "hit") o.push("Quiet Tide: held back");
  if (r.sch2) o.push(`Second chance of ${r.sch2.from} (first trade in ${r.sch2.t1st}, out ${r.sch2.exit1}, ${r.sch2.v1}), ${r.sch2.lot} lot${r.sch2.open ? ", open" : `: ${r.sch2.why}`}`);
  if (r.ec === "cut") o.push(`Early close: out 15 minutes before the end of trading (was ${r.ecWas ?? "open"} at 1 lot)`);
  if (r.ec === "skip") o.push("Early close: entered after the cut, not taken");
  if (r.b24 && b24On) o.push(`Bounce 24-hour move: lot x${r.b24.m}`);
  if (r.qd?.on) o.push(`${r.qd.line}: ${r.qd.was} -> ${r.qd.line === "Q1d" ? "Run" : "Strike"} (${r.qd.d >= 0 ? "+" : ""}${r.qd.d} at 1 lot)`);
  if (r.sc?.on && r.sc.d) o.push(`Second close: exit changed (${r.sc.d >= 0 ? "+" : ""}${r.sc.d} at 1 lot, ${r.sc.why})`);
  if (r.bt?.on && r.bt.d) o.push(`Bounce target: exit changed (${r.bt.d >= 0 ? "+" : ""}${r.bt.d} at 1 lot, ${r.bt.why})`);
  if (r.rt?.on && r.rt.d) o.push(`Reclaim target at tide 4: exit changed (${r.rt.d >= 0 ? "+" : ""}${r.rt.d} at 1 lot, ${r.rt.why})`);
  if (r.rt?.nr) o.push(`Reclaim target at tide 4: kept as it is - ${r.rt.why}`);
  if (r.sc?.nr || r.bt?.nr) o.push(`Second close / Bounce target: kept as it is - ${(r.sc?.nr ? r.sc.why : r.bt?.why) ?? "not replayed"}`);
  if (r.w === "hit") o.push("W against the daily trend: held back");
  if (r.na?.on) o.push("NA 11: held back");
  return o.length ? o : null; };
const numOf = (v: unknown) => { const n = Number(String(v ?? "").split(",")[0].replace(/[^\d.-]/g, "")); return String(v ?? "").trim() && Number.isFinite(n) && n > 0 ? n : null; };
// 16 Dec: every golden_demos row carries its exit time (UTC) and where it comes from
const exitOf = (r: GRow) => { const x = r.times.find(([k]) => k.startsWith("Closed"))?.[1] ?? "", ok = !!x && Number.isFinite(Date.parse(x));
  return { exit_utc: ok ? x : null, exit_time_from: ok ? (r.details.includes(EXIT_FIX_NOTE) ? "recalculated on 1-minute candles" : r.details.some((d) => d.startsWith(MIN_NOTE) && d.includes("exit")) ? "minute from the 1-minute candles (the script stamped the chart candle)" : r.details.some((d) => d.startsWith("Exit time = the row's closed time")) ? "the row's closed time (chart candle; the script did not send the minute)" : "script") : r.rl?.pl == null ? "still open" : "not known (closed at the latest at the daily close, 16:45 New York)" }; };
import { DASH_TOOL, dashboardTool, liveToday } from "./dashboard";
import { COMPARE_NOTE, FOLLOW, compareJson, type FollowP } from "../../demo-accounts/follow";
import { loadCompare } from "../../demo-accounts/follow-data";
import { REPLAY_TOOLS, replayTool } from "./replay";
import { actualStatus } from "../../news/status";
const ACTUAL_STATUS_NOTE = "filled = the actual is there; upcoming = not released yet; checking = released less than 30 minutes ago, looked for every minute; pending = released 30 minutes ago or more and still missing (not zero); no_figure = a release without a number (statement, speech, holiday)";
import { quarterSw } from "../../quarter-store";
import { setOfText, switchLog } from "../../switch-cards/short";
import { m15On, signalsReport, CHECK_FROM, CHECK_TO } from "../../golden-signals/report";
import { gridEquity, HV_LOTS } from "../../golden-demos/planner";
import { bookedTl, nowSw } from "../../golden-demos/switch-log";
import { asBooked, BOOKED_ARG, checkTrades, toolData, WORKED_OUT } from "./booked";
import { switchChanges, switchMark } from "../../switch-store";
import { nextSet, posText, qzOf, setOf, type QZ } from "../../golden-demos/quarter-switch";
import { partsChanged, partsKeys, partsRow } from "../../golden-demos/parts-paper";
import { boOpens, qAt, Q_FORMS, Q_NO_BO, qInPeriod, quarterJson } from "../../golden-demos/quarter";
import { sizeTrades } from "../../golden-demos/planner";
import { acctLine, acctLinesJson, type AcctOut, gridAcct, gridAcctTrades, gridPlan, gridPlanTrades, GRID_SPEC, HV_SPEC, LOTS_ARG_DESC, lotPlan, lotsArg, lotsJson, roomJson, SG_SPEC, signalsAcctTrades } from "../../golden-demos/acct-lines";
import { fixedAccount, type FixLine } from "../../golden-demos/fixed-account";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../../trading-day";
import { riskLine, type RiskMax } from "../../golden-demos/risk-line";
import { STORED_TFS, tfMinutes, TFS, viewCandles, type Tf } from "../../m1-data/candles";
import { planSources } from "../../golden-signals/report";
import { GRID_LIMITS, LOT_KEYS, LOT_NAME, LOT_SET, lotRows, type LotKey } from "../../golden-demos/lot-cards";
import { omdJson } from "../../golden-demos/one-more-day";
import { ROOM_GRID, roomRows, ROOM_SET, type RoomSet } from "../../golden-demos/room";
import { atPageLots, cardDay, fdJson } from "../../golden-demos/fourth-day";
import { HV_ACCT, HV_FAMILIES, HV_NEW, HV_PAPER, HV_PART, HV_SW, hvSw, HV_X, hvGolden, HV_MD, HV_MD_FORMS, hvMdPaper, hvPaperRun, hvRecord, hvStats, hvSteerCount, hvTier, type HvKey, type HvSw } from "../../golden-harvest/harvest";
import { LISTS, M15_DEFAULT, type Signal } from "../../golden-signals/signals";
import { zonesReport, zoneEnd, ZONE_PLAYS, ZONE_STATUS, type ZoneRow } from "./zones";
import { MT5_TOOL, mt5Read } from "./mt5";
import { loadTv, filterTv, tvStats, tfLabel as tTf, RESULT_LABELS, type TvSource, type DayMode as TDay } from "../../tv-history/engine";
import { LIVE_FILL } from "../../live-fill";
import { isSiteRow } from "../../golden-demos/site-rows";
import { isMineKey } from "../../golden-mine/store";
import { MINE_TOOLS, mineTool } from "./mine";
// News: where a row came from / where its actual came from, in words (18 Dec)
const ROW_FROM: Record<string, string> = { feed: "ForexFactory calendar", manual: "added by hand", import: "calendar file" };
const ACTUAL_FROM: Record<string, string> = { fxstreet: "FXStreet", fxempire: "FXEmpire", manual: "by hand", import: "calendar file" };

// MCP connector (Model Context Protocol, Streamable HTTP, stateless JSON): lets Claude read this site's data.
// READ-ONLY: M1 candles, the Pine script trades (tv_trades: Golden Bounce / Break / Rebound / Reclaim ...) and the EA trades.
// Access: env MCP_TOKEN on Vercel; the client sends "Authorization: Bearer <token>" (Claude Code) or ?key=<token> in the URL.
// No token set on the server = the connector is off.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PROTOCOL = "2025-06-18";
const PLAYS: Record<string, string[]> = {
  bounce: ["BGXI|"], break: ["GBRK|"], rebound: ["GRB|"], reclaim: ["GRC|"], golden: ["BGXI|", "GBRK|", "GRB|", "GRC|"],
};

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
// "team" = the connector's token; "mine" = the key of the private page Golden Mine (golden-mine/store.ts): the same connector with that page's two tools
function access(request: Request, token: string): "team" | "mine" | null {
  const h = request.headers.get("authorization") ?? "";
  const bearer = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  const q = new URL(request.url).searchParams.get("key") ?? "";
  if ((!!bearer && same(bearer, token)) || (!!q && same(q, token))) return "team";
  return isMineKey(bearer) || isMineKey(q) ? "mine" : null;
}

const iso = (v: unknown) => {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T00:00:00Z" : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const lim = (v: unknown, def: number, max: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : def;
};

const TOOLS = [
  DASH_TOOL,
  MT5_TOOL,
  ...REPLAY_TOOLS,
  {
    name: "demo_accounts",
    description: "Demo Accounts page (28 Dec: four MT5 demo accounts that copy the pages of Golden Grid, Golden Signals, Golden Harvest and Golden Breakout). accounts = each account against its page (the account card's Ladder line, same lots), in total and by trading day: trades missed or extra, results and what the gap comes from; with product and trades = all or differences also trade by trade: entry and exit time and price, lot, result, gap. Also the kill switch state (one switch for all accounts) and every account-protection guard the EAs reported (account stop, day end, stop kept, kill switch, new trade refused). Times UTC, newest first.",
    inputSchema: {
      type: "object",
      properties: {
        account: { type: "string", description: "Guard events: account name, e.g. Golden Grid (default all)" },
        product: { type: "string", description: "The comparison: grid, signals, harvest or breakout (default all four)" },
        trades: { type: "string", description: "none (default), all or differences (missed, extra, closed on one side, another lot): the trades one by one" },
        day: { type: "string", description: "The comparison: one trading day, YYYY-MM-DD (default all since the start)" },
        run: { type: "string", description: "The comparison: a start of the accounts, YYYY-MM-DD, one of starts_of_the_accounts. Default the one that goes on now; an older start stays readable and is never added to the totals of now" },
        from: { type: "string", description: "Start, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "End (exclusive), ISO time or YYYY-MM-DD (UTC)" },
        limit: { type: "number", description: "Max events, default 500, max 5000" },
      },
    },
  },
  {
    name: "m1_candles",
    description: "Raw 1-minute candles (TradingView M1 feed) from the site's M1 Data page. Times are UTC (t = candle open). Oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "Symbol, default XAUUSD; e.g. NAS100USD (Nasdaq 100), SPX500USD (S&P 500), US30USD (Dow), XAGUSD, DXY, VIX, BTCUSD, EURUSD, GBPUSD, USDJPY, GER40, JPN225, HK50, CHINA50, USDCNH" },
        from: { type: "string", description: "Start, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "End (exclusive), ISO time or YYYY-MM-DD (UTC)" },
        limit: { type: "number", description: "Max candles, default 1000, max 10000 (read in pages of 1000)" },
        timeframe: { type: "string", description: "M1 (default), M5, M15, M30, H1, H4 or D1: the 1-minute candles joined (M5-H1 on the UTC clock; H4 in 4-hour steps from the trading day start 17:00 New York; D1 = the trading day 17:00 to 17:00 New York); n = candles inside; at most 100,000 1-minute candles are read a call. Candles uploaded in a higher timeframe (e.g. EURUSD H1 2011-2020, XAUUSD D1 2011 to Mar 2018 and H1 Mar to Sep 2018) are returned for that timeframe and above; from = M1 or the uploaded timeframe" },
      },
    },
  },
  {
    name: "script_trades",
    description: "Pine script trades / zones stored from TradingView (table tv_trades). play: bounce (BGXI), break (GBRK), rebound (GRB), reclaim (GRC), golden (all four), or any key prefix such as 'BSCHED|'. Filter on closed_at (UTC). virtual_info / gate_info hold the pipe-separated script fields. Oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        play: { type: "string", description: "bounce | break | rebound | reclaim | golden, or a key prefix ending with |" },
        tf: { type: "string", description: "Chart timeframe in minutes, e.g. 5, 15, 60 (optional)" },
        from: { type: "string", description: "closed_at from, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "closed_at before, ISO time or YYYY-MM-DD (UTC)" },
        columns: { type: "string", description: "Comma-separated columns (default all)" },
        limit: { type: "number", description: "Max rows, default 500, max 5000" },
      },
      required: ["play"],
    },
  },
  {
    name: "ea_trades",
    description: "Trades logged by the MT5 EAs (table trade_entries). Filter on created_at (UTC). Newest first.",
    inputSchema: {
      type: "object",
      properties: {
        bot_name: { type: "string", description: "Exact bot name (optional)" },
        from: { type: "string", description: "created_at from, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "created_at before, ISO time or YYYY-MM-DD (UTC)" },
        limit: { type: "number", description: "Max rows, default 200, max 5000" },
      },
    },
  },
  {
    name: "trade_results",
    description: "Trade Results page (/trade-results): the daily trade results entered by hand (table trade_results). Newest first.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", description: "Max rows, default 200, max 5000" } },
    },
  },
  {
    name: "research",
    description: "Alexior Research page (/research): strategies to study - name, YouTube link, explanation. Optional search text. Newest first.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Text to find in the name or explanation (optional)" },
        limit: { type: "number", description: "Max rows, default 100, max 500" },
      },
    },
  },
  {
    name: "golden_demos",
    description: "The Golden Grid page (/golden-demos, formerly Golden Gate Updated) with the SAME numbers the page shows: the four strategy cards (script with the rules / skips on, without the rules, after the $17 cost, Strike / Split / Guard, demo account), the totals, the chart (timeframe) table, the rules table, results by New York day and week, the win-rate groups, the Golden Map against Run (display only; total, without the moving-day trades, by week / play / chart, 1 lot and lot used, after cost), the notes, and optionally the trade rows with their labels, Selected exit and Golden Map choice, entry time and exit time (exit_utc; exit_time_from says whether the script sent it or it was recalculated on 1-minute candles for an older row). Filters like the page; times UTC, days are trading days (to 17:00 New York, named by the date they end on; from / to name trading days). totals.open_now = the open trades window (18 Dec): lots (buy / sell / net, by play), open P/L at the last 1-minute close, risk at the stops (and 'at least' with the M5-close stops at $10), the best case at the first targets, each open trade, and today's open P/L at every 1-minute close. 24 Dec: account_lines = the $100,000 card with Fixed, Ladder and Weekly lines (base lot 0.1) and the 7% side limit, in place of the weekly compounding view.",
    inputSchema: {
      type: "object",
      properties: {
        strategy: { type: "string", description: "all (default), bounce, break, rebound or reclaim" },
        trades: BOOKED_ARG,
        lots: { type: "string", description: LOTS_ARG_DESC },
        source: { type: "string", description: "script (default: the TradingView script, with the rules) or demo (the MT5 demo account EA)" },
        days: { type: "string", description: "all (default), today, yesterday, week (this trading week, from Sunday 17:00 New York), lastweek, 7, 14, month, lastmonth, year, lastyear or since (2 Nov); or give from / to" },
        from: { type: "string", description: "First Pakistan date YYYY-MM-DD (date range)" },
        to: { type: "string", description: "Last Pakistan date YYYY-MM-DD (date range)" },
        tf: { type: "string", description: "Charts in minutes, comma list, e.g. '5,10,15' (default all)" },
        session: { type: "string", description: "all (default), asian, london or newyork" },
        side: { type: "string", description: "all (default), buy or sell" },
        result: { type: "string", description: "Rows / chart table filter: all (default), win, be, loss, notraded, open, skip (every row the rules do not take)" },
        golden_flow_v1: { type: "string", description: "Golden Flow V1 (15 Dec: Golden Flow stops only the Reclaims against the daily trend): on (default) or off (as before)" },
        new_switches: { type: "string", description: "DEMO V1 (16 Dec) switches B / C / D / E (Release B, Release C, Skip D, Release E, Held by release): on (default) or off" },
        c1_trend_day: { type: "string", description: "17 Dec 'C1 trend day' (Reclaim M1-M6: Golden Map Strike (quiet day) -> Run when the last closed H1 close is the day's extreme and 1 x H1 ATR beyond the day's open): on or off (default; 17 Dec switches note)" },
        switch_reclaim_h1h4: { type: "string", description: "17 Dec switch 1 'no Reclaim on H1-H4' (skip reason Reclaim H1-H4): on (default) or off" },
        switch_aligned: { type: "string", description: "17 Dec switch 2 'lot x1.3 on aligned trades' (Bounce: 9+ of M1-M6, M10, M15, M30, H1 last closed candle on the trade's side of EMA 50; Reclaim: M5 close on its side of the M5 EMA 50; 0.01 steps rounded down): on (default) or off" },
        switch_pause: { type: "string", description: "17 Dec switch 3 'pause Bounce / Reclaim after a stalled move' (day from 22:00 UTC, move with the trade 4.5+ x H1 ATR 14, day's extreme 120+ min before entry; skip reason Pause: move stalled): on (default) or off" },
        switch_rebound_0100: { type: "string", description: "17 Dec switch 4 'no Rebound with entry 01:00-01:59 UTC' (skip reason Rebound 06:00 PKT): on (default) or off" },
        switch_fed_day: { type: "string", description: "17 Dec switch 5a 'Fed day New York' (FOMC decision day: no new entry, all four plays, 08:00-17:00 New York; skip reason Fed day New York): on (default) or off" },
        switch_tide0_reclaim: { type: "string", description: "17 Dec switch 6a 'no Reclaim at tide 0' (tide = how many of daily trend, day run >= 1 H1 ATR from the 18:05 New York open, H1 close vs EMA 50, M15 close vs EMA 50 are on the trade's side; skip reason Tide 0 Reclaim): on (default) or off" },
        switch_tide4_lot: { type: "string", description: "17 Dec switch 6b 'tide 4 lot x1.13' (on the lot after switch 2, rounded down to 0.01, cap 3.9): on (default) or off" },
        switch_tide0_against: { type: "string", description: "17 Dec switch 6c '6a only when the day ran 2 ATR against': 6a skips a Reclaim at tide 0 only when the day's run from the 18:05 New York open is 2.0 H1 ATR or more against the trade (day_run_atr x side <= -2.0): on (default) or off (6a as before)" },
        switch_tide4_release: { type: "string", description: "17 Dec 'Tide 4 release': a row skipped with SKIP RANGING, New York first hour or SKIP (pot closed), tide 4, no row of the same chart and order block taken by the live rules before its entry or in the same minute (24 Dec; until then any time), decided at the entry (a row still running is taken and open from its entry minute), not in the window of an on Fed switch (08:00 New York on the Fed day to 08:00 New York the next day) is taken at its lot with its Golden Map exit, rule 'Tide 4 release': on (default) or off" },
        switch_v1_shanghai: { type: "string", description: "17 Dec 'V1 Shanghai volume': direction = sign of the sum of sign(close - open) x tick volume of the 1-minute candles 01:00-01:14 UTC; a Bounce M1-M5 entered 01:15-02:14 UTC against it is skipped: on or off (default)" },
        switch_n1_ny_lock: { type: "string", description: "17 Dec 'N1 New York lock': no new entry 08:00-17:00 New York while the trading day's closed Golden Map profit (lot used, after cost, closed by the entry minute) is $100,000 or more: on or off (default)" },
        switch_q1_quiet_strike: { type: "string", description: "17 Dec 'Q1 quiet day holds Strike': once a taken Reclaim M1-M6 got 'Strike (quiet day, H1 ADX ...)', every later Reclaim M1-M6 of that trading day keeps Strike instead of 'Run (H1 ADX ...)': on or off (default)" },
        cards: { type: "string", description: "30 Dec: whole cards or parts of the short board turned another way for every trade (a what-if, it changes no switch), e.g. 'releases=off' or 'small_stops=off,rw=off'. A card = all its parts together. The keys are in product_switches" },
        switch_wait_retracement: { type: "string", description: "30 Dec 'Wait for the retracement' (Golden Grid and the Golden Grid trades of Golden Harvest): 05:00-12:59 PKT, no new sell in the 4 hours after a fresh low while M30 has turned up, H1 not, H4 is down (close under EMA 50, EMA 20 under EMA 50) and EURUSD M15 has not closed higher than at the low; a buy the mirror; after every other rule, before the Side stop. on / off; default = the page's position, booked from the minute it was turned on; a value that differs from it counts for every trade. Until 31 Dec 09:00 UTC it acted only while price was less than 0.3 of a usual day above that low; a trade entered before then keeps that form, a what-if counts without it. From then on it also holds back Golden Harvest's Top, Core and Wide signals, and on Golden Signals its own switch (product_switches, key rws) does" },
        switch_market_turn: { type: "string", description: "30 Dec 'Market turn' in place of Double turn pause and Bull to Bear Asia only: a trade of tide 0-3 is skipped when either sign is there, a trade of tide 4 only when both are. on / off; default = the page's position, booked from the minute it was turned on" },
        switch_double_turn: { type: "string", description: "18 Dec 'Double turn pause' (dot switch): H1 structure UP / DOWN (close beyond the highest high / lowest low of the previous N closed H1 candles, H1 candles from 1 Oct); a turn within 6 hours of the turn before = no new entry on any play for the pause length (double_turn_length): on (default) or off" },
        double_turn_length: { type: "string", description: "18 Dec v2: how long the Double turn pause lasts: until_clear (default: to the close of the first H1 candle after the double-turn candle whose dot has no arrow, at least 4 hours, at most 24 hours) or 4_hours; a new double turn inside starts it again" },
        switch_bull_bear_asia: { type: "string", description: "18 Dec v2 'Bull→Bear Asia only' (dot switch): while the dot (last H1 candle closed before the entry) is Bull→Bear, no new entry on any play 05:00-21:00 UTC: on (default) or off" },
        switch_ny_first_hour_release: { type: "string", description: "18 Dec v2 'NY first hour release' (gate): in the dot Bull→Range or Bear→Range (the second since 31 Dec, on every day; trades = booked: from its go-live) a Reclaim M1-M6 whose skip reason is New York first hour is taken (its lot, its Golden Map exit): on (default) or off" },
        switch_bounce_24h: { type: "string", description: "18 Dec v4 'Bounce with the 24-hour move' (lot switch, on trial, Golden Grid only): a Bounce's 24-hour position = (entry - low) / (high - low) of the 1,440 1-minute candles before the entry minute (sell: 1 minus that); 0.5 or more = lot x1.15, below = x0.69, after every other lot rule, rounded down to 0.01: on (default) or off" },
        switch_q1a: { type: "string", description: "22 Dec item 1 'Q1a' (quiet-day line, Golden Map label): trigger = the trading day's first taken Reclaim M1-M6 labelled Strike (quiet day ...); after it a Reclaim M1-M6 labelled Run (H1 ADX ...) gets Strike; not at tide 0, not when strong (tide 4 with the dot's H1 ADX 25+); no change on a Fed decision day: on (default) or off" },
        switch_q1a_tide4: { type: "string", description: "22 Dec item 1: Q1a at tide 4 (off = Q1a does not act at tide 4): on (default) or off" },
        switch_q1b: { type: "string", description: "22 Dec item 1 'Q1b': after the trigger a Golden Break labelled Run gets Strike (not tide 0, not strong): on (default) or off" },
        switch_q1c: { type: "string", description: "22 Dec item 1 'Q1c': after the trigger a Reclaim M20 / M30 labelled Run gets Strike (not tide 0, not strong): on (default) or off" },
        switch_q1d: { type: "string", description: "22 Dec item 1 'Q1d': a Reclaim M1-M6 labelled Strike (quiet day ... at tide 4, entered 04:00-12:59 UTC, gets Run: on (default) or off" },
        switch_q1e: { type: "string", description: "22 Dec item 1 'Q1e': before the trigger (all day when none) a Reclaim M1-M6 labelled Run (H1 ADX ...) with H1 ADX under 15 and day run x side -1 H1 ATR or less gets Strike: on (default) or off" },
        switch_second_close: { type: "string", description: "22 Dec item 2 'Second close' (exit): taken M1-M6 with the M5-close stop at tide 4 (or 3+4): the first M5 close $10+ against keeps the trade (unless $15+ against with the $15 line: closed as today), the next close $10+ against closes it, a close back inside resets; emergency stop $20 ($15 Guard), counted in the risk and lot cut: on (default) or off" },
        second_close_scope: { type: "string", description: "22 Dec evening item 1: where the second close acts: item1 (default: Bounces M1-M6 at tide 3-4, Reclaims M1-M6 at every tide, Breaks on every chart, Rebounds M1-M6 at tide 4), bounces_all_tides, or tide4 (the old scope: M1-M6 at tide 4)" },
        second_close_closes: { type: "number", description: "22 Dec item 2: the M5 closes against that close the trade: 2 (default) or 3" },
        switch_second_close_15: { type: "string", description: "22 Dec item 2: the $15 line on the first stop close (closed as today): on (default) or off" },
        switch_second_close_further: { type: "string", description: "22 Dec item 2 'further against' (off unless on): closed on a later M5 close $10+ against that is further against than the first: off (default) or on" },
        switch_bounce_target: { type: "string", description: "22 Dec item 3 'Bounce target at tide 4' (exit): taken Bounce M1-M6 at tide 4, entered outside 05:00-08:59 PKT: first target $12, the $7 lock (stop to entry from the next minute), runner +$1 stop and EMA exit from $12, Strike closes whole at $12, Guard -$2 from +$4 until the lock: on (default) or off" },
        bounce_target_usd: { type: "number", description: "22 Dec item 3: the Bounce first target in USD: 12 (default) or 10" },
        bounce_target_tides: { type: "string", description: "22 Dec item 3: tides the Bounce target covers: 4 (default) or all" },
        switch_bounce_lock: { type: "string", description: "22 Dec item 3: the $7 lock: on (default) or off" },
        switch_reclaim_target: { type: "string", description: "22 Dec evening item 2: Reclaim target at tide 4 (Reclaim M1-M6 at tide 4 entered outside 05:00-08:59 PKT: first target $20, stop to the entry at $9) - on (default) or off" },
        reclaim_target_usd: { type: "number", description: "Reclaim target at tide 4: 20 (default) or 16" },
        reclaim_target_step: { type: "number", description: "Reclaim target at tide 4: the stop to the entry once this many dollars in front: 9 (default) or 7" },
        switch_w_against_daily: { type: "string", description: "22 Dec item 4 'W' (gate, off unless on): a Reclaim M1-M6 against the daily trend entered 00:45-01:15 UTC is skipped: on (default since 22 Dec evening, as on the page) or off" },
        switch_na11: { type: "string", description: "22 Dec item 4 'NA 11' (gate, off unless on): at tide 4 no new trade while the same side's open trades stand $11+ against on average (lot-weighted): off (default) or on" },
        switch_ny_lock: { type: "string", description: "22 Dec (decided) 'New York lock' (gate, on by default): 08:00-17:00 New York, no new trade on a side when the trading day's closed Golden Map (lot used, after cost) is at the day line or more, the entry stands k x H1 ATR 14 or more from the low (sell) / high (buy) since 07:00 New York, and that side's open trades add up below 0 (at the last closed minute, after cost, with what they banked): on (default) or off" },
        switch_rebound_two_close: { type: "string", description: "22 Dec note 1 'Rebound two-close stop' (exit switch, on by default, Golden Grid only): a Rebound with the 3-zone target or on M10 and up leaves at the close of the N-th M5 candle in a row beyond its zone stop (not on touch), or at the emergency E x the zone distance: on (default) or off" },
        rebound_two_close_closes: { type: "number", description: "Rebound two-close stop: M5 closes in a row 1, 2 (default) or 3" },
        rebound_two_close_emergency: { type: "number", description: "Rebound two-close stop: emergency 1.5 (default) or 2.0 x the distance from the entry to the zone stop" },
        switch_quiet_tide: { type: "string", description: "24 Dec (team, message 1) 'Quiet Tide' (gate, Golden Grid): a new trade is not taken when at its entry the row's H1 ADX (the dot's) is under 20, its tide 0 or 1 and a taken trade of the other side is open (entered in an earlier minute, Golden Map exit later); checked just before the Side stop: off (default: worked out and shown, nothing booked) or on" },
        switch_second_chance: { type: "string", description: "24 Dec (team, message 1) 'Second chance' (event, Golden Grid; off (default) or on = the second entries booked as rows of the page): a losing taken trade (H1 ADX under 20 at the entry, Golden Map before cost under 0, left before its first target) entered again at its old entry price the same trading day before 16:30 New York: off (default) or on" },
        second_chance_lot: { type: "string", description: "Second chance lot: full (default, the first trade's lot) or half (rounded to the nearest 0.01, at least 0.01)" },
        second_chance_side_stop: { type: "string", description: "Second chance and the Side stop: ignored (default) or obeyed (no second entry on a side that reached its Side stop before the second entry minute); the four lines show both" },
        switch_move_day: { type: "string", description: "23 Dec note 3 'Move-day targets': off (default: worked out and shown, the booked exit stays) or on. At 09:00 PKT score = (last 1-minute close before 09:00 PKT - last before 05:00 PKT) x daily trend / mean high-low of the 20 trading days before; above the line = move day; then taken Bounces / Reclaims M1-M6 with the daily trend, tide 2-4, entered 09:00 PKT to the entry line: first target $25, stop to the entry at $9" },
        move_day_line: { type: "number", description: "Move-day targets: the score line 0.2 (default), 0.1 or 0.3" },
        move_day_target: { type: "number", description: "Move-day targets: first target 28 (default from 28 Dec, team part 1), 25, 20 or 30 dollars" },
        move_day_step: { type: "number", description: "Move-day targets: stop to the entry once 12 (default from 28 Dec, team part 1), 9, 7 or 11 dollars in front" },
        quarter_paper: { type: "boolean", description: "28 Dec team note parts 2 and 3: Hold a quarter, every form worked out since 26 Oct (6 hours with the day in plus and the Day guard, without the guard, by the clock alone, the day's end, a running day): each form with and without - quarters, what it adds, total, losing days, worst day, by week and by trading day, the minutes of the Day guard, and the Ladder line with its deepest fall with open trades" },
        quarter_entry: { type: "string", description: "with quarter_paper: also the quarters of the trades entered in this hour or minute (UTC, YYYY-MM-DDTHH or YYYY-MM-DDTHH:MM), each form (target minute, way out, price, what it adds)" },
        part1_paper: { type: "boolean", description: "28 Dec team note parts 1 and 2: also the page without them, worked out - without part 2 (no quarter), without part 1 (Move-day targets 25 and 9 in place of 28 and 12), without both: total, trades, losing days, worst day, by week and by trading day (up to three more engine runs)" },
        hold_quarter: { type: "string", enum: ["page", "off"], description: "28 Dec team note part 2, hold a quarter: page = the position of the page's switch (default; Golden Grid from 30 December 04:00 PKT: 6 hours with the day in plus and the Day guard), off = the same figures without it" },
        move_day_entries_before_pkt: { type: "number", description: "Move-day targets: entries before 18 (default), 16 or 20 o'clock PKT" },
        switch_good_morning: { type: "string", description: "23 Dec note 5 'Good-morning Bounces': off (default) or on. Box = high / low 06:00-06:59 PKT; good morning from the first M5 close 07:05-09:00 PKT out of the box with the daily trend; then taken Bounces M1-M6 at tide 4 with the trend, from 09:00 PKT: target $25 in place of $12, step $9 in place of $7" },
        good_morning_target: { type: "number", description: "Good-morning Bounces: first target 25 (default), 20 or 30 dollars" },
        good_morning_step: { type: "number", description: "Good-morning Bounces: stop to the entry once 9 (default), 7 or 11 dollars in front" },
        ny_lock_day_line: { type: "number", description: "New York lock day line at the base lot 0.1: 6000 (default), 5000 or 8000 (the old 60000 / 50000 / 80000 are read the same)" },
        ny_lock_atr: { type: "number", description: "New York lock distance in H1 ATR: 1.5 (default), 1.25 or 1.0 (the other two are worked out beside it)" },
        switch_d2_rebuilt: { type: "string", description: "18 Dec reply D2 (data switch): the 14 M1 Bounce zones of 9-13 Nov the script lost to the same-candle bug, rebuilt on the 1-minute candles with the script's rules (gate decision of the nearest Bounce M1 row of the same side; row detail 'REBUILT (same-candle bug, 9-13 Nov)'): off (default, as the script sent) or on" },
        switch_rebound_3zone: { type: "string", description: "18 Dec v2 'Rebound 3-zone target' (A1s, exit switch): a taken Rebound with H4 ADX 20 or more at the entry, the highest chart of the taken Rebounds on its side whose entries fall in the same 5 minutes: target = entry + 3 x the stop distance, stop where it is, else closed at the 4-hour mark (1-minute candles from the minute after the entry, stop first inside a minute); replaces its Golden Map: on (default) or off" },
        double_turn_candles: { type: "number", description: "18 Dec: N, the H1 candles of the Double turn pause structure (default 8); the answer also gives the pause worked out with 10 and 12" },
        switch_hour_lots: { type: "string", description: "24 Dec 'Hour lots' (lot switch, on by default; Golden Grid and Golden Harvest): entry minute 01:00-10:59 New York = lot x1.25, any other minute x0.75, Golden Break unchanged; on top of every other lot rule (the final lot x the factor, rounded to the nearest 0.01, at least 0.01): on or off" },
        switch_side_stop: { type: "string", description: "24 Dec 'Side stop' (event switch, on by default; Golden Grid only): per trading day and side, the closed Golden Map results (after cost, lot used, with Hour lots when on) of the taken trades of that side entered that day, each from its final exit minute; at -$3,000 or below (base lot 0.1) a new trade of that side is not taken, and no more on that side that day; checked last, skip reason 'Side stop': on or off" },
        switch_two_breakouts: { type: "string", description: "28 Dec setup 2A 'Two breakouts open' (lot switch, on by default; Golden Grid and the Golden Grid trades of Golden Harvest): the lot x1.25 when at its entry minute two or more taken Golden Breakouts on the same side are open (entered in an earlier minute, exit later); every lot factor multiplied first, then rounded to the nearest 0.01. on / off" },
        switch_afternoon_lots: { type: "string", description: "28 Dec setup 2B 'Afternoon lots' (lot switch, on by default; Golden Grid and the Golden Grid trades of Golden Harvest): from 13:00 PKT to the end of the trading day the lot x1.5 when the day's five readings at 13:00 PKT (price vs 05:00 PKT, vs H1 EMA 200, vs daily EMA 20, vs the 1,440-minute middle, the taken trades 05:00-12:59 PKT) all point to the trade's side, else x0.75; the 7% side limit reads the lot without it. on / off" },
        switch_fourth_day: { type: "string", description: "2 Jan 2027 'Fourth day' (lot switch, on by default; Golden Grid and the Golden Grid trades of Golden Harvest): when the last three finished trading days all closed in one direction, a trade of that side entered 05:00-09:59 PKT at half the lot; the answer gives the late side now and the trades it changed (fourth_day): on or off" },
        switch_give_back: { type: "string", description: "18 Dec 'Give-back lock': the trading day's closed Golden Map result (lot used, after cost, closed by the entry minute) $30,000 or more below its high (from 0) = no new entry until the next trading day: on or off (default)" },
        switch_day_after_fed: { type: "string", description: "17 Dec switch 5b 'Day after Fed' (the day after an FOMC decision: no new entry, all four plays, from 17:00 New York on the Fed day to 08:00 New York; skip reason Day after Fed): on (default) or off" },
        zone_lot: { type: "string", description: "DEMO V1 addendum (16 Dec) 'Reclaim lot by zone size' (5.42 / stop distance, max 3, demo accounts 4-7): on (default) or off (Reclaims at the lot used, as in DEMO V1)" },
        rows: { type: "number", description: "How many trade rows to include, newest first (default 0 = summary only, max 3000)" },
        fields: { type: "string", description: "Comma list of the row fields wanted, e.g. 'key,strategy,chart,side,entry_utc,golden_map,lot_final' (default: every field). 'key' is always included" },
        compact: { type: "string", description: "true = rows without the long texts (label, exit, golden_map_exit_note, daily_trend); default false" },
        changed_since: { type: "string", description: "ISO time (UTC), e.g. 2026-12-17T04:00:00Z: only the rows new or changed since then = entry, exit or Golden Map exit at or after that time, or still open (their figures can still move). The summary figures are not cut" },
      },
    },
  },
  {
    name: "history_page",
    description: "A TradingView history page with the SAME numbers the page shows: Touch & Go (/tv-history, default) or Golden Gate (/gate-history). Summary boxes (trades, Target, BE after TP, Worked then SL, Fail, win rate, total P/L with the lots per chart, live / demo account P/L, average max move) and optionally the trade rows. Filters like the page; days are Pakistan days.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "string", description: "touch_and_go (default) or golden_gate" },
        days: { type: "string", description: "all (default, last 400 days), today, yesterday, 7, 14, month or lastmonth; or give from / to" },
        from: { type: "string", description: "First Pakistan date YYYY-MM-DD (date range)" },
        to: { type: "string", description: "Last Pakistan date YYYY-MM-DD (date range)" },
        symbol: { type: "string", description: "e.g. XAUUSD (default all)" },
        tf: { type: "string", description: "Charts in minutes, comma list, e.g. '5,10' (default all)" },
        session: { type: "string", description: "all (default), asian, london, newyork or pause (Golden Gate)" },
        market: { type: "string", description: "all (default), bullish, bearish or ranging" },
        result: { type: "string", description: "all (default), target, be, sl or closed" },
        trend: { type: "string", description: "all (default), with or against" },
        pot: { type: "string", description: "all (default), P1, P2, P3 or P4 (Golden Gate)" },
        rows: { type: "number", description: "How many trade rows to include, newest first (default 0 = summary only, max 3000)" },
      },
    },
  },
  {
    name: "news",
    description: "News page (/news): the economic calendar kept week after week (title, currency, impact High / Medium / Low / Holiday, release time UTC, actual (filled by itself when the match is sure: FXStreet calendar, FXEmpire as the backup after 10 minutes, looked for every minute for 30 minutes after each release; else by hand), actual_status (filled / upcoming / checking = first 30 minutes / pending = still missing after 30 minutes, not zero / no_figure = statement, speech or holiday), actual_source (where the actual came from: FXStreet / FXEmpire / by hand / calendar file), forecast, previous, note, row_from = where the ROW came from (ForexFactory calendar / added by hand / calendar file)). The page shows USD only (news for gold). Next week appears when the calendar publishes it (Sunday). Oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "From time / date (UTC, ISO or YYYY-MM-DD)" },
        to: { type: "string", description: "Up to (not including) this time / date (UTC)" },
        currency: { type: "string", description: "e.g. USD (default all)" },
        impact: { type: "string", description: "Comma list, e.g. 'High' or 'High,Medium' (default all)" },
        search: { type: "string", description: "Text to find in the title, e.g. CPI" },
        limit: { type: "number", description: "Max rows, default 500, max 5000" },
      },
    },
  },
  {
    name: "data_series",
    description: "Data Series page (/data-series, 21 Dec): ONE table for every series that is not a price candle (yields such as DFII10, COT gold positions, China gold reserves, ...), 6 columns: series_id, as_of (the date the number is about), available_from_utc (when the world could first see it: DFII10 the next business day 12:00 UTC; COT 15:30 New York on the CFTC release day, normally the Friday after the as_of Tuesday; China gold the published day, else the 7th of the next month 10:00 UTC), value, unit, source. One row = one number; missing days are not written. Without series_id: the list of series (rows, first / last as_of, unit, source). With series_id: its rows, oldest first. 'seen_at' keeps only the rows the world could see by then (no look-ahead in back-tests).",
    inputSchema: {
      type: "object",
      properties: {
        series_id: { type: "string", description: "e.g. DFII10, COT_GOLD_MM_NET, CHINA_GOLD_TONNES; a comma list for several; omit for the list of series" },
        from: { type: "string", description: "First as_of date (YYYY-MM-DD), included" },
        to: { type: "string", description: "Last as_of date (YYYY-MM-DD), included" },
        seen_at: { type: "string", description: "Only rows with available_from_utc at or before this time (UTC, ISO)" },
        limit: { type: "number", description: "Max rows, default 2000, max 20000" },
      },
    },
  },
  {
    name: "golden_judge",
    description: "The Golden Judge (30 Dec): an indicator with one reading at every full hour while gold trades (it opens, closes and skips no trade). Each reading as it was written, never changed later: t / hour_utc / hour_pkt, price, usual_day, word (BEARISH, RANGING, BULLISH, NO JUDGMENT), strength 0-3, right_4h, the zones low/mid/high of the next 1h, 2h, 4h and of the day end, market_now, strong_call, release, missing, the reasons, version, made (when it was written) and kind (live = in time, late = more than 5 minutes after the hour, after = calculated afterwards). result = what came of it, added when the time is over: close_1h/2h/4h/end, in_* (closed inside the zone), side_* (the side was right), box (failed / way), call (targets, lost, right at the day end). record = the running record per version and for the readings calculated afterwards, [how many, how many right]. With quarters=true: Golden Judge 5, the quarter-hour layer on top of it (30 Dec): a reading at :00, :15, :30 and :45 (type quarter) and the boxes drawn again after a break (type break, quarter = the reading they belong to), with every field of the calculation (boxes low/high/half/until and the inner part of 1h, 2h, 4h and end; since 5.1 of 31 Dec also low_1h_whole / high_1h_whole = the whole 60-minute box that holds 9 of 10 hours round the box that holds 8 of 10, and repair / repair_why / repair_title / repair_at = what that box was multiplied by at the reading, why and for which release; release_ahead, day_high_stands, day_low_stands, over_last_high, under_last_low, green, turn, holds_4h, holds_day, holds_23h, level_50/35/20, frames, board), made, version and kind (live or after = calculated afterwards); result = close_* and in_* of every box and for each chance whether it came. With report=true: the daily report of the trading days instead.",
    inputSchema: {
      type: "object",
      properties: {
        quarters: { type: "boolean", description: "true = the readings of every quarter of an hour and the redrawn boxes of Golden Judge 5" },
        report: { type: "boolean", description: "true = the daily reports of Golden Judge 5 of the trading days between from and to (default: the newest one)" },
        from: { type: "string", description: "From this hour (UTC, ISO or YYYY-MM-DD), included; without from and to: the last 24 readings" },
        to: { type: "string", description: "Up to (not including) this hour (UTC)" },
        version: { type: "string", description: "Only the readings of this version (exact name)" },
        record: { type: "boolean", description: "true = also the running record" },
        limit: { type: "number", description: "Max readings, default 500, max 3000" },
      },
    },
  },
  {
    name: "tick_summary",
    description: "Tick Data page (/tick-data, 22 Dec): one row per minute (UTC) that sums up the ticks of that minute, per symbol, kept apart from the candles (XAUUSD_DUKA = gold from Dukascopy). Columns: m (the minute, UTC), open/high/low/close (bid), mid_open/mid_high/mid_low/mid_close ((bid+ask)/2, the main price), ticks, up / down / unchanged (ticks with the mid higher / lower / the same as the tick before), spread_avg, spread_max (ask - bid), vol_sum (the tick file's Volume summed), max_gap_s (longest pause between two ticks, seconds). Without symbol: the list of symbols with first / last minute, rows and source.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "e.g. XAUUSD_DUKA; omit for the list of symbols" },
        from: { type: "string", description: "From this minute (UTC, ISO or YYYY-MM-DD), included" },
        to: { type: "string", description: "Up to (not including) this minute (UTC)" },
        limit: { type: "number", description: "Max rows, default 2000, max 20000" },
      },
    },
  },
  {
    name: "tick_seconds",
    description: "Seconds (23 Dec): one row per second (UTC) from the MT5 tick feed on the VPS - PrimeXBT's MT5 terminal (demo account), symbol XAUUSDp, stored as XAUUSD_PXBT (the feed started 23 Dec 09:37 UTC; older days only where back-filled from the terminal's tick history). Columns: s (the second, UTC), open / high / low / close of the mid ((bid + ask) / 2) of the ticks in that second, ticks (how many), spread_avg / spread_max (ask - bid, dollars). "
      + "releases=YYYY: the big US releases of that year and how many seconds are stored around each (filled / part / empty; the back-fill of 24 Dec from the terminal's tick history, feed v2.10 'Back-fill list'). With symbol XAUUSD_DUKA: the same windows built from Dukascopy's gold ticks (24 Dec), kept apart from the PrimeXBT seconds. "
      + "compare_m1=YYYY-MM-DD (a trading day, 17:00 to 17:00 New York, named by the day it ends): every minute's seconds high / low against the page's 1-minute candle (XAUUSD, OANDA on TradingView), raw and aligned (the seconds shifted so the minute's last second closes at the candle's close, as the page shows them), with the minutes where the high or low differs by threshold (default $1) or more.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "default XAUUSD_PXBT (PrimeXBT feed); XAUUSD_DUKA = seconds built from Dukascopy's gold ticks around the big US releases (24 Dec)" },
        from: { type: "string", description: "From this second (UTC, ISO or YYYY-MM-DD), included" },
        to: { type: "string", description: "Up to (not including) this second (UTC)" },
        limit: { type: "number", description: "Max rows, default 3600, max 20000" },
        compare_m1: { type: "string", description: "a trading day YYYY-MM-DD: compare its seconds with the page's 1-minute candles" },
        threshold: { type: "number", description: "with compare_m1: the dollar difference listed (default 1)" },
        releases: { type: "string", description: "a year, e.g. 2026: the big US releases of that year (jobs report, CPI, Fed rate decisions, core PCE, from the News page) with the seconds stored from 5 minutes before to 4 hours after each - which ones are filled" },
      },
    },
  },
  {
    name: "golden_harvest",
    description: "Golden Harvest page (/golden-harvest, 17 Dec part 2 and 18 Dec C2): the Harvest demo account's own figures - every Golden Grid trade at the base lot 0.05 (Reclaim x the zone-size lot; x1.3 aligned / x1.13 tide 4 / the 24-hour factor by its lot switches), a signal once at its signal lot (Top 0.5 / Core 0.2 / Wide 0.1), the test trades at 0.1; lots rounded down to 0.01 and cut to 3 % of the balance at the stop; Golden Map exit after the $17 cost. Its own switches (they act on Harvest's Golden Grid trades only; signals and tests follow the Golden Signals lists). Gives the switch board, P/L at the lot plan, the three drawdowns (closed, below the best balance, equity peak to low with open trades marked each minute), worst day, losing days, the parts, volume, weeks with worst day and TOTAL, and the $50,000 account at 1.25 x with the account stop on equity ($45,000 floor and 10 % below the highest closed balance). Times UTC. 24 Dec: account_lines = the $50,000 card with Fixed (1.25 x the plan), Ladder and Weekly and the 7% side limit; lot_plan.new_plan_24dec = the new lot plan (items 1-4 on by default) with the item 4 counts.",
    inputSchema: {
      type: "object",
      properties: {
        period: { type: "string", description: "all (default, from 26 Oct), today, yesterday, week, lastweek, month, lastmonth, or custom (with from / to)" },
        trades: BOOKED_ARG,
        lots: { type: "string", description: LOTS_ARG_DESC },
        quarter_paper: { type: "boolean", description: "28 Dec team note parts 2 and 3: Hold a quarter, every form worked out since 26 Oct (the trades of its Golden Grid part, at the lot plan; the same forms and one with the day read without Golden Breakout): each form with and without - quarters, what it adds, total, losing days, worst day, by week and by trading day, the minutes of the Day guard, and the Ladder line with its deepest fall with open trades" },
        quarter_entry: { type: "string", description: "with quarter_paper: also the quarters of the trades entered in this hour or minute (UTC, YYYY-MM-DDTHH or YYYY-MM-DDTHH:MM), each form (target minute, way out, price, what it adds)" },
        move_day_paper: { type: "boolean", description: "28 Dec: also Harvest's two other forms of the Move-day targets by trading day - 25 and 9 (before part 1 of the 28 Dec note) and without the targets - with total, losing days and worst day (two more engine runs, about ten seconds)" },
        from: { type: "string", description: "custom period: first trading day YYYY-MM-DD" },
        to: { type: "string", description: "custom period: last trading day YYYY-MM-DD" },
        switches: { type: "string", description: "change Harvest switches from their default, e.g. 's2=off,dtp=off'. Keys: " + Object.keys(HV_SW).join(", ") + " (hp1-hp4 = the 24 Dec new lot plan items 1-4)" },
        lot_cards: { type: "boolean", description: "2 Jan 2027 team note, part A: the trades on which one of the four lot cards acted (Reclaim 24-hour lot, Three breakouts double lot, 4-hour MACD lot, Grid lots x 1.25 with room), newest first, at the lots asked for with 'lots': place, breakouts open, side and age of the 4-hour turn, lots open on that side, limit, factor of each card, lot (at most 400; trades = booked: the demo account's own decisions)" },
        paper_lines: { type: "string", description: "yes = also work out the 24 Dec item 7 lines beside it since 26 Oct (the plan as before, Bounces at tide 0 at half lot, tide 0/1 with no same-side trade in the 60 minutes before at half lot, the Rebound two-close stop); a few seconds" },
      },
    },
  },
  {
    name: "golden_signals",
    description: "Golden Signals page (/golden-signals, the team's note v9): the Top / Core / Wide lists, the Confirmed Top / Core / Wide groups, the Wide list at the tier lot, the three tagged tests (Reclaim M5-M6, Reclaim New York, Break M5 at 0.5 lot) with all signals and tests together (most trades / lots open at once), and Golden Gate itself, with the figures (signals, wins, losses, win rate, total after the $17 cost, deepest drop on closed trades, days, weeks, averages). Default period = the team's check period 1 Nov 22:00 to 11 Dec 22:00 UTC. Optionally the signal rows of one list. 24 Dec: account_lines = the $50,000 card at a quarter of the page lots, Fixed / Ladder / Weekly with the 7% side limit, with and without the three tests.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Period start (UTC, ISO or YYYY-MM-DD); default 2026-11-01T22:00Z" },
        trades: BOOKED_ARG,
        lots: { type: "string", description: LOTS_ARG_DESC + ". Golden Signals: the line of the card with the three tests (lots_tests=no: without); the one-lot figures stay one lot; the line's total = together.golden_map_at_lot (with the tests) / wide_tier_lot Golden Map (without)" },
        quarter_paper: { type: "boolean", description: "28 Dec team note parts 2 and 3: Hold a quarter, every form worked out since 26 Oct (the account's Bounce, Reclaim and Break signals with the three tests, 6 hours by the clock alone): each form with and without - quarters, what it adds, total, losing days, worst day, by week and by trading day, the minutes of the Day guard, and the Ladder line with its deepest fall with open trades" },
        quarter_entry: { type: "string", description: "with quarter_paper: also the quarters of the trades entered in this hour or minute (UTC, YYYY-MM-DDTHH or YYYY-MM-DDTHH:MM), each form (target minute, way out, price, what it adds)" },
        lots_tests: { type: "string", description: "with lots = fixed / ladder / weekly: yes (default) = the card's line with the three tests, no = without" },
        to: { type: "string", description: "Period end, not included (UTC); default 2026-12-11T22:00Z" },
        list: { type: "string", description: "Rows of this list: Top, Core, Wide, Confirmed Top, Confirmed Core, Confirmed Wide, Community (the Community view: Top + Reclaim M5-M6, 10:00-17:59 PKT), Old community (the old view, Core 09:00-17:59 PKT), the Reclaim M5-M6 list (22 Dec), the tests Reclaim New York, Break M5, or a data list: R1, R1-18, RT, BT" },
        section: { type: "string", description: "Rows of one time section only: Early (05:00-08:59 PKT), Community (09:00-17:59 PKT) or Night (00:00-02:59 PKT, data only)" },
        rows: { type: "number", description: "How many rows of that list (default 0, max 3000)" },
        switch_m15_wide: { type: "string", description: "23 Dec 'Signals M15 filter' for the Wide-tier signals (not Top, not Core): a signal is not sent when the last closed M15 candle at its entry minute closed against its side of the M15 EMA 50 (buy below, sell above; on it = sent); on (default, as the page opens) or off" },
        switch_m15_reclaim_ny: { type: "string", description: "The same M15 rule on the Reclaim New York test: off (default: worked out and shown, not applied) or on" },
        switch_m15_break_m5: { type: "string", description: "The same M15 rule on the Break M5 test: off (default) or on" },
      },
    },
  },
  {
    name: "zones",
    description: "17 Dec item 1 'Missed zones': every LuxAlgo internal order block the Golden scripts saw (TradingView 'Golden Zones Log' script -> zone_log), traded or not, joined with the Golden rows of the four plays. Per zone: key (XAUUSD|chart|zone id ms = the OB candle's open time, the zone id of the Golden rows), chart, side, top / bottom, zone SL, marked (close of the candle that made it), first touch of E1 while in the live list of 5, when it ended (mitigated, or left the live list) or still active. Per play: status TRADED / SKIPPED (the rule named, e.g. ANOTHER OB HAD THE LIMITS, ANOTHER TRADE RUNNING, gate skips, switches) / MISSED (fixed reason: not triggered, not placed, market closed) / NEVER REACHED (E1 never touched while in the list) / ACTIVE (in the list now, not touched) / WAITING (window still open) / NO SCRIPT DATA (the play's script sent no rows on that chart then); the entry and stop the play would use; the closest approach to that entry ($, and when); the best move in the 4 hours after ($, and when) from the 1-minute candles. Times UTC.",
    inputSchema: {
      type: "object",
      properties: {
        tf: { type: "string", description: "Charts in minutes, comma list, e.g. '1,5,15' (default all)" },
        from: { type: "string", description: "Zones marked from this UTC date / time (YYYY-MM-DD or ISO)" },
        to: { type: "string", description: "Zones marked before this UTC date / time (not included)" },
        play: { type: "string", description: "all (default), bounce, break, rebound or reclaim" },
        status: { type: "string", description: "Rows with this status for one of the chosen plays: all (default), traded, skipped, missed, never_reached, active, waiting, no_script_data" },
        active: { type: "string", description: "true = only the zones in the live list now (not ended); default false" },
        rows: { type: "number", description: "How many zone rows, newest first (default 100, max 2000); the counts always cover every zone of the filters" },
      },
    },
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;

// Supabase returns at most 1000 rows per request: read in pages of 1000 up to `limit`, plus one row to know whether more exist.
// build() makes the filtered, ordered query again for every page.
const PAGE = 1000;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function paged(build: () => any, limit: number) {
  const rows: unknown[] = [];
  for (let off = 0; off <= limit; off += PAGE) {
    const n = Math.min(PAGE, limit + 1 - off);
    const { data, error } = await build().range(off, off + n - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < n) break;
  }
  const more = rows.length > limit;
  return { rows: more ? rows.slice(0, limit) : rows, more };
}
const note = (more: boolean) => (more ? { more: true, note: "limit reached: more rows exist - ask again with a later 'from' (or earlier 'to') or a higher limit" } : { more: false });

// the page tools: numbers rounded to the cent like the page, filters checked against the page's own choices
const r2 = (v: unknown): unknown => (typeof v === "number" ? (Number.isFinite(v) ? Math.round(v * 100) / 100 : null) : Array.isArray(v) ? v.map(r2)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r2(x)])) : v);
const pick = <T extends string>(v: unknown, ok: readonly T[], def: T): T => {
  if (v == null || v === "") return def;
  const s = String(v).trim().toLowerCase().replace(/[\s_-]/g, ""), hit = ok.find((o) => o.toLowerCase().replace(/[\s_-]/g, "") === s);
  if (!hit) throw new Error(`unknown value '${String(v)}': use ${ok.join(", ")}`);
  return hit;
};
const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const tfList = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "all" ? v.split(/[\s,]+/).filter(Boolean).map((x) => { const m = /^([mh])?(\d+)$/i.exec(x); if (!m) throw new Error(`unknown chart '${x}'`); return String(m[1]?.toLowerCase() === "h" ? Number(m[2]) * 60 : Number(m[2])); }) : []);
const rowsWanted = (v: unknown) => lim(v ?? 0, 0, 3000);
// only the history pages in the website's menu (user 18 Dec: the connector has only what the website has)
const HISTORY_PAGES: Record<string, [TvSource, string]> = { touch_and_go: ["lux", "Touch & Go History (/tv-history)"], golden_gate: ["bgate", "Golden Gate History (/gate-history)"] };

// the page's filters from the tool arguments (defaults = the page's defaults); also used by the zones tool
const oo = (v: unknown, d: "on" | "off") => pick(v, ["on", "off"] as const, d) === "on";
// 23 Dec: the connector opens with the page's switch settings (GRID_SW), for every switch, also every new one
// 30 Dec: with the changes made on the page. 31 Dec: every trade with the switches as they are now; trades = booked: each trade as it was decided
// at its own minute (the history of the switches, tl; one asked for another way counts for every trade)
function goldenFilter(a: Record<string, unknown>) {
  const swl = switchChanges(), nowG = nowSw("grid", swl, GRID_SW), dd = (k: keyof typeof GRID_SW): "on" | "off" => (nowG[k] ? "on" : "off");
  const strat = ["all", "bounce", "break", "rebound", "reclaim"].indexOf(pick(a.strategy, ["all", "bounce", "break", "rebound", "reclaim"] as const, "all")) - 1;
  const demo = pick(a.source, ["script", "demo"] as const, "script") === "demo";
  const dFrom = ymd(a.from), dTo = ymd(a.to);
  const days: GDay = dFrom || dTo ? "custom" : pick(a.days, ["all", "today", "yesterday", "week", "lastweek", "7", "14", "month", "lastmonth", "year", "lastyear", "since"] as const, "all");
  const f = { days, dFrom, dTo, tf: tfList(a.tf), session: pick(a.session, ["all", "asian", "london", "newyork"] as const, "all"), side: pick(a.side, ["all", "buy", "sell"] as const, "all"),
    res: pick(a.result, ["all", "win", "be", "loss", "notraded", "open", "skip"] as const, "all"), strat, demo, loading: false, v1: oo(a.golden_flow_v1, dd("v1")), sw: oo(a.new_switches, dd("sw")), zl: oo(a.zone_lot, dd("zl")), c1: oo(a.c1_trend_day, dd("c1")),
    s1: oo(a.switch_reclaim_h1h4, dd("s1")), s2: oo(a.switch_aligned, dd("s2")), s3: oo(a.switch_pause, dd("s3")), s4: oo(a.switch_rebound_0100, dd("s4")),
    s5a: oo(a.switch_fed_day, dd("s5a")), s5b: oo(a.switch_day_after_fed, dd("s5b")),
    s6a: oo(a.switch_tide0_reclaim, dd("s6a")), s6b: oo(a.switch_tide4_lot, dd("s6b")),
    s6c: oo(a.switch_tide0_against, dd("s6c")), t4r: oo(a.switch_tide4_release, dd("t4r")), v1s: oo(a.switch_v1_shanghai, dd("v1s")),
    n1: oo(a.switch_n1_ny_lock, dd("n1")), q1: oo(a.switch_q1_quiet_strike, dd("q1")),
    dtp: oo(a.switch_double_turn, dd("dtp")), dtN: Number.isFinite(Number(a.double_turn_candles)) && Number(a.double_turn_candles) >= 2 ? Math.min(48, Math.round(Number(a.double_turn_candles))) : GRID_SW.dtN,
    gbl: oo(a.switch_give_back, dd("gbl")), hl: oo(a.switch_hour_lots, dd("hl")), ss: oo(a.switch_side_stop, dd("ss")), bo2: oo(a.switch_two_breakouts, dd("bo2")), af: oo(a.switch_afternoon_lots, dd("af")), day4: oo(a.switch_fourth_day, dd("day4")), ...Object.fromEntries(GRID_ACCT_SW.map((k) => [k, nowG[k]])) as Record<(typeof GRID_ACCT_SW)[number], boolean>,
    dtm: (pick(a.double_turn_length, ["until_clear", "4_hours"] as const, (GRID_SW.dtm as string) === "4h" ? "4_hours" : "until_clear") === "4_hours" ? "4h" : "clear") as "4h" | "clear",
    bba: oo(a.switch_bull_bear_asia, dd("bba")), nyr: oo(a.switch_ny_first_hour_release, dd("nyr")), a1s: oo(a.switch_rebound_3zone, dd("a1s")), b24: oo(a.switch_bounce_24h, dd("b24")),
    d2: oo(a.switch_d2_rebuilt, dd("d2")), rw: oo(a.switch_wait_retracement, dd("rw")), mt: oo(a.switch_market_turn, dd("mt")),
    qa: oo(a.switch_q1a, dd("qa")), qa4: oo(a.switch_q1a_tide4, dd("qa4")), qb: oo(a.switch_q1b, dd("qb")), qc: oo(a.switch_q1c, dd("qc")), qd: oo(a.switch_q1d, dd("qd")), qe: oo(a.switch_q1e, dd("qe")),
    sc: oo(a.switch_second_close, dd("sc")), scT: ({ item1: "i1", bounces_all_tides: "ball", tide4: "t4" } as const)[pick(a.second_close_scope, ["item1", "bounces_all_tides", "tide4"] as const, ({ i1: "item1", ball: "bounces_all_tides", t4: "tide4" } as const)[GRID_SW.scT])], scN: [2, 3].includes(Number(a.second_close_closes)) ? Number(a.second_close_closes) : GRID_SW.scN,
    sc15: oo(a.switch_second_close_15, dd("sc15")), scF: oo(a.switch_second_close_further, dd("scF")),
    bt: oo(a.switch_bounce_target, dd("bt")), btU: [10, 12].includes(Number(a.bounce_target_usd)) ? Number(a.bounce_target_usd) : GRID_SW.btU, btT: (pick(a.bounce_target_tides, ["4", "all"] as const, GRID_SW.btT) === "all" ? "all" : "4") as "4" | "all", btL: oo(a.switch_bounce_lock, dd("btL")), rt: oo(a.switch_reclaim_target, dd("rt")), rtU: [16, 20].includes(Number(a.reclaim_target_usd)) ? Number(a.reclaim_target_usd) : GRID_SW.rtU, rtL: [7, 9].includes(Number(a.reclaim_target_step)) ? Number(a.reclaim_target_step) : GRID_SW.rtL,
    wsw: oo(a.switch_w_against_daily, dd("wsw")), na11: oo(a.switch_na11, dd("na11")),
    nyl: oo(a.switch_ny_lock, dd("nyl")), nylD: (() => { const v = Number(a.ny_lock_day_line), w = [5000, 6000, 8000].includes(v) ? v * 10 : v; return [50000, 60000, 80000].includes(w) ? w : GRID_SW.nylD; })(), nylK: [1.5, 1.25, 1].includes(Number(a.ny_lock_atr)) ? Number(a.ny_lock_atr) : GRID_SW.nylK,
    // 23 Dec notes 3 / 5: off / paper / on, the page's opening setting by default (GRID_SW)
    ...(() => { const m3 = (v: unknown, on: boolean, p: boolean) => pick(v, ["off", "paper", "on"] as const, on ? "on" : p ? "paper" : "off"), md3 = m3(a.switch_move_day, nowG.md, GRID_SW.mdP), gm3 = m3(a.switch_good_morning, nowG.gm, GRID_SW.gmP);
      const n3 = (v: unknown, ok: number[], d: number) => (ok.includes(Number(v)) ? Number(v) : d);
      return { md: md3 === "on", mdP: md3 !== "off", mdLn: n3(a.move_day_line, [0.1, 0.2, 0.3], GRID_SW.mdLn), mdU: n3(a.move_day_target, [20, 25, 28, 30], GRID_SW.mdU), mdS: n3(a.move_day_step, [7, 9, 11, 12], GRID_SW.mdS),
        mdE: n3(Number(a.move_day_entries_before_pkt) * 60 - 300, [660, 780, 900], GRID_SW.mdE), gm: gm3 === "on", gmP: gm3 !== "off", gmU: n3(a.good_morning_target, [20, 25, 30], GRID_SW.gmU), gmS: n3(a.good_morning_step, [7, 9, 11], GRID_SW.gmS) }; })(),
    // 24 Dec (team, message 1): Quiet Tide off / paper / on; Second chance paper / off with its lot and Side stop settings
    ...(() => { const q3 = pick(a.switch_quiet_tide, ["off", "paper", "on"] as const, nowG.qt ? "on" : GRID_SW.qtP ? "paper" : "off"), s2 = pick(a.switch_second_chance, ["off", "paper", "on"] as const, GRID_SW.sch ? "on" : GRID_SW.schP ? "paper" : "off");
      return { qt: q3 === "on", qtP: q3 !== "off", sch: s2 === "on", schP: s2 !== "off", schH: pick(a.second_chance_lot, ["full", "half"] as const, GRID_SW.schH ? "half" : "full") === "half", schO: pick(a.second_chance_side_stop, ["ignored", "obeyed"] as const, GRID_SW.schO ? "obeyed" : "ignored") === "obeyed" }; })(),
    rtc: oo(a.switch_rebound_two_close, dd("rtc")), rtcN: [1, 2, 3].includes(Number(a.rebound_two_close_closes)) ? Number(a.rebound_two_close_closes) : GRID_SW.rtcN, rtcE: [1.5, 2].includes(Number(a.rebound_two_close_emergency)) ? Number(a.rebound_two_close_emergency) : GRID_SW.rtcE };
  // 30 Dec: whole cards or parts of the short board another way (hold a quarter: its own argument)
  const { quarter, ...cards } = setOfText("grid", a.cards, swl, quarterSw()), F = { ...f, ...cards } as typeof f; if (quarter !== undefined && a.hold_quarter == null) a.hold_quarter = quarter ? "page" : "off";
  return { f: { ...F, tl: asBooked(a) ? bookedTl("grid", swl, F, GRID_SW) : null }, strat, demo };
}

// a yes / no argument: true, also when a client sends it as text
const asked = (v: unknown) => v === true || /^(true|yes|on|1)$/i.test(String(v ?? "").trim());
const qDay = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}(:\d{2})?/.test(v.trim()) ? v.trim().slice(0, 16) : "");
// 2 Jan 2027: the Room rule of an account: its settings, the room now, the trades it made smaller or did not place (newest first)
function roomRuleJson(L: AcctOut | null, S: RoomSet) {
  const R = L ? roomRows(L) : [], m2 = (v: number) => Math.round(v * 100) / 100;
  return { settings: { stop_line_at_least: S.floor, stop_line_pct_under_highest_closed_balance: S.pct * 100, full_lots_from_room_pct: S.full, power: S.pow, limit_keeps_free_pct: S.keep, ...(S.small ? { lot_under_001_placed_with_001_over_room_pct: S.small, else_one_trade_after_trading_days: S.idle } : {}) }, room_now: L?.room ? roomJson(L.room) : null,
    smaller_lots: R.filter((r) => !r.why).length, not_placed: R.filter((r) => r.why).length, trades: R.slice(0, 200).map((r) => ({ key: r.key, entry_utc: new Date(r.s0 * 60000).toISOString(), side: r.dir === 1 ? "buy" : "sell", room_pct: m2(r.room), room_usd: m2(r.usd), factor: Math.round(r.f * 1e4) / 1e4, lot_before: r.was, lot: r.why ? 0 : r.lot,
      open_trades_at_stops_usd: m2(r.open), this_trade_at_stop_usd: m2(r.own), limit_usd: m2(r.limit), ...(r.why ? { not_placed: r.why } : {}) })) };
}
async function goldenTool(pub: Db, a: Record<string, unknown>) {
  const { f: f0, strat, demo } = goldenFilter(a), f: typeof f0 & { qz?: QZ | null } = f0;
  const data = await toolData(pub, a);
  if (data.error) throw new Error(data.error);
  // 28 Dec note, part 2 (hold a quarter): the position of the page's switch, or off when asked (hold_quarter: "off")
  if (!demo && pick(a.hold_quarter, ["page", "off"] as const, "page") === "page") f.qz = qzOf(data);
  const g0 = computeGolden(data, f);
  // 24 Dec (compounding option): lots = fixed / ladder / weekly - every figure at that line of the account card (the card itself
  // keeps the page lots)
  const lm = demo ? null : lotsArg(a.lots), plan = lm ? lotPlan(gridPlan(g0, data), GRID_SPEC, lm, data.four, `${lm}|mcp|${Date.now()}`, true) : null;
  const g = plan ? computeGolden(data, { ...f, lp: plan }) : g0;
  // 18 Dec (open trades window): today's 1-minute candles, for the open P/L at the last close
  const live = await liveToday(pub);
  const bk = g.book(g.all, live);
  const bs = (x: typeof bk.lots, d = 0) => { const q = (v: number) => (d ? Math.round(v * 100) / 100 : Math.round(v)); return { total: q(x.t), buy: q(x.buy), sell: q(x.sell), by_play: Object.fromEntries(GOLDEN_PLAYS.map((p, i) => [p, q(x.play[i])])) }; };
  const openNow = { trades: bk.n, by_play: Object.fromEntries(GOLDEN_PLAYS.map((p, i) => [p, bk.byPlay[i]])),
    note: "18 Dec open trades window: the trades taken with the rules that are open until their Golden Map exit (24 Dec: no result from the script yet, or closed by the script while the Golden Map exit - second close, Bounce / Reclaim target, two-close stop - still runs: golden_map_still_running; before 24 Dec the script's close), at the lot used (lot_final), after the $17 cost; price = the last 1-minute close; risk = (stop - entry) x lot x 100 - $17 x lot; risk_at_least = with the M5-close stops of Rebound / Reclaim M1-M6 at entry -/+ $10 (their row stop is the zone stop; an M5 close can end beyond the stop, so 'at least'); at_first_targets = every trade at its first target, one already past it at the price now",
    banked_note: "18 Dec 22:07 item 1: past the first target, the part out there (Golden Map exit Run / Split 1/2, Guard 30 %) is banked; open_pl = the rest at the price now, after the $17 cost of the whole lot; banked + open_pl = the trades now. lots = the lots still open; lots_whole = with the part banked",
    banked: bs(bk.banked, 2), banked_trades: bk.rows.filter((b) => b.f > 0).length, lots_whole: Math.round(bk.lotsAll.t * 100) / 100,
    lots: Math.round(bk.lots.t * 100) / 100, lots_buy: Math.round(bk.lots.buy * 100) / 100, lots_sell: Math.round(bk.lots.sell * 100) / 100, lots_net_sell_minus_buy: Math.round((bk.lots.sell - bk.lots.buy) * 100) / 100,
    lots_by_play: Object.fromEntries(GOLDEN_PLAYS.map((p, i) => [p, Math.round(bk.lots.play[i] * 100) / 100])),
    price: bk.px, price_utc: bk.pxT || null, open_pl: bs(bk.pl), risk_at_row_stops: bs(bk.risk), risk_at_least: bs(bk.riskMin), m5_close_stops: bk.m5n, without_stop_price: bk.noStop, at_first_targets: bs(bk.tgt), first_target_hit: bk.hitN,
    trades_list: bk.rows.map((b) => ({ ...(b.q ? { quarter_kept_past_first_target: true, lot_of_the_whole_trade: b.whole ?? b.lot } : {}), strategy: GOLDEN_PLAYS[b.r.play], chart: gTf(b.r.tf), side: b.r.side, entry_utc: b.r.rl?.t0 ?? null, entry: b.e, stop: b.stop, stop_m5_at_10: b.m5 ? b.stopMin : null, lot_base: b.base, lot_final: b.lot,
      lot_still_open: Math.round(b.openLot * 100) / 100, banked: Math.round(b.banked * 100) / 100, banked_part: b.f || null, golden_map_still_running: !!b.r.mo,
      open_pl: b.pl == null ? null : Math.round(b.pl * 100) / 100, open_before_cost: b.plGross == null ? null : Math.round(b.plGross * 100) / 100, cost: -Math.round(COST * b.lot * 100) / 100,
      trade_now: b.pl == null ? null : Math.round((b.banked + b.pl) * 100) / 100, first_target: b.t1, first_target_hit: b.hit, first_target_hit_utc: b.hitT || null, at_first_target: b.tgt == null ? null : Math.round(b.tgt * 100) / 100 })),
    open_pl_today_by_minute_utc: bk.line.map(([t, v, bp, sp, bn, sn, bl, sl]) => [new Date(t).toISOString().slice(11, 16), Math.round(v), { buy: { trades: bn, lots: bl, pl: Math.round(bp) }, sell: { trades: sn, lots: sl, pl: Math.round(sp) } }]) };
  const cards = GOLDEN_PLAYS.map((p, i) => {
    const r = g.ruleStat(g.scriptRows(i)), d = g.statOf(g.demoRows(i));
    return { strategy: p, script_with_rules: { trades: r.n, wins: r.wins, be: r.be, losses: r.losses, win_rate_pct: r.n ? Math.round((r.wins / r.n) * 100) : null, usd: r.usd, after_cost: r.cost, not_taken: r.notTaken,
      strike: r.hasTargets ? r.strike : null, split: r.hasTargets ? r.split : null, guard: r.gN ? { trades: r.gN, guard: r.guard, run_same_trades: r.gRun } : null, guard_all_trades: r.gaN ? { note: "17 Dec: the Guard on every taken trade (script on Bounce M1-M6, else worked out on 1-minute candles with the same rules); guard above = Bounce M1-M6 only (script)", trades: r.gaN, trades_without_guard: r.gaMiss, guard_0_1_lot: r2(r.gaUsd), guard_lot_used_after_cost: r2(r.gaLotCost), run_same_trades_0_1_lot: r2(r.gaRun), as_traded: { trades: r.gaRawN, guard_0_1_lot: r2(r.gaRaw) } } : null, at_lot_used: r.lotUsd, at_lot_used_after_cost: r.lotCost },
      script_without_rules: { trades: r.rawN, usd: r.rawUsd, after_cost: r.rawCost }, demo_account: { trades: d.closed, open: d.open, wins: d.wins, usd: d.usd } };
  });
  const cell = (c: Record<string, unknown>) => ({ trades: c.closed ?? c.n, wins: c.wins, usd: c.usd, skipped: c.skipped });
  const rowsN = rowsWanted(a.rows);
  // 17 Dec (B5) lighter answers: fields / compact / changed_since (rows only; the summary is the same)
  const want = typeof a.fields === "string" && a.fields.trim() ? new Set(["key", ...a.fields.split(",").map((x) => x.trim()).filter(Boolean)]) : null;
  const compact = a.compact === true || String(a.compact ?? "").toLowerCase() === "true";
  const LONG = ["label", "exit", "golden_map_exit_note", "daily_trend"];
  const since = typeof a.changed_since === "string" && Number.isFinite(Date.parse(a.changed_since)) ? Date.parse(a.changed_since) : null;
  const cut = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => (!want || want.has(k)) && !(compact && LONG.includes(k))));
  const changed = (r: GRow) => { if (since == null) return true; const ex = exitOf(r).exit_utc;
    if (!ex && r.res === "open") return true;
    return [r.rl?.t0, r.t, ex, r.mx?.t].some((v) => typeof v === "string" && Date.parse(v) >= since); };
  const rowsSel = since == null ? g.shown : g.shown.filter(changed);
  // 23 Dec (base lot note): the equity of the period at the base lot 0.1, worked out once (beside the totals, the 100,000 account)
  const geqAll = demo ? null : gridEquity(g.shown, g.lotOf, data.four);
  return {
    page: "Golden Grid (/golden-demos, formerly Golden Gate Updated)", lots_line: lotsJson(plan),
    // 23 Dec (base lot note): every lot and dollar figure of this answer is at the base lot 0.1 (the lot by the rules x 0.1, rounded down to 0.01, at least 0.01); the "_0_1_lot" figures = every trade at a flat 0.1; before 23 Dec the base was 1
    base_lot: GRID_BASE_LOT, base_lot_note: "the lot of a trade = its lot by the rules x 0.1, rounded down to 0.01 (at least 0.01); one-lot figures are at a flat 0.1 lot; the lock lines are divided by ten (New York lock day line 6,000, old N1 10,000, Give-back 3,000) and read the day before that rounding, so they stop the same trades; gold-price distances do not change", filters: { strategy: strat < 0 ? "all four" : GOLDEN_PLAYS[strat], source: demo ? "demo account (EA)" : "script (TradingView)", time: g.dayLabel, charts: f.tf.length ? f.tf.map(gTf) : "all", session: f.session, side: f.side, result: f.res, golden_flow_v1: f.v1 ? "on" : "off", new_switches: f.sw ? "on" : "off", zone_lot: f.zl ? "on" : "off", c1_trend_day: f.c1 ? "on" : "off", switch_reclaim_h1h4: f.s1 ? "on" : "off", switch_aligned: f.s2 ? "on" : "off", switch_pause: f.s3 ? "on" : "off", switch_rebound_0100: f.s4 ? "on" : "off", switch_fed_day: f.s5a ? "on" : "off", switch_day_after_fed: f.s5b ? "on" : "off", switch_tide0_reclaim: f.s6a ? "on" : "off", switch_tide4_lot: f.s6b ? "on" : "off", switch_tide0_against: f.s6c ? "on" : "off", switch_tide4_release: f.t4r ? "on" : "off", switch_v1_shanghai: f.v1s ? "on" : "off", switch_n1_ny_lock: f.n1 ? "on" : "off", switch_q1_quiet_strike: f.q1 ? "on" : "off", switch_double_turn: f.dtp ? "on" : "off", double_turn_candles: f.dtN, double_turn_length: f.dtm === "4h" ? "4_hours" : "until_clear", switch_give_back: f.gbl ? "on" : "off", switch_bull_bear_asia: f.bba ? "on" : "off", switch_ny_first_hour_release: f.nyr ? "on" : "off", switch_rebound_3zone: f.a1s ? "on" : "off", switch_bounce_24h: f.b24 ? "on" : "off", switch_d2_rebuilt: f.d2 ? "on" : "off", switch_q1a: f.qa ? "on" : "off", switch_q1a_tide4: f.qa4 ? "on" : "off", switch_q1b: f.qb ? "on" : "off", switch_q1c: f.qc ? "on" : "off", switch_q1d: f.qd ? "on" : "off", switch_q1e: f.qe ? "on" : "off", switch_second_close: f.sc ? "on" : "off", second_close_scope: f.scT === "ball" ? "bounces_all_tides" : f.scT === "t4" ? "tide4" : "item1", second_close_closes: f.scN, switch_second_close_15: f.sc15 ? "on" : "off", switch_second_close_further: f.scF ? "on" : "off", switch_bounce_target: f.bt ? "on" : "off", bounce_target_usd: f.btU, bounce_target_tides: f.btT, switch_bounce_lock: f.btL ? "on" : "off", switch_w_against_daily: f.wsw ? "on" : "off", switch_na11: f.na11 ? "on" : "off" },
    // 18 Dec (E1): the switch board as the page groups it - gate, three families (dot / event / lot), the exit switch under the Golden Map
    switch_board: demo ? null : (() => { const F = f as unknown as Record<string, unknown>, on = (k: string) => (F[k] === true ? "on" : "off");
      const fam = (l: [string, string][]) => Object.fromEntries(l.map(([k, n]) => [n, on(k)]));
      return { gate: fam([["v1", "Golden Flow V1 (Reclaim)"], ["sw", "New switches B / C / D / E"], ["s1", "1 · No Reclaim H1-H4"], ["nyr", "NY first hour release"]]),
        a_dot_switches: { ...fam([["dtp", "Double turn pause"], ["s3", "3 · Pause after a stalled move"], ["s6a", "6a · No Reclaim at tide 0"], ["s6c", "6c · 6a only when the day ran 2 ATR against"], ["t4r", "Tide 4 release"], ["c1", "C1 trend day (Reclaim M1-M6)"], ["bba", "Bull→Bear Asia only"], ["q1", "Q1 Quiet day holds Strike"]]), double_turn_candles: F.dtN, double_turn_length: F.dtm === "4h" ? "4 hours" : "until clear" },
        b_event_switches: fam([["s5a", "5a · Fed day New York"], ["s5b", "5b · Day after Fed"], ["s4", "4 · No Rebound 06:00 PKT"], ["v1s", "V1 Shanghai volume"], ["n1", "Old N1 lock (10k)"], ["gbl", "Give-back lock"], ["ss", "Side stop"]]),
        c_lot_switches: fam([["s2", "2 · Lot x1.3 aligned"], ["s6b", "6b · Tide 4 lot x1.13"], ["zl", "Reclaim lot by zone size"], ["b24", "Bounce with the 24-hour move (on trial)"], ["hl", "Hour lots"]]),
        golden_map_exit_switch: fam([["a1s", "Rebound 3-zone target"], ["sc", "Second close"], ["sc15", "Second close · the $15 line"], ["scF", "Second close · further against"], ["bt", "Bounce target at tide 4"], ["btL", "Bounce target · the $7 lock"]]),
        second_close_settings: { scope: F.scT === "ball" ? "bounces_all_tides" : F.scT === "t4" ? "tide4" : "item1", closes: F.scN }, bounce_target_settings: { usd: F.btU, tides: F.btT }, reclaim_target_settings: { usd: F.rtU, step_to_entry: F.rtL },
        quiet_day_lines: fam([["qa", "Q1a · Reclaim Run to Strike"], ["qa4", "Q1a at tide 4"], ["qb", "Q1b · Break Run to Strike"], ["qc", "Q1c · Reclaim M20 / M30 Run to Strike"], ["qd", "Q1d · Reclaim Strike to Run at tide 4"], ["qe", "Q1e · Weak H1 ADX, day against"]]),
        gate_22_dec: fam([["wsw", "W · No Reclaim against the daily trend 05:45-06:15 PKT"], ["na11", "NA 11 · No new trade at tide 4 while the side is $11 against"], ["nyl", "New York lock"]]),
        new_york_lock_settings: { day_line: Number(F.nylD) * GRID_BASE_LOT, atr: F.nylK }, rebound_two_close: { on: on("rtc"), closes: F.rtcN, emergency: F.rtcE },
        move_day_targets: { mode: F.md ? "on" : F.mdP ? "paper" : "off", line: F.mdLn, target: F.mdU, step: F.mdS, entries_before_pkt: `${(Number(F.mdE) || 780) / 60 + 5}:00` },
        good_morning_bounces: { mode: F.gm ? "on" : F.gmP ? "paper" : "off", target: F.gmU, step: F.gmS },
        quiet_tide: { mode: F.qt ? "on" : F.qtP ? "paper" : "off" }, second_chance: { mode: F.sch ? "on" : F.schP ? "paper" : "off", lot: F.schH ? "half" : "full", side_stop: F.schO ? "obeyed" : "ignored" },
        switch_log_utc: switchLog(switchChanges()),
        // 18 Dec reply: the go-live time of each switch on trial (UTC); rows of that trading day before it are paper for it
        live_since_utc: { "Double turn pause": SWITCH_LIVE.dtp, "Bull→Bear Asia only": SWITCH_LIVE.bba, "NY first hour release": SWITCH_LIVE.nyr, "Rebound 3-zone target": SWITCH_LIVE.a1s, "Bounce with the 24-hour move (on trial)": SWITCH_LIVE.b24 } }; })(),
    calculated_at: new Date().toISOString(),
    note: "Script numbers = 0.1 lot (demo account: 1 lot), runner exit, 'with the rules' = what the demo script takes with every rule on (the page's main figure); cost $17 a lot: 1.70 a trade at 0.1 lot (after cost = before cost - trades x 17 x the lot). Cards follow the time / chart / session / side filters.",
    cards,
    totals: demo ? g.st : { trades: g.stR.n, wins: g.stR.wins, be: g.stR.be, losses: g.stR.losses, open_now: openNow, not_traded: g.stR.notTaken, skipped: { basis: "trades the gate / rules / switches skipped; Golden Map result if taken, 0.1 lot, after the $17 cost", trades: g.stR.skipN, would_have_won: { trades: g.stR.skWonN, usd: r2(g.stR.skWon) }, would_have_lost: { trades: g.stR.skLostN, usd: r2(g.stR.skLost) }, difference_usd: r2(g.stR.skWon + g.stR.skLost), no_result_yet: { trades: g.stR.skipN - g.stR.skMapN, paper_still_open_today: g.stR.skOpenN, no_result_by_reason: Object.fromEntries(g.stR.skNoRes) }, missed_not_a_skip: g.stR.missN }, usd: g.stR.usd, after_cost: g.stR.cost, without_rules: { trades: g.stR.rawN, usd: g.stR.rawUsd, after_cost: g.stR.rawCost } },
    by_chart: g.tfTable.rows.map((x) => ({ chart: gTf(x.tf), ...Object.fromEntries(g.tfTable.ps.map((p, k) => [GOLDEN_PLAYS[p], cell(x.cells[k] as unknown as Record<string, unknown>)])) })),
    by_chart_total: Object.fromEntries(g.tfTable.ps.map((p, k) => [GOLDEN_PLAYS[p], cell(g.tfTable.total[k] as unknown as Record<string, unknown>)])),
    rules_basis: "usd = the play's own exit (Run), 0.1 lot; golden_map_usd = the same rows with the Golden Map result (Run where the row has no Golden Map value), 0.1 lot",
    rules: demo ? [] : g.rulesTable.map((r) => ({ rule: r.rule, this_week: { week_of: g.thisWeek, trades: r.wkN, usd: r.wkUsd, golden_map_usd: r.wkMap }, all_time: { trades: r.n, usd: r.usd, golden_map_usd: r.map } })),
    // DEMO V1 addendum: Reclaims taken, Golden Map after $17 cost, zone-size lot minus lot used
    c1_trend_day: g.c1On && g.c1Stat ? { note: "Reclaims taken whose Golden Map exit C1 changed from Strike to Run; difference = Run minus Strike, 0.1 lot", this_week: { week_of: g.thisWeek, trades: g.c1Stat.wkN, won: g.c1Stat.wkWon, difference_usd: r2(g.c1Stat.wkDiff) }, all_time: { trades: g.c1Stat.n, won: g.c1Stat.won, difference_usd: r2(g.c1Stat.diff), run_usd: r2(g.c1Stat.run), strike_usd: r2(g.c1Stat.strike) } } : null,
    reclaim_lot_by_zone_size: g.zlOn && g.zlStat ? { this_week: { week_of: g.thisWeek, trades: g.zlStat.wkN, difference_usd: r2(g.zlStat.wkDiff) }, all_time: { trades: g.zlStat.n, difference_usd: r2(g.zlStat.diff), at_zone_size_lot: r2(g.zlStat.zone), at_lot_used: r2(g.zlStat.used) } } : null,
    // 17 Dec four switches by trading week: switches 1 / 3 / 4 = trades skipped and what skipping them made (minus their Golden Map
    // result after cost at the lot they would have had); switch 2 = aligned trades at x1.3 and what the extra lot made. Off = paper.
    // 22 Dec (decided) New York lock: every trading day with and without it, the other ATR settings on paper, and its log
    new_york_lock: demo ? null : { note: "Golden Map, lot used, after cost; without = the lock off, with = the lock at the chosen ATR; paper = beside it, each ATR setting worked out from the same trades without the lock; log = every trade it stopped (or would stop when off): entry time UTC, side, the day's closed Golden Map at the last closed minute, the distance from the low (sell) / high (buy) since 07:00 New York and in H1 ATR, the side's open result then", on: g.nyLock.on, day_line: g.nyLock.line, atr: g.nyLock.k, total: g.nyLock.total, days: g.nyLock.rows,
      log: g.nyLock.log.map((x) => ({ entry_utc: x.t, strategy: GOLDEN_PLAYS[x.play], chart: gTf(x.tf), side: x.side, stopped: x.on, day_closed_usd: x.day, distance_usd: x.dist, h1_atr: x.atr, distance_atr: x.distAtr, side_open_usd: x.open, side_open_trades: x.n, trade_result_usd: x.result, key: x.key })) },
    // 22 Dec note 1 Rebound two-close stop: every day with the old exit beside it, and each trade it changed
    // 23 Dec notes 3 / 5: each trading day's 09:00 PKT reading, the day with and without, and each trade changed (paper: would change)
    ...(() => { if (demo) return { move_day_targets: null, good_morning_bounces: null };
      const one = (S: typeof g.moveDay, note: string) => ({ note, mode: S.on ? "on" : S.paper ? "paper" : "off", total: S.total, days: S.rows.map((x) => ({ day: x.day, trades: x.n, with: x.with, without: x.old, reading_0900_pkt: x.md ?? x.gm })),
        trades: S.list.map((x) => ({ entry_utc: x.entryT, play: GOLDEN_PLAYS[x.play], chart: gTf(x.tf), side: x.side, lot: x.lot, traded: x.on, old_1_lot: x.v0, old_exit_utc: x.t0, old_how: x.why0, new_1_lot: x.v, new_exit_utc: x.t, new_exit_price: x.px, new_how: x.why, change_at_lot_usd: x.dUsd })) });
      return { move_day_targets: one(g.moveDay, "23 Dec note 3: Golden Map, lot used, after cost; with = the trades on a move day with the $25 target and the step at $9, without = as booked; a trade under Good-morning Bounces too is shown here"),
        good_morning_bounces: one(g.goodMorning, "23 Dec note 5: Golden Map, lot used, after cost; with = tide-4 Bounces on a good morning with the $25 target and the step at $9 (in place of $12 / $7), without = as booked") }; })(),
    // 24 Dec (team, message 1): Quiet Tide and Second chance (Golden Map, lot used, after cost) and the four paper lines
    ...(() => { if (demo) return { quiet_tide: null, second_chance: null };
      const Q = g.qtSc, scR = (x: (typeof Q.sc.rows)[number]) => ({ row: "Second chance", first_trade_key: x.key, strategy: GOLDEN_PLAYS[x.play], chart: gTf(x.tf), side: x.side, lot: x.lot, first_lot: x.lot1,
        first_entry_utc: x.t1st, first_exit_utc: x.exit1, first_result_usd: x.v1, entry_utc: x.t, entry_price: x.entry, stop: x.stop, first_target: x.target, half_out_utc: x.t1 || null, exit_utc: x.exitT, exit_price: x.exitPx, exit_how: x.why, result_usd: x.v, trading_day: x.day });
      return {
        quiet_tide: { note: "24 Dec (team, message 1): H1 ADX of the row under 20, tide 0 or 1, a taken trade of the other side open (entered in an earlier minute, Golden Map exit later than the entry minute) = not taken; checked just before the Side stop. with = Quiet Tide on (the Side stop worked out again), without = the page as set",
          mode: Q.qt.on ? "on" : Q.qt.paper ? "paper" : "off", not_taken: Q.qt.out.length, taken_in_their_place: Q.qt.add.length, not_taken_usd: Q.qt.usdOut, taken_in_their_place_usd: Q.qt.usdAdd, total: Q.qt.total, days: Q.qt.days, weeks: Q.qt.weeks,
          trades: [...Q.qt.out, ...Q.qt.add].map((x) => ({ entry_utc: x.t, strategy: GOLDEN_PLAYS[x.play], chart: gTf(x.tf), side: x.side, h1_adx_dot: x.adx, tide: x.tide, lot: x.lot, result_usd: x.usd, why: x.how, key: x.key })) },
        second_chance: { note: "24 Dec (team, message 1), off (nothing booked): the second entries on the page's own trades at the chosen lot and Side stop setting; with = the page plus them",
          mode: Q.sc.paper ? "paper" : "off", lot: Q.sc.half ? "half" : "full", side_stop: Q.sc.obey ? "obeyed" : "ignored", second_entries: Q.sc.rows.length, together_usd: Q.sc.usd, total: Q.sc.total, days: Q.sc.days, weeks: Q.sc.weeks, rows: Q.sc.rows.map(scR),
          paper_lines: { note: "beside the page's own total; with both, Quiet Tide first and the second entries on the trades it leaves", page: Q.base, lines: Q.lines.map((L) => ({ line: L.name, trades: L.n, total_usd: L.usd, second_entries: L.sc, second_entries_usd: L.scUsd, days: L.days })) } } }; })(),
    rebound_two_close: demo ? null : { note: "Golden Map, lot used, after cost; old = the zone stop on touch; changed = new exit at the lot minus the old one; trades whose old exit the 1-minute replay does not give are kept (not_replayed)", on: g.rbTwo.on, closes: g.rbTwo.closes, emergency: g.rbTwo.em, total: g.rbTwo.total, not_replayed: g.rbTwo.nr, days: g.rbTwo.rows,
      trades: g.rbTwo.list.map((x) => ({ entry_utc: x.entryT, chart: gTf(x.tf), side: x.side, three_zone: x.k3, lot: x.lot, old_1_lot: x.v0, old_exit_utc: x.t0, old_exit_price: x.px0, old_how: x.why0, new_1_lot: x.v, new_exit_utc: x.t, new_exit_price: x.px, new_how: x.why, change_at_lot_usd: x.dUsd, key: x.key })) },
    // 23 Dec paper lines T2 / RM / TG and the state of each trading day (paper only, no trade changes)
    paper_lines_23_dec: demo ? null : (() => { const P = g.paperLines, ag = (x: { n: number; won: number; lost: number; usd: number }) => ({ trades: x.n, won: x.won, lost: x.lost, usd: r2(x.usd) });
      return { note: "off, worked out every day, no trade changes (from six years of back-test zones; RM and TG have not met one live day). Golden Map at the lot used after $17 a lot; a trade marked by more than one line is under each, all = once; with = the period / day total, without = with minus the marked trades. State and TG light read once at the start of the trading day: daily label = EMA 20 vs EMA 50 of the trading-day closes up to the evening before; H4 = EMA 20 vs EMA 50 of the closed H4 candles (UTC 00/04/08/12/16/20); TG on = label down, H4 over, and under 60% of the taken trades of the last 3 trading days reached the first target (Strike over 0)",
        total_with: r2(P.total.usd), trades: P.total.n,
        days: P.days.map((x) => ({ day: x.day, state: x.state, label: x.lab == null ? null : x.lab > 0 ? "up" : x.lab < 0 ? "down" : "equal", h4_ema20: x.e20, h4_ema50: x.e50, tg_light: x.tg.on, first_target_last_3_days: x.tg.pct == null ? null : r2(x.tg.pct * 100), trades_last_3_days: x.tg.n, day_total: r2(x.total) })),
        lines: Object.fromEntries((["t2", "rm", "tg", "all"] as const).map((k) => { const L = P.lines[k]; return [k, { ...ag(L.total), without: r2(P.total.usd - L.total.usd),
          by_state: Object.fromEntries([...L.states].map(([st, a]) => [st, ag(a)])), by_day: [...L.days].sort((a, b) => b[0].localeCompare(a[0])).map(([d, a]) => ({ day: d, ...ag(a), day_total: r2(P.dayTotal.get(d) ?? 0) })) }]; })) }; })(),
    four_switches: demo ? null : (() => { const t = g.fourTable, f = (o: typeof t.total) => Object.fromEntries(t.lines.map((l, k) => [l, { trades: o[k].n, usd: r2(o[k].usd), ...(k >= 8 ? { won: o[k].won, lost: o[k].lost } : {}) }]));
      return { note: "trades taken with the rules that have a Golden Map result; Golden Map after $17 cost at the lot used; a trade skipped by two of switches 1-4 counts in both lines; the switch 5 lines (Fed day New York, Day after Fed) count only the trades they skip on top of switches 1-4; Tide 0 Reclaim (6a) only those on top of switches 1-5; Lot x1.13 tide 4 (6b) = the extra lot on the tide 4 trades; 6a only 2 ATR against (6c) = the tide 0 Reclaims 6a no longer skips (their result); Tide 4 release = the rows it takes (their result, won / lost); V1 Shanghai volume and N1 New York lock = the trades they skip (sign turned: + = saved); Q1 = Strike minus Run at the lot on the Reclaims that keep Strike; Double turn pause, Give-back lock and Bull→Bear Asia only = the trades they hold back (sign turned; Bull→Bear Asia only: only those no other switch holds back); NY first hour release = the rows it takes (their result); Rebound 3-zone target = its exit minus the Golden Map at the lot used, on the rows it changes; an off switch shows what it would do", on: Object.fromEntries(t.lines.map((l, k) => [l, t.on[k]])), total: f(t.total), by_week: t.weeks.map(([w, o]) => ({ week_of: w, ...f(o) })),
        not_replayed: { note: "22 Dec evening, item 5: taken trades in the period whose 1-minute replay does not give today's Golden Map result (within $1, or the same exit minute, one either way) and that the rule would change: kept as they are; each row's new_switch_acted says why", second_close: t.nr.sc, bounce_target: t.nr.bt, reclaim_target: t.nr.rt, rebound_two_close: g.rbTwo.nr, trades_counted_once: t.nr.any },
        double_turn_paper: { note: "18 Dec v2: the Double turn pause worked out for the period - the live setting, the other length with the same N, and 10 / 12 H1 candles with 4 hours: trades taken without the pause that it holds back, their Golden Map result sign turned (+ = saved, lot used, after cost), the profit, worst drawdown, worst day and losing days without them, and the double turns (UTC)", by_candles: t.dtPaper.map((p) => ({ candles: p.N, length: p.mode === "clear" ? "until clear" : "4 hours", live: p.live, trades_held_back: p.n, would_make: r2(p.usd), profit: r2(p.profit), worst_drawdown: r2(p.dd), worst_day: p.worstDay ? { day: p.worstDay.day, usd: r2(p.worstDay.usd) } : null, losing_days: p.losingDays, pause_starts_utc: p.starts })) },
        rebound_a1b_paper: { note: "18 Dec v2 A1b (data only, not traded): every taken Rebound with H4 ADX 20 or more, target 3.5 x the stop distance, stop to entry + $0.20 once price moved 2 x the distance, closed after 2 hours; usd = A1b minus the row's Golden Map at the lot used; profit / drawdown / worst day = the period with A1b in place", trades: t.a1bPaper.n, usd: r2(t.a1bPaper.usd), profit: r2(t.a1bPaper.profit), worst_drawdown: r2(t.a1bPaper.dd), worst_day: t.a1bPaper.worstDay ? { day: t.a1bPaper.worstDay.day, usd: r2(t.a1bPaper.worstDay.usd) } : null, losing_days: t.a1bPaper.losingDays } }; })(),
    // 18 Dec (B3): each week also at the lot used after cost with its worst day, a TOTAL row, "(... only)" when a period is chosen
    // 28 Dec (cost fault): after cost = before cost - trades x $17 x the base lot (0.1 now: 1.70 a trade), the same as the page
    by_week: demo ? [] : (() => { const only = f.days === "all" ? "" : ` (${g.dayLabel.toLowerCase()} only)`, lw = (s?: typeof g.stDD) => s ? { trades: s.n, lots: Math.round(s.lots * 100) / 100, profit: r2(s.profit), drawdown: s.dd.usd < 0 ? r2(s.dd.usd) : null, worst_day: s.lowDay ? { day: s.lowDay.day, usd: r2(s.lowDay.usd) } : null, losing_days: s.losingDays, trading_days: s.days } : null;
      const W = g.byDay.weeks.map(([w, o]) => ({ week_of: w + only, with_rules: { trades: o.n, usd: o.usd, after_cost: o.usd - COST * ONE_LOT * o.n }, without_rules: { trades: o.rn, usd: o.rusd, after_cost: o.rusd - COST * ONE_LOT * o.rn }, golden_map: { trades: o.mn, usd: o.map, after_cost: o.map - COST * ONE_LOT * o.mn }, golden_map_lot_used_after_cost: lw(g.ddWeeks.get(w)) }));
      const t = (k: "with_rules" | "without_rules" | "golden_map") => ({ trades: W.reduce((x, y) => x + y[k].trades, 0), usd: r2(W.reduce((x, y) => x + y[k].usd, 0)), after_cost: r2(W.reduce((x, y) => x + y[k].after_cost, 0)) });
      return W.length ? [...W, { week_of: `TOTAL${only}`, with_rules: t("with_rules"), without_rules: t("without_rules"), golden_map: t("golden_map"), golden_map_lot_used_after_cost: lw(g.ddAll) }] : W; })(),
    // 28 Dec (team note, parts 1 and 2): the page without the parts on paper (whole engine runs, on request)
    without_the_parts: demo || !asked(a.part1_paper) ? (demo ? null : "ask with part1_paper: true (up to three more engine runs, some seconds)") : (() => {
      const R = partsKeys(data, f).map((k) => partsRow(data, f, k)), P = R[0], NAME = { page: "page", no2: "without_part_2_no_quarter", no1: "without_part_1_targets_25_and_9", none: "without_parts_1_and_2" };
      if (R.length < 2) return "no part is on in this request (Move-day targets 28 and 12, or the quarter)";
      const by = (k: "weeks" | "days") => [...new Set(R.flatMap((x) => x[k].map(([d]) => d)))].sort().map((d) => ({ [k === "weeks" ? "week_of" : "trading_day"]: d, ...Object.fromEntries(R.map((x) => [NAME[x.k], r2(new Map(x[k]).get(d) ?? 0)])) }));
      return { note: "Golden Map, lot used, after cost, the period and switches of the request; every line is the whole page worked out again with that part off, its skips too. Part 1 = Move-day targets 28 and 12 (on from the open of Mon 28 Dec; before 25 and 9), part 2 = hold a quarter (hold_quarter in this answer)",
        lines: R.map((x) => ({ line: NAME[x.k], total: r2(x.total), trades: x.n, losing_days: x.losing, lowest_day: x.low ? { day: x.low.day, usd: r2(x.low.usd) } : null, ...(x.k === "page" ? {} : { the_parts_make: r2(P.total - x.total), trades_that_differ: partsChanged(P, x) }) })), by_week: by("weeks"), by_trading_day: by("days") }; })(),
    // the switch itself: today, what comes next, and what it did in this period
    hold_quarter: demo ? null : (() => { const l = data.qsw?.grid ?? [], day = tradingDayOf(Date.now()), now = setOf(l, day), next = nextSet(l, day), Q = g.shown.filter((r) => r.rl?.inR && r.q);
      return { today: posText(now), ...(next ? { from_trading_day: next.from, then: posText(next) } : {}), in_these_figures: f.qz ? "yes, on the whole record (as every switch of the page)" : "no", changes: l,
        quarters: Q.length, still_held: Q.filter((r) => r.q!.why === "open").length, left_at_the_entry: Q.filter((r) => r.q!.why === "entry").length, closed_by_day_guard: Q.filter((r) => r.q!.why === "guard").length, day_guard: (g.quarter?.guards ?? []).map((x) => ({ day: x.day, utc: new Date(x.m * 60000).toISOString(), price: x.px, quarters: x.n, lots: r2(x.lots) })),
        now: g.quarter?.now ? { trading_day: g.quarter.now.day, day_in_plus: g.quarter.now.plus, day_guard_fired: g.quarter.now.off, a_first_target_now_would_keep_a_quarter: g.quarter.now.keep } : null,
        note: "at the first target of a taken Bounce, Break or Reclaim a quarter of the lot stays, stop at the entry from the next minute; it is one trade with the rest, its money counts on the trading day it closes; the Side stop counts quarters only on the days the switch was on; Golden Harvest and Golden Signals have it off" }; })(),
    // 28 Dec (team note, parts 2 and 3): every form on paper, on request
    hold_a_quarter: demo || !asked(a.quarter_paper) ? (demo ? null : "every form: ask with quarter_paper: true (a few seconds)") : (() => {
      const x = f.days === "all" && !f.qz ? g0 : computeGolden(data, { ...f, days: "all", dFrom: "", dTo: "", qz: null }), P = qInPeriod(gridAcctTrades(x.shown, x.lotPre, x.lotLc, x.fdF));
      return quarterJson({ P, T: sizeTrades(P, 1, 0, "none").T, line: (p) => acctLine(p, GRID_SPEC, "ladder", data.four) }, data.four, data.d1, boOpens(data), Q_FORMS, qDay(a.quarter_entry), "see hold_quarter in this answer"); })(),
    by_new_york_day: demo ? [] : g.byDay.days.slice(0, 60).map(([d, o]) => ({ day: d, with_rules: { trades: o.n, usd: o.usd }, without_rules: { trades: o.rn, usd: o.rusd }, golden_map: { trades: o.mn, usd: o.map, after_cost: o.map - COST * ONE_LOT * o.mn } })),
    // 15 Dec: the Golden Map card (follows every filter, the result filter included)
    // 17 Dec item 8: worst drawdown (trades in the order they closed on the Golden Map), worst day, losing days, ratio
    // 24 Dec (account option note): the $100,000 account card, Fixed / Ladder / Weekly from the period start (in place of the
    // weekly compounding view)
    account_lines: demo ? null : acctLinesJson(gridAcct(g0, data), GRID_SPEC, data.four),
    // 2 Jan 2027 (files 3 and 5): the cards of the $100,000 account, on its Ladder line and on the demo account only
    account_cards: demo ? null : (() => { const L = acctLine(gridAcct(g0, data), GRID_SPEC, "ladder", data.four), n = (k: LotKey) => L.T.filter((t) => t.ls?.f[k] != null).length;
      return { on: Object.fromEntries(GRID_ACCT_SW.map((k) => [k === "omd" ? "One more day for strong trades" : k === "room" ? "Room rule" : k === "bsz" ? "Bounce limit and size" : LOT_NAME[k], !!f[k]])), acts_on: "the Ladder line of the account card (lots: ladder) and the demo account; not the page lots",
        lot_cards: { limits_by_balance: GRID_LIMITS.map(([b, x]) => ({ balance_from: b, lots: x })), trades_read: Object.fromEntries(LOT_KEYS.map((k) => [LOT_NAME[k], n(k)])) },
        one_more_day: omdJson(L.T, data.d1, !!f.omd, cardDay(Date.now())), room_rule: roomRuleJson(L, ROOM_GRID), bounce_limit: { page_lot_of_a_bounce_at_most: ROOM_GRID.cap, size: f.room && f.bsz ? ROOM_GRID.sizeB : 1, bounces_over_the_limit: L.T.filter((t) => t.bc != null && t.lot > t.bc + 1e-9).length, bounces: L.T.filter((t) => t.play === 0).length } }; })(),
    // 2 Jan 2027: the lot card "Fourth day": the late side now and the trades it changed
    fourth_day: demo ? null : fdJson(plan ? plan.line.T : atPageLots(gridPlanTrades(g0.shown, g0.lotPre, g0.lotLc, g0.fdF)), data.d1, g.day4On),
    // 28 Dec setup (2B d): the five Afternoon readings of the last 10 trading days (13:00 PKT), newest first
    afternoon_readings: demo ? null : (() => { const days = [...new Set(g.all.filter((r) => r.rl?.inR).map((r) => tradingDayOf(Date.parse(r.rl!.t0))))].sort().reverse().slice(0, 10);
      const nm = ["vs_0500_pkt", "vs_h1_ema200", "vs_daily_ema20", "vs_1440_minute_middle", "taken_trades_0500_1259_pkt"], w = (v: number) => (v > 0 ? "buy" : v < 0 ? "sell" : "nothing");
      return { switch_on: g.afOn, rule: "from 13:00 PKT to the day's end x1.5 when all five point to the trade's side, else x0.75", days: days.map((d) => { const x = g.afDayOf(d);
        return { day: d, read_at_utc: x.at, price: x.px, ...Object.fromEntries(nm.map((k, i) => [k, w(x.r[i])])), levels: { close_0500_pkt: x.vals[0], h1_ema200: x.vals[1], daily_ema20: x.vals[2], middle_1440: x.vals[3] }, buys: x.buys, sells: x.sells, all_five: x.dir === 0 ? "no" : w(x.dir) }; }) }; })(),
    drawdown: demo ? null : (() => { const dd = (s: typeof g.stDD) => ({ trades: s.n, profit_lot_used: r2(s.profit), profit_0_1_lot: r2(s.profit1), worst_drawdown_lot_used: { usd: r2(s.dd.usd), peak_utc: s.dd.peak || null, bottom_utc: s.dd.bottom || null }, worst_drawdown_0_1_lot: { usd: r2(s.dd1.usd), peak_utc: s.dd1.peak || null, bottom_utc: s.dd1.bottom || null }, worst_day: s.worstDay ? { day: s.worstDay.day, usd: r2(s.worstDay.usd) } : null, losing_days: s.losingDays, trading_days: s.days, profit_over_drawdown: s.ratio == null ? null : Math.round(s.ratio * 10) / 10, profit_over_drawdown_0_1_lot: s.ratio1 == null ? null : Math.round(s.ratio1 * 10) / 10 });
      return { basis: "Golden Map after the $17 cost; trades added in the order they closed on the Golden Map (golden_map_exit_utc; else exit_utc; no exit time = its day's 16:45 New York); worst day = trading day by entry (to 17:00 New York)", total: dd(g.stDD), equity: (() => { const e = gridEquity(g.shown, g.lotOf, data.four), x = (d: typeof e.peak) => d.usd < 0 ? { usd: r2(d.usd), from_utc: d.from, low_utc: d.t } : null;
        return e.priced ? { note: "18 Dec (D4): the same trades at the lot used after cost, open trades marked at every 1-minute close and at the worst price inside the minute (low for a buy, high for a sell); the part out at the first target (Golden Map Run / Split 50 %, Guard 30 %) closed at that minute; cost charged at entry. closed = the closed balance's fall from its high; below_best_balance = equity under the highest closed balance so far; equity_peak_to_low = equity's fall from its own high", closed: x(e.closed), below_best_balance: x(e.below), below_best_balance_inside_minute: x(e.belowIn), equity_peak_to_low: x(e.peak), equity_peak_to_low_inside_minute: x(e.peakIn), most_lots_open_at_once: Math.round(e.mostLots * 100) / 100, most_lots_utc: e.mostLotsT || null } : { note: "no 1-minute candles read" }; })(),
        by_exit: { note: "17 Dec: each exit card at its own exit time (Run exit, Strike = first target minute, Split = its second half at the Run exit, Guard exit), lot used after cost; vs_golden_map = the card's profit minus the Golden Map profit (lot used, after cost) of the period", ...Object.fromEntries((["run", "strike", "split", "guard"] as const).map((k) => [k, { ...dd(g.exDD[k]), vs_golden_map: g.exDD[k].n ? r2(g.exDD[k].profit - g.stDD.profit) : null }])) }, by_play: Object.fromEntries(GOLDEN_PLAYS.map((p, i) => [p, dd(g.ddStat(g.scriptRows(i)))])), by_week: [...g.ddWeeks].sort((a, b) => b[0].localeCompare(a[0])).map(([w, s]) => ({ week_of: w, ...dd(s) })) }; })(),
    // 23 Dec (base lot note, item 5): a $100,000 account at fixed lots (base lot 0.1), no compounding; whole period and each trading week
    account_100k_fixed: !geqAll ? null : (() => { const A = fixedAccount(g.shown, g.lotOf, data.four, g.ddStat, geqAll), m2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100), pc = (v: number | null) => (v == null ? null : Math.round((v / A.acct) * 10000) / 100);
      const L = (x: FixLine) => ({ trades: x.trades, profit_usd: m2(x.profit), profit_pct: pc(x.profit), closed_fall_usd: m2(x.closedFall), closed_fall_pct: pc(x.closedFall), closed_fall_from_utc: x.closedFallFrom || null, closed_fall_to_utc: x.closedFallTo || null,
        equity_under_best_closed_balance_usd: m2(x.under), equity_under_best_closed_balance_pct: pc(x.under), equity_under_utc: x.underT || null, equity_high_to_low_usd: m2(x.highLow), equity_high_to_low_pct: pc(x.highLow), equity_high_utc: x.highLowFrom || null, equity_low_utc: x.highLowT || null,
        worst_day: x.worstDay ? { day: x.worstDay.day, usd: m2(x.worstDay.usd), pct: pc(x.worstDay.usd) } : null, losing_days: x.losingDays, trading_days: x.days });
      return { basis: "$100,000, fixed lots at the base lot 0.1, no compounding; Golden Map exit after the $17 cost a lot; equity = closed balance + open trades at the worst price inside each minute; each week from 0 on its own trades", account: A.acct, whole_period: { ...L(A.whole), weeks: A.whole.weeks, losing_weeks: A.whole.losingWeeks }, weeks: A.weeks.map((w) => ({ week_of: w.week, ...L(w) })) }; })(),
    // 23 Dec (base lot note, item 6): risk at any time, minute by minute, at the base lot 0.1
    risk_at_any_time: demo ? null : (() => { const R = riskLine(g.shown, g.lotOf), pc = (v: number) => Math.round((v / R.acct) * 10000) / 100;
      const L = (x: RiskMax) => ({ usd: x.usd, pct: pc(x.usd), minute_utc: x.t || null, open_trades: x.n, lots_open: x.lots });
      return { basis: "minute by minute, the money lost if every open trade hit its stop at that minute: the emergency stop of the two-close stop where it is on, else the row's emergency stop, else the Rebound / Reclaim M5-close stop at entry -/+ $10, else the row stop (as the Risk at stops figure of the Open now card); lots used (base lot 0.1); a part out at the first target stays banked; $17 cost a lot counted; trades still open count to now; % of $100,000",
        account: R.acct, trades: R.trades, without_stop_not_counted: R.noStop, highest_of_period: L(R.whole), weeks: R.weeks.map((w) => ({ week_of: w.week, ...L(w) })), days: R.days.map((d) => ({ day: d.day, ...L(d) })) }; })(),
    // 23 Dec (base lot note, item 4): beside the totals, at the base lot 0.1
    beside_totals: !geqAll ? null : (() => { const q = geqAll, m2 = (v: number) => Math.round(v * 100) / 100;
      return { base_lot: GRID_BASE_LOT, most_lots_open_at_once: q.mostLots, most_lots_utc: q.mostLotsT || null, deepest_closed_fall_usd: m2(g.stDD.dd.usd), deepest_closed_fall_from_utc: g.stDD.dd.peak || null, deepest_closed_fall_to_utc: g.stDD.dd.bottom || null,
        equity_under_best_closed_balance_inside_minute_usd: q.priced ? m2(q.belowIn.usd) : null, equity_under_best_closed_balance_inside_minute_utc: q.priced ? q.belowIn.t || null : null, equity_under_best_closed_balance_at_minute_close_usd: q.priced ? m2(q.below.usd) : null,
        worst_day: g.stDD.worstDay ? { day: g.stDD.worstDay.day, usd: m2(g.stDD.worstDay.usd) } : null }; })(),
    golden_map_card: demo ? null : { trades: g.stMap.n, not_replayed: { note: "23 Dec (163 trades): taken trades in the period whose 1-minute replay does not give their Golden Map result (within $1, or the same exit minute, one either way); kept on the exit they have; counted once", trades: g.fourTable.nr.any }, volume: g.stMap.n ? { basis: "18 Dec: lots used (lot_final) of the trades counted; spread + fees $17 a lot, round trip", lots: Math.round(g.stMap.lots * 100) / 100, average_lot: Math.round((g.stMap.lots / g.stMap.n) * 100) / 100, spread_fees_usd: Math.round(g.stMap.lots * 17 * 100) / 100, before_cost: Math.round(g.stMap.mapLot * 100) / 100, after_cost: Math.round(g.stMap.mapLotCost * 100) / 100, per_lot_after_cost: Math.round((g.stMap.mapLotCost / g.stMap.lots) * 100) / 100, at_0_1_lot: { lots: Math.round(g.stMap.n * ONE_LOT * 100) / 100, spread_fees_usd: Math.round(g.stMap.n * 17 * ONE_LOT * 100) / 100 } } : null,
      // 18 Dec (item 3): per trading day = the totals over the trading days with a trade counted (by entry, to 17:00 New York)
      per_trading_day: g.stMap.n && g.stDD.days ? { trading_days: g.stDD.days, trades_a_day: Math.round((g.stMap.n / g.stDD.days) * 10) / 10, lots_a_day: Math.round((g.stMap.lots / g.stDD.days) * 100) / 100, profit_a_day_after_cost: r2(g.stMap.mapLotCost / g.stDD.days), spread_fees_a_day: r2((g.stMap.lots * 17) / g.stDD.days) } : null, map_0_1_lot: g.stMap.map, run_same_trades_0_1_lot: g.stMap.run, map_after_cost: g.stMap.mapCost, run_after_cost: g.stMap.runCost, map_lot_used: g.stMap.mapLot, map_lot_used_after_cost: g.stMap.mapLotCost, run_lot_used: g.stMap.runLot, run_lot_used_after_cost: g.stMap.runLotCost },
    win_rate_groups: Object.fromEntries(g.lab.groups),
    // 18 Dec v2 (B5): each play's win rate with trades, won / lost, and the same by Buy and Sell (trades taken with the rules)
    win_rate_by_play: demo ? null : Object.fromEntries([["All", [0, 1, 2, 3].filter((i) => strat < 0 || i === strat)], ...[3, 0, 2, 1].filter((i) => strat < 0 || i === strat).map((i) => [GOLDEN_PLAYS[i], [i]])].map(([name, ps]) => {
      const rows = (ps as number[]).flatMap((i) => g.scriptRows(i)), w = (x: typeof rows) => { const s = g.ruleStat(x); return { trades: s.n, won: s.wins, lost: s.losses, be: s.be, win_rate: s.n ? Math.round((s.wins / s.n) * 1000) / 10 : null }; };
      return [name as string, { ...w(rows), buy: w(rows.filter((x) => x.side.toLowerCase() === "buy")), sell: w(rows.filter((x) => x.side.toLowerCase() === "sell")) }]; })),
    // 15 Dec: Golden Map against Run (display only), trades taken with the rules, after the $17 cost a lot
    golden_map: demo ? null : (() => { const m = g.goldenMap, f = (o: typeof m.total) => ({ trades: o.n, run_0_1_lot: r2(o.run1), map_0_1_lot: r2(o.map1), run_lot_used: r2(o.runL), map_lot_used: r2(o.mapL) });
      return { total: f(m.total), without_moving_day: f(m.noMd), by_week: m.weeks.map(([w, o]) => ({ week_of: w, ...f(o) })), by_play: m.plays.map(([k, o]) => ({ play: k, ...f(o) })), by_chart: m.charts.map(([k, o]) => ({ chart: k, ...f(o) })), exit_chosen: Object.fromEntries(m.how) }; })(),
    notes: data.hidden,
    data_read_at: data.readAt ?? null,
    rows_total: g.shown.length,
    ...(since != null ? { changed_since: new Date(since).toISOString(), rows_changed: rowsSel.length } : {}),
    ...(want || compact ? { row_fields: want ? [...want] : "all", compact } : {}),
    rows: rowsSel.slice(0, rowsN).map((r) => cut({ strategy: GOLDEN_PLAYS[r.play], chart: gTf(r.tf), side: r.side, time: r.t, entry_utc: r.rl?.t0 ?? null, entry_time_from: r.rl ? (r.details.some((d) => d.startsWith(MIN_NOTE) && d.includes("entry")) ? "minute from the 1-minute candles (the script stamped the chart candle)" : "script") : null, ...exitOf(r), result: r.res, usd: r.usd, strike: r.strike ?? (r.rl?.inR ? r.rl.sk ?? null : null), split: r.split ?? (r.rl?.inR ? g.spAll(r) : null), guard: r.rl ? g.gdAll(r) : r.guard ?? null, guard_from: r.rl ? (r.rl.gd != null ? "script" : r.gdx ? "worked out on 1-minute candles" : null) : null, guard_exit_utc: r.rl ? (r.rl.gd != null ? r.xp?.guard?.t : r.gdx?.t) || null : null, first_target_price: r.xp?.t1?.px ?? null, first_target_hit_utc: r.xp?.t1?.t || null, first_target_hit: r.xp?.t1?.hit ?? null,
      entry: r.entry, stop: r.stop, exit: r.exit, rules: r.rl?.marks ?? [], taken_with_rules: r.rl?.inR ?? null, skip_reason: reasonOf(r), tide4_release: r.t4 === "rel" ? "taken" : r.t4 === "would" ? "off (would have acted)" : null, n1_lock: r.n1 === "hit" ? "skipped" : r.n1 === "would" ? "off (would have acted)" : null,
      new_york_lock: r.nyl ? { acted: r.nyl.on ? "skipped" : "off (would have acted)", atr_setting: r.nyl.k, day_closed_usd: Math.round(r.nyl.day * GRID_BASE_LOT * 100) / 100, distance_usd: r.nyl.dist, h1_atr: r.nyl.atr, side_open_usd: r.nyl.open, side_open_trades: r.nyl.n } : null, new_york_lock_paper_atr: r.nylP ?? null,
      move_day_or_good_morning: r.md ? { switch: r.md.k === "md" ? "Move-day targets" : "Good-morning Bounces", traded: r.md.on, old_1_lot: r.md.v0, old_exit_utc: r.md.t0 || null, old_how: r.md.why0, new_1_lot: r.md.v, new_exit_utc: r.md.t, new_exit_price: r.md.px, new_how: r.md.why } : null,
      rebound_two_close: r.rtc ? { acted: r.rtc.nr ? "kept as it is (not replayed)" : r.rtc.on ? "exit used" : "off (would have acted)", three_zone: r.rtc.k3, emergency_usd: r.rtc.ed, old_1_lot: r.rtc.v0, old_exit_utc: r.rtc.t0 || null, old_exit_price: r.rtc.px0, old_how: r.rtc.why0, new_1_lot: r.rtc.v, new_exit_utc: r.rtc.t || null, new_exit_price: r.rtc.px, new_how: r.rtc.why } : null, q1_strike: r.q1 ? { kept_strike: r.q1.on, strike_minus_run_1_lot: r2(r.q1.d) } : null,
      bounce_24h_position: r.b24?.p ?? null, bounce_24h_multiplier: r.b24 ? (f.b24 && !preLive(r) ? r.b24.m : `${r.b24.m} (${f.b24 ? PRE_LIVE_NOTE : "off (would have acted)"})`) : null,
      dot: r.h1s?.dot || null, h1_adx_dot: r.h1s?.adx ?? null, new_switch_acted: newActed(r, f.b24), ny_first_hour_release: r.nyr === "rel" ? "taken" : r.nyr === "would" ? (f.nyr && preLive(r) ? PRE_LIVE_NOTE : "off (would have acted)") : null,
      rebound_3zone_target: r.a1 ? { exit_used: r.a1.on, result_1_lot: r.a1.v, exit_utc: r.a1.t || null, exit_price: r.a1.px, how: r.a1.why, golden_map_without_it: r.a1.was } : null, rebound_a1b_paper: r.a1b ? { result_1_lot: r.a1b.v, exit_utc: r.a1b.t } : null,
      bull_bear_asia_only: r.f4?.hit.includes("Bull→Bear Asia only") ? "held back" : r.f4?.would.includes("Bull→Bear Asia only") ? (f.bba && preLive(r) ? PRE_LIVE_NOTE : "off (would have acted)") : null,
      h1_structure: r.h1s ? (r.h1s.st > 0 ? "UP" : r.h1s.st < 0 ? "DOWN" : "not yet") : null, last_turn_utc: r.h1s?.turnT || null, last_turn: r.h1s?.turnDir ? (r.h1s.turnDir > 0 ? "to UP" : "to DOWN") : null,
      double_turn_pause: r.f4?.hit.includes("Double turn pause") ? "held back" : r.f4?.would.includes("Double turn pause") ? (f.dtp && preLive(r) ? PRE_LIVE_NOTE : "off (would have acted)") : null, give_back_lock: r.gb === "hit" ? "held back" : r.gb === "would" ? "off (would have acted)" : null, side_stop: r.ssd === "hit" ? "held back" : r.ssd === "would" ? "off (would have acted)" : null, paper_golden_map: r.rl && !r.rl.inR && r.map != null ? r.map : null, really_traded: r.rl?.raw ?? null, result_for_rules: r.rl?.pl ?? null, daily_trend: r.dtr || null,
      ...(r.rl?.inR && r.q && r.map0 != null ? (() => { const l = g.lotOf(r), q = qAt(r.q!, Number(r.entry), r.side.toLowerCase() === "buy" ? 1 : -1, l); return { quarter: { lot: r2(q.l), first_target_utc: new Date(r.q!.t1 * 60000).toISOString(), stop_at_entry: true, ...(r.q!.why === "open" ? { still_held: true } : { closed_utc: new Date(r.q!.m * 60000).toISOString(), at: r.q!.px, by: r.q!.why, usd_after_cost: r2(q.made), trading_day: r.q!.day }), golden_map_without_it: r.map0 } }; })() : {}), switch_tag: r.swTag || null, h4_adx: r.rl ? g.h4Show(Date.parse(r.rl.t0)) : null, golden_flow_v1_released: r.v1 || null, selected_exit: r.sel ?? null, selected_how: r.selHow || null, golden_map: r.map ?? null, golden_map_how: r.mapHow || null, stop_distance: r.zl?.dist ?? (() => { const e = numOf(r.entry), st = numOf(r.stop); return e != null && st != null ? Math.round(Math.abs(e - st) * 100) / 100 : null; })(), zone_size_lot: r.zl?.lot ?? null, lot_replaced: r.zl?.was ?? null, lot: r.rl ? g.lotOf(r) : null, lot_before_x13: r.rl ? g.lotBase(r) : null, lot_final: r.rl ? g.lotOf(r) : null, aligned: r.f4 ? r.f4.aligned : null, aligned_x13: r.f4?.x13 ?? null, aligned_charts_of_10: r.f4?.al ?? null, m5_with_ema50: r.f4?.m5 ?? null, four_switch_skips: r.f4?.hit ?? [], four_switch_would_skip: r.f4?.would ?? [], tide: r.f4?.tide?.n ?? null, tide_daily_trend: r.f4?.tide?.daily ?? null, tide_day_run: r.f4?.tide?.dayRun ?? null, tide_h1: r.f4?.tide?.h1 ?? null, tide_m15: r.f4?.tide?.m15 ?? null, day_run_atr: r.f4?.tide?.run != null ? Math.round(r.f4.tide.run * 1000) / 1000 : null, would_skip_6a: !!r.f4?.would.includes("Tide 0 Reclaim"), would_raise_6b: !!(r.f4?.pre && r.rl?.inR && r.f4.tide?.n === 4), lot_before_switch6: r.rl ? g.lot6(r) : null, lot_after_switch6: r.rl ? g.lotOf(r) : null, closed_before_fed: r.f4?.fedClose != null ? { time_utc: new Date(r.f4.fedClose - 10 * 60000).toISOString(), price: null } : null, day_move_atr: r.f4?.move ?? null, minutes_since_day_extreme: r.f4?.mins ?? null, golden_map_exit_used: r.mx?.used ?? null, golden_map_exit_utc: r.mx?.t || null, golden_map_exit_price: r.mx?.px ?? null, golden_map_exit_note: r.mx ? [r.mx.fix ? (r.mx.used.startsWith("Strike") ? TP1_FIX_NOTE : "time recalculated on 1-minute candles") : "", r.mx.late ? RUN_LATE_NOTE : ""].filter(Boolean).join("; ") || null : null, paper: r.rl && !r.rl.inR && r.rl.pl != null ? { run: r.rl.pl, strike: r.rl.sk, split: g.spAll(r), guard: g.gdAll(r) } : null, label: g.labelOf(r), rebuilt: r.details.find((x) => x.startsWith("REBUILT")) ?? null, key: r.tk ?? r.key })),
  };
}

async function historyTool(pub: Db, a: Record<string, unknown>) {
  const pg = pick(a.page, Object.keys(HISTORY_PAGES) as (keyof typeof HISTORY_PAGES)[], "touch_and_go"), [source, title] = HISTORY_PAGES[pg];
  const dFrom = ymd(a.from), dTo = ymd(a.to);
  const days: TDay = dFrom || dTo ? "custom" : pick(a.days, ["all", "today", "yesterday", "7", "14", "month", "lastmonth"] as const, "all");
  const f = { symbol: typeof a.symbol === "string" && a.symbol.trim() && a.symbol.trim().toLowerCase() !== "all" ? a.symbol.trim().toUpperCase() : "all", tf: tfList(a.tf), days, dFrom, dTo,
    session: pick(a.session, ["all", "asian", "london", "newyork", "pause"] as const, "all"), market: pick(a.market, ["all", "bullish", "bearish", "ranging"] as const, "all"),
    res: pick(a.result, ["all", "target", "be", "sl", "closed"] as const, "all"), trendF: pick(a.trend, ["all", "with", "against"] as const, "all"), pot: pick(a.pot, ["all", "P1", "P2", "P3", "P4"] as const, "all") };
  const d = await loadTv(pub, source);
  if (d.error) throw new Error(d.error);
  const [shown, blocked] = filterTv(d.trades, [], f, source);
  const s = tvStats(shown, d.live), rowsN = rowsWanted(a.rows);
  return {
    page: title, filters: { ...f, tf: f.tf.length ? f.tf.map(tTf) : "all" },
    summary: { trades: shown.length, target: s.count("target"), be_after_tp: s.count("be"), worked_then_sl: s.count("worked"), fail_sl: s.count("fail"), closed_0245: s.count("closed"),
      win_rate_pct: shown.length ? Math.round((s.wins / shown.length) * 100) : null, total_pl_usd: shown.length ? s.totalPl : null,
      account_pl: source === "flux" ? null : { trades: s.liveShown.length, usd: s.liveShown.length ? s.liveTotal : null, note: "MT5 trades of the last 33 days matched to these order blocks" },
      avg_max_move_wins_pips: s.avgRun, not_traded_order_blocks: blocked.length },
    rows_total: shown.length,
    rows: shown.slice(0, rowsN).map((t) => ({ closed: t.closedAt, opened: t.openedAt ?? null, symbol: t.symbol, chart: tTf(t.tf), side: t.side, result: RESULT_LABELS[t.result], pl_usd: s.moneyOf.get(t.key)?.pl ?? null,
      entries: t.limits.join(", "), filled: t.filled, stop_loss: t.stopLoss, take_profit: t.takeProfit, market: t.market, trend: t.trend, adx: t.adx, pot: t.pot ?? null, reason: t.reason,
      account: s.liveOf(t).map((l) => ({ account: l.account, result: l.result, pips: l.pips, usd: l.usd })), key: t.key })),
  };
}

// pub = the publishable (anon) key: trade_results / research_strategies are public tables whose grants cover anon, not the service role
// 17 Dec item 1: the zone log joined with the Golden rows (rules / switches = the page defaults)
async function zonesTool(db: Db, pub: Db, a: Record<string, unknown>) {
  const tfs = tfList(a.tf), f = iso(a.from), t = iso(a.to);
  const pl = pick(a.play, ["all", "bounce", "break", "rebound", "reclaim"] as const, "all");
  const plays = pl === "all" ? [0, 1, 2, 3] : [["bounce", "break", "rebound", "reclaim"].indexOf(pl)];
  const stW = pick(a.status, ["all", "traded", "skipped", "missed", "never_reached", "active", "waiting", "no_script_data"] as const, "all");
  const stName = stW === "all" ? null : stW.toUpperCase().replace(/_/g, " ");
  const onlyActive = a.active === true || String(a.active ?? "").toLowerCase() === "true";
  // v1.01 (18 Dec): touch_n / touches; an older table without these columns is read without them
  // 18 Dec (item 4): src = 'rebuilt' on the zones before 15 Dec rebuilt from the 1-minute candles (null = sent by TradingView)
  let cols = "key,symbol,tf,zid,dir,top,bottom,sl,marked_at,touched_at,out_at,mitigated_at,updated_at,touch_n,touches,src";
  const build = () => {
    let q = db.from("zone_log").select(cols).eq("symbol", "XAUUSD");
    if (tfs.length) q = q.in("tf", tfs);
    if (f) q = q.gte("marked_at", f);
    if (t) q = q.lt("marked_at", t);
    return q.order("zid", { ascending: false });
  };
  const got = await paged(build, 60000).catch(async (e: Error) => { if (!/touch_n|touches|src/.test(e.message)) throw e; cols = /touch_n|touches/.test(e.message) ? cols.replace(",touch_n,touches,src", "") : cols.replace(",src", ""); return paged(build, 60000); });
  const { rows: zr, more } = got;
  const zones = (zr as ZoneRow[]).map((z) => ({ ...z, zid: Number(z.zid), dir: Number(z.dir), top: Number(z.top), bottom: Number(z.bottom), sl: z.sl == null ? null : Number(z.sl) }));
  const data = await goldenForTools(pub);
  if (data.error) throw new Error(data.error);
  const g = computeGolden(data, { ...goldenFilter({}).f, qz: qzOf(data) });
  const rep = zonesReport(zones, g.all, data.four, reasonOf, { plays });
  const sel = rep.items.filter((x) => (!onlyActive || (!x.z.out_at && !x.z.mitigated_at)) && (!stName || x.ps.some(([, o]) => o.status === stName)));
  const n = lim(a.rows, 100, 2000);
  const chart = (tf: string) => gTf(tf);
  return r2({
    tool: "zones (17 Dec item 1: missed zones)",
    basis: "zones from the TradingView 'Golden Zones Log' script (the same LuxAlgo internal OB engine, live list of 5, zone SL as the Golden scripts; the zones before a chart's first TradingView zone rebuilt from the 1-minute candles with the same engine, source = rebuilt); Golden rows with the rules and switches at the page defaults; entry / stop: the row's when the play has a row, else the script levels (Bounce E1 / zone SL; Break stop entry 8 pips beyond the zone SL, stop 100 pips; Rebound level 125% / stop 225% of d from the zone SL; Reclaim 75% / -25%); closest approach and 4-hour move from the site's 1-minute candles",
    filters: { charts: tfs.length ? tfs.map(chart) : "all", marked_from: f, marked_before: t, play: pl, status: stW, active_only: onlyActive },
    zones_logged: zones.length, ...(more ? { more: true, note: "more than 60000 zones: narrow the dates or charts" } : {}),
    zones_by_source: { tradingview: zones.filter((z) => (z as { src?: string | null }).src !== "rebuilt").length, rebuilt_from_1_minute_candles: zones.filter((z) => (z as { src?: string | null }).src === "rebuilt").length },
    zones_by_chart: Object.fromEntries([...new Set(zones.map((z) => z.tf))].sort((x, y) => Number(x) - Number(y)).map((tf) => [chart(tf), zones.filter((z) => z.tf === tf).length])),
    // the earliest / latest marked time (rows are ordered by the OB candle; a big chart's zone is marked well after its candle)
    first_zone_marked_utc: zones.reduce<string | null>((m, z) => (z.marked_at && (!m || Date.parse(z.marked_at) < Date.parse(m)) ? z.marked_at : m), null),
    last_zone_marked_utc: zones.reduce<string | null>((m, z) => (z.marked_at && (!m || Date.parse(z.marked_at) > Date.parse(m)) ? z.marked_at : m), null),
    status_by_play: rep.counts,
    status_by_chart: Object.fromEntries([...rep.byChart].sort((x, y) => Number(x[0]) - Number(y[0])).map(([tf, c]) => [chart(tf), c])),
    active_now: rep.items.filter((x) => !x.z.out_at && !x.z.mitigated_at).length,
    prices_to_utc: rep.pricesTo,
    rows_total: sel.length,
    rows: sel.slice(0, n).map(({ z }) => ({ key: z.key, chart: chart(z.tf), side: z.dir === 1 ? "buy zone" : "sell zone", zone_top: z.top, zone_bottom: z.bottom, e1: z.dir === 1 ? z.top : z.bottom, zone_sl: z.sl,
      source: (z as { src?: string | null }).src === "rebuilt" ? "rebuilt from the 1-minute candles (before the chart's TradingView log)" : "TradingView",
      ob_candle_utc: new Date(z.zid).toISOString(), marked_utc: z.marked_at, first_touch_utc: z.touched_at, touch_count: z.touch_n ?? null, touches_utc: z.touches ? z.touches.split(",") : [], left_list_utc: z.out_at, mitigated_utc: z.mitigated_at, ...zoneEnd(z), active: !z.out_at && !z.mitigated_at,
      plays: Object.fromEntries(rep.full(z).map(([p, o]) => [ZONE_PLAYS[p], o])) })),
    statuses: ZONE_STATUS,
    // 18 Dec (D1 item 4): the zones whose ids are in the Golden rows' keys but not (yet) in zone_log, from the rows themselves:
    // chart, side, E1 and zone SL as the play's row has them (Bounce: its E1 / zone SL; Rebound / Reclaim: Zone E1 / Zone SL), the
    // first touch the rows show and each play's row (taken with the rules or its skip reason). Top / bottom / marked time are only in
    // the zone log.
    zones_from_golden_rows: (() => { const logged = new Set(zones.map((z) => `${z.tf}|${z.zid}`)), by = new Map<string, { tf: string; zid: number; side: string; e1: string | null; sl: string | null; touch: string | null; plays: Record<string, unknown[]> }>();
      for (const r of g.all) { if (!r.rl) continue; const zid = Number((r.key.split("|")[3] ?? "").replace(/\d{4}-\d{2}-\d{2}T.*$/, "")); if (!(zid > 1e12)) continue;
        const mk = (f ? Date.parse(f) : -Infinity), mt = (t ? Date.parse(t) : Infinity); if (zid < mk - 7 * 86400000 || zid >= mt) continue;
        if (tfs.length && !tfs.includes(r.tf)) continue; const k = `${r.tf}|${zid}`; if (logged.has(k)) continue;
        const lv = (re: RegExp) => r.levels.find(([n]) => re.test(n))?.[1] || null;
        const o = by.get(k) ?? { tf: r.tf, zid, side: r.side.toLowerCase() === "buy" ? "buy zone" : "sell zone", e1: null, sl: null, touch: null, plays: {} };
        o.e1 ??= r.play === 0 ? r.entry || lv(/^E1$/) : lv(/^Zone E1$/); o.sl ??= r.play === 0 ? lv(/^(Zone SL|SL)$/) : lv(/^Zone SL$/);
        const tc = r.play === 0 ? r.t : null; if (tc && (!o.touch || tc < o.touch)) o.touch = tc;
        (o.plays[ZONE_PLAYS[r.play]] ??= []).push({ row_key: r.tk ?? r.key, entry_utc: r.rl.t0, taken_with_rules: r.rl.inR, skip_reason: reasonOf(r), golden_map: r.map ?? null });
        by.set(k, o); }
      const list = [...by.values()].sort((a, b) => b.zid - a.zid);
      return { note: "zones seen in the Golden rows (from the period's start, OB candle up to 7 days before it) that the zone log does not hold yet; top / bottom / marked time only in the zone log", zones: list.length,
        by_chart: Object.fromEntries([...new Set(list.map((x) => x.tf))].sort((x, y) => Number(x) - Number(y)).map((tf) => [chart(tf), list.filter((x) => x.tf === tf).length])),
        rows: list.slice(0, n).map((x) => ({ chart: chart(x.tf), side: x.side, ob_candle_utc: new Date(x.zid).toISOString(), e1: x.e1 ? Number(x.e1) : null, zone_sl: x.sl ? Number(x.sl) : null, first_touch_utc_bounce: x.touch, plays: x.plays })) }; })(),
  });
}

async function callTool(db: Db, pub: Db, name: string, a: Record<string, unknown>) {
  const f = iso(a.from), t = iso(a.to);
  if (name === "demo_accounts") {
    const { data: c, error: ce } = await db.from("demo_control").select("kill,note,updated_at").eq("id", 1).maybeSingle();
    if (ce) throw new Error(ce.message);
    const acc = typeof a.account === "string" ? a.account.trim() : "";
    const build = () => {
      let q = db.from("demo_guard_events").select("t,account,login,kind,detail,ticket");
      if (acc) q = q.in("account", [acc, "ALL ACCOUNTS"]);
      if (f) q = q.gte("t", f);
      if (t) q = q.lt("t", t);
      return q.order("t", { ascending: false });
    };
    const pq = String(a.product ?? "").toLowerCase().replace(/^golden[ _]/, ""), day = /^\d{4}-\d{2}-\d{2}$/.test(String(a.day ?? "")) ? String(a.day) : undefined, tr = a.trades === "all" || a.trades === "differences" ? a.trades : "none";
    if (pq && !FOLLOW.some((x) => x.p === pq)) throw new Error("product = grid, signals, harvest or breakout");
    const run = /^\d{4}-\d{2}-\d{2}$/.test(String(a.run ?? "")) ? String(a.run) : undefined;   // 2 Jan 2027: a start of the accounts
    const [{ rows, more }, cmp] = await Promise.all([paged(build, lim(a.limit, 500, 5000)), loadCompare(pub, (pq || undefined) as FollowP | undefined, run)]);
    return { kill_switch: { on: !!c?.kill, note: c?.note ?? "", since: c?.updated_at ?? null }, account: acc || "all", count: rows.length, ...note(more), guard_events: rows,
      accounts_note: COMPARE_NOTE, starts_of_the_accounts: cmp.runs, ...(cmp.error ? { accounts_error: cmp.error } : { accounts: cmp.list.map((x) => compareJson(x, { trades: tr, day, limit: lim(a.limit, 200, 2000) })) }) };
  }
  if (name === "m1_candles") {
    const symbol = typeof a.symbol === "string" && a.symbol ? a.symbol.toUpperCase() : "XAUUSD";
    const build = () => {
      let q = db.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", symbol);
      if (f) q = q.gte("t", f);
      if (t) q = q.lt("t", t);
      return q.order("t", { ascending: true });
    };
    // 18 Dec (E2): a higher timeframe = the 1-minute candles joined (the last one dropped when the read stopped inside it)
    const tf = (TFS as readonly string[]).includes(String(a.timeframe ?? "M1").toUpperCase()) ? (String(a.timeframe ?? "M1").toUpperCase() as Tf) : "M1";
    if (tf !== "M1") {
      type R = { t: string; o: number; h: number; l: number; c: number; v: number | null };
      const want = lim(a.limit, 1000, 10000), { rows, more } = await paged(build, Math.min(want * tfMinutes(tf) + tfMinutes(tf), 100000));
      // 21 Dec: the candles uploaded in this timeframe or a lower one (htf_candles), only up to where the 1-minute read stopped
      const stopAt = more && rows.length ? (rows[rows.length - 1] as R).t : null;
      const stored: { tf: Tf; rows: R[] }[] = [];
      for (const x of STORED_TFS.filter((x) => tfMinutes(x) <= tfMinutes(tf))) {
        const { rows: hr } = await paged(() => {
          let q = db.from("htf_candles").select("t,o,h,l,c,v").eq("symbol", symbol).eq("tf", x);
          if (f) q = q.gte("t", f);
          if (stopAt) q = q.lt("t", stopAt); else if (t) q = q.lt("t", t);
          return q.order("t", { ascending: true });
        }, 100000);
        if (hr.length) stored.push({ tf: x, rows: hr as R[] });
      }
      let cs = viewCandles(rows as R[], stored, tf).map(({ source: _s, ...x }) => x);
      if (more && cs.length) cs = cs.slice(0, -1);
      const cut = cs.length > want;
      return { symbol, timeframe: tf, count: Math.min(cs.length, want), ...note(more || cut), candles: cs.slice(0, want) };
    }
    const { rows, more } = await paged(build, lim(a.limit, 1000, 10000));
    return { symbol, timeframe: "M1", count: rows.length, ...note(more), candles: rows };
  }
  if (name === "script_trades") {
    const play = typeof a.play === "string" ? a.play.trim() : "";
    const pre = PLAYS[play.toLowerCase()] ?? (/^[A-Z0-9_]{2,12}\|$/i.test(play) ? [play.toUpperCase()] : null);
    if (!pre) throw new Error("unknown play: use bounce, break, rebound, reclaim, golden or a key prefix like 'GRC|'");
    const cols = typeof a.columns === "string" && /^[a-z_, ]+$/i.test(a.columns) ? a.columns : "*";
    const build = () => {
      let q = db.from("tv_trades").select(cols).or(pre.map((p) => `key.like.${p}%`).join(","));
      if (typeof a.tf === "string" && /^\w{1,4}$/.test(a.tf)) q = q.eq("tf", a.tf);
      if (f) q = q.gte("closed_at", f);
      if (t) q = q.lt("closed_at", t);
      return q.order("closed_at", { ascending: true }).order("key", { ascending: true });
    };
    const { rows, more } = await paged(build, lim(a.limit, 500, 5000));
    // 28 Dec: a Golden Bounce written at its live fill (reason LIVE FILL ...) is still running in the script
    return { play, count: rows.length, ...note(more), rows: rows.map((r) => {
      const x = r as { key?: string; reason?: string; virtual_info?: string };
      if (x.reason === LIVE_FILL) return { ...x, result: "running" };
      // and a row the site wrote itself in the minute its level was reached: the script's own row is not here yet
      return isSiteRow(x) ? { ...x, ...(x.key?.startsWith("GBRK|") && !x.virtual_info?.split("|")[12] ? { result: "running" } : {}), written_by: "site (the script's own row replaces it)" } : r;
    }) };
  }
  if (name === "ea_trades") {
    const build = () => {
      let q = db.from("trade_entries").select("*");
      if (typeof a.bot_name === "string" && a.bot_name) q = q.eq("bot_name", a.bot_name);
      if (f) q = q.gte("created_at", f);
      if (t) q = q.lt("created_at", t);
      return q.order("created_at", { ascending: false }).order("id", { ascending: true });
    };
    const { rows, more } = await paged(build, lim(a.limit, 200, 5000));
    return { count: rows.length, ...note(more), rows };
  }
  if (name === "trade_results") {
    const build = () => pub.from("trade_results").select("*").order("trade_date", { ascending: false }).order("id", { ascending: true });
    const { rows, more } = await paged(build, lim(a.limit, 200, 5000));
    return { count: rows.length, ...note(more), rows };
  }
  if (name === "research") {
    const build = () => {
      let q = pub.from("research_strategies").select("name,youtube_url,explanation,created_at,updated_at");
      if (typeof a.search === "string" && a.search.trim()) {
        const w = a.search.trim().replace(/[%,()*]/g, " ").slice(0, 80);
        q = q.or(`name.ilike.%${w}%,explanation.ilike.%${w}%`);
      }
      return q.order("created_at", { ascending: false });
    };
    const { rows, more } = await paged(build, lim(a.limit, 100, 500));
    return { count: rows.length, ...note(more), strategies: rows };
  }
  if (name === "news") {
    const imp = typeof a.impact === "string" ? a.impact.split(/[\s,]+/).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()) : [];
    // actual / note / source exist once the News block of supabase-schema.sql ran again (manual news)
    const probe = await pub.from("news_events").select("actual").limit(1), probeSrc = probe.error ? probe : await pub.from("news_events").select("actual_source").limit(1);
    const cols = probe.error ? "at,country,impact,title,forecast,previous,week_start" : `at,country,impact,title,actual,forecast,previous,note,source,week_start${probeSrc.error ? "" : ",actual_source"}`;
    const build = () => {
      let q = pub.from("news_events").select(cols);
      if (f) q = q.gte("at", f);
      if (t) q = q.lt("at", t);
      if (typeof a.currency === "string" && /^[a-z]{3}$/i.test(a.currency.trim())) q = q.eq("country", a.currency.trim().toUpperCase());
      if (imp.length) q = q.in("impact", imp);
      if (typeof a.search === "string" && a.search.trim()) q = q.ilike("title", `%${a.search.trim().replace(/[%,()*]/g, " ").slice(0, 80)}%`);
      return q.order("at", { ascending: true }).order("id", { ascending: true });
    };
    const { rows, more } = await paged(build, lim(a.limit, 500, 5000));
    const nowMs = Date.now(), events = (rows as unknown as Record<string, string | null>[]).map(({ actual_source: as0, source: src0, ...r }) => ({ ...r,
      // 18 Dec: "source" read as the actual's source; the row's origin is now row_from, the actual's source actual_source
      ...(src0 != null ? { row_from: ROW_FROM[String(src0)] ?? String(src0) } : {}),
      actual_status: actualStatus({ title: String(r.title ?? ""), country: String(r.country ?? ""), impact: r.impact, at: String(r.at ?? ""), previous: r.previous, forecast: r.forecast, actual: r.actual }, nowMs),
      ...(String(r.actual ?? "").trim() ? { actual_source: probeSrc.error ? "not recorded yet (the actual_source column is being added)" : ACTUAL_FROM[String(as0 ?? "").trim()] ?? (String(as0 ?? "").trim() || "not recorded (filled before 18 Dec)") } : {}) }));
    const pending = events.filter((e) => e.actual_status === "pending").length;
    return { count: events.length, ...note(more), actual_status_meaning: ACTUAL_STATUS_NOTE, ...(pending ? { pending } : {}), events };
  }
  if (name === "data_series") {
    const ids = typeof a.series_id === "string" ? a.series_id.split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z0-9_]{1,64}$/.test(x)) : [];
    if (!ids.length) {
      const { data, error } = await pub.from("data_series_list").select("*").order("series_id");
      if (error) throw new Error(error.message.includes("data_series") ? "the data_series table is not created yet (run the Data series block of supabase-schema.sql)" : error.message);
      return { count: data?.length ?? 0, columns: "series_id, as_of, available_from_utc, value, unit, source", series: data ?? [] };
    }
    const d = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v.trim()) ? v.trim().slice(0, 10) : null);
    const df = d(a.from), dt = d(a.to), seen = iso(a.seen_at);
    const build = () => {
      let q = pub.from("data_series").select("series_id,as_of,available_from_utc,value,unit,source").in("series_id", ids);
      if (df) q = q.gte("as_of", df);
      if (dt) q = q.lte("as_of", dt);
      if (seen) q = q.lte("available_from_utc", seen);
      return q.order("series_id", { ascending: true }).order("as_of", { ascending: true });
    };
    const { rows, more } = await paged(build, lim(a.limit, 2000, 20000));
    const out = (rows as Record<string, unknown>[]).map((r) => ({ ...r, value: Number(r.value), available_from_utc: new Date(String(r.available_from_utc)).toISOString().replace(/:00\.000Z$/, "Z") }));
    return { count: out.length, ...note(more), ...(seen ? { seen_at: seen } : {}), rows: out };
  }
  if (name === "golden_judge" && (a.quarters === true || a.report === true)) {
    const D = days5(); if (!D.length) throw new Error("no reading yet: Golden Judge 5 does not run on this server");
    const f = iso(a.from), to = iso(a.to), v = typeof a.version === "string" ? a.version.trim() : "", max = lim(a.limit, 200, 2000), d0 = f ? tradingDayOf(Date.parse(f)) : to ? D[0] : D[D.length - 1], d1 = to ? tradingDayOf(Date.parse(to)) : D[D.length - 1], days = D.filter((d) => d >= d0 && d <= d1);
    const head = { in_use: numbers5()?.version ?? null, waiting: waiting5(), status: status5(), first_day: D[0], last_day: D[D.length - 1], ...(a.record === true ? { record: record5(), market_views: views5() } : {}) };
    if (a.report === true) { const some = days.slice(0, 31); return { ...head, count: some.length, ...note(days.length > some.length), reports: some.map((d) => report5(d)).filter(Boolean) }; }
    const out: object[] = []; let more = false;
    for (const d of days) { const C = came5(d); for (const x of rows5(d)) { if ((f && x.t * 1000 < Date.parse(f)) || (to && x.t * 1000 >= Date.parse(to)) || (v && x.version !== v)) continue; if (out.length >= max && (f || to)) { more = true; break; } out.push({ ...x, result: C[(x.type === "break" ? "b" : "") + x.t] ?? {} }); } if (more) break; }
    const L = f || to ? out : out.slice(-Math.min(max, 24)); return { ...head, count: L.length, ...note(more), readings: L };
  }
  if (name === "golden_judge") {
    const all = readings(); if (!all.length) throw new Error("no reading yet: the Golden Judge does not run on this server");
    const f = iso(a.from), to = iso(a.to), v = typeof a.version === "string" ? a.version.trim() : "", max = lim(a.limit, 500, 3000), R = results()?.results ?? {}, st = status();
    let L = all.filter((x) => (!f || x.t * 1000 >= Date.parse(f)) && (!to || x.t * 1000 < Date.parse(to)) && (!v || x.version === v)); if (!f && !to) L = L.slice(-Math.min(max, 24));
    const more = L.length > max; L = L.slice(0, max);
    return { versions: [...new Set(all.map((x) => x.version))], in_use: numbers()?.version ?? null, waiting: waiting(), status: st, first: all[0].t, last: all[all.length - 1].t, count: L.length, ...note(more), readings: L.map((x) => ({ ...x, result: R[String(x.t)] ?? {} })), ...(a.record === true ? { record: record() } : {}) };
  }
  if (name === "tick_summary") {
    const sym = typeof a.symbol === "string" ? a.symbol.trim().toUpperCase() : "";
    const noTbl = (m: string) => (m.includes("tick_summary") ? "the tick_summary table is not created yet" : m);
    if (!sym) {
      const { data, error } = await pub.from("tick_summary_list").select("*").order("symbol");
      if (error) throw new Error(noTbl(error.message));
      return { count: data?.length ?? 0, columns: TICK_COLS.join(", "), symbols: data ?? [] };
    }
    if (!/^[A-Z0-9_]{1,32}$/.test(sym)) throw new Error("symbol = A-Z 0-9 _ (e.g. XAUUSD_DUKA)");
    const f = iso(a.from), t = iso(a.to);
    const build = () => {
      let q = pub.from("tick_summary").select(TICK_COLS.join(",")).eq("symbol", sym);
      if (f) q = q.gte("m", f);
      if (t) q = q.lt("m", t);
      return q.order("m", { ascending: true });
    };
    const { rows, more } = await paged(build, lim(a.limit, 2000, 20000));
    const out = (rows as Record<string, unknown>[]).map((r) => ({ ...r, m: new Date(String(r.m)).toISOString().replace(/:00\.000Z$/, "Z") }));
    return { symbol: sym, count: out.length, ...note(more), rows: out };
  }
  if (name === "tick_seconds") {
    const sym = typeof a.symbol === "string" && a.symbol.trim() ? a.symbol.trim().toUpperCase() : "XAUUSD_PXBT";
    if (!/^[A-Z0-9_]{1,32}$/.test(sym)) throw new Error("symbol = A-Z 0-9 _ (e.g. XAUUSD_PXBT)");
    const noTbl = (m: string) => (m.includes("tick_seconds") ? "the tick_seconds table is not created yet" : m);
    const COLS = "s,open,high,low,close,ticks,spread_avg,spread_max";
    type SR = { s: string; open: number; high: number; low: number; close: number; ticks: number; spread_avg: number; spread_max: number };
    // 24 Dec (point 3): the big US releases of a year and the seconds stored around each (5 minutes before to 4 hours after)
    const yr = typeof a.releases === "string" && /^\d{4}$/.test(a.releases.trim()) ? Number(a.releases.trim()) : typeof a.releases === "number" && a.releases >= 2000 && a.releases < 2100 ? Math.floor(a.releases) : 0;
    if (yr) {
      const KIND: [RegExp, string][] = [[/^Nonfarm Payrolls \(NFP\)$/i, "Jobs report (NFP)"], [/^CPI \(headline\)$/i, "CPI"], [/^FOMC rate decision/i, "Fed rate decision"], [/^Core PCE price index$/i, "Core PCE"]];
      const { data: ev, error: ee } = await pub.from("news_events").select("at,title").eq("country", "USD").eq("impact", "High").gte("at", `${yr}-01-01`).lt("at", `${yr + 1}-01-01`).order("at", { ascending: true }).limit(2000);
      if (ee) throw new Error(ee.message);
      const seen = new Map<string, { at: string; kinds: string[] }>();
      for (const e of (ev ?? []) as { at: string; title: string }[]) {
        const k = KIND.find(([re]) => re.test(e.title.trim()))?.[1]; if (!k) continue;
        const at = new Date(e.at).toISOString(), o = seen.get(at) ?? { at, kinds: [] }; if (!o.kinds.includes(k)) o.kinds.push(k); seen.set(at, o);
      }
      const WANT = (5 + 240) * 60;   // seconds in a window
      const rows = await Promise.all([...seen.values()].map(async (x) => {
        const f0 = new Date(Date.parse(x.at) - 5 * 60000).toISOString(), t0 = new Date(Date.parse(x.at) + 240 * 60000).toISOString();
        const base = () => pub.from("tick_seconds").select("s", { count: "exact", head: true }).eq("symbol", sym).gte("s", f0).lt("s", t0);
        const [c, fst, lst] = await Promise.all([base(), pub.from("tick_seconds").select("s").eq("symbol", sym).gte("s", f0).lt("s", t0).order("s", { ascending: true }).limit(1),
          pub.from("tick_seconds").select("s").eq("symbol", sym).gte("s", f0).lt("s", t0).order("s", { ascending: false }).limit(1)]);
        if (c.error) throw new Error(noTbl(c.error.message));
        const n = c.count ?? 0, one = (r: { data: { s: string }[] | null }) => (r.data?.[0]?.s ? new Date(r.data[0].s).toISOString().replace(".000Z", "Z") : null);
        // gold trades in most seconds of these hours: 80 % of the window's seconds or more = filled
        return { release_utc: x.at.replace(".000Z", "Z"), what: x.kinds.join(" + "), window_utc: [f0.replace(".000Z", "Z"), t0.replace(".000Z", "Z")], seconds: n, first_second: one(fst), last_second: one(lst),
          state: n === 0 ? "empty" : n >= WANT * 0.8 ? "filled" : "part" };
      }));
      const by = (s0: string) => rows.filter((r) => r.state === s0).length;
      return { symbol: sym, year: yr, source: sym === "XAUUSD_DUKA" ? "Dukascopy XAUUSD ticks, mid of bid / ask, with the spread (built 24 Dec for these windows)" : "PrimeXBT MT5 terminal (demo), XAUUSDp, mid of bid / ask, with the spread", window: "5 minutes before to 4 hours after each release (14,700 seconds)",
        releases: rows.length, filled: by("filled"), part: by("part"), empty: by("empty"), filled_days: [...new Set(rows.filter((r) => r.seconds > 0).map((r) => r.release_utc.slice(0, 10)))],
        note: "filled = 80 % of the window's seconds or more (a second without a tick has no row); part = some seconds; empty = none yet (not back-filled, or the terminal's history does not reach that day). Live seconds start 21 Dec 23:01 UTC.", rows };
    }
    const day = typeof a.compare_m1 === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.compare_m1.trim()) ? a.compare_m1.trim() : "";
    if (day) {
      const d0 = new Date(tradingDayStart(day)).toISOString(), d1 = new Date(tradingDayEnd(day)).toISOString(), thr = typeof a.threshold === "number" && a.threshold > 0 ? a.threshold : 1;
      const { rows: sr } = await paged(() => pub.from("tick_seconds").select(COLS).eq("symbol", sym).gte("s", d0).lt("s", d1).order("s", { ascending: true }), 200000).catch((e: Error) => { throw new Error(noTbl(e.message)); });
      const { rows: mr } = await paged(() => db.from("m1_candles").select("t,o,h,l,c").eq("symbol", "XAUUSD").gte("t", d0).lt("t", d1).order("t", { ascending: true }), 5000);
      const byMin = new Map<number, { h: number; l: number; c: number; n: number; secs: number }>();
      for (const r of sr as SR[]) { const m = Math.floor(Date.parse(r.s) / 60000), x = byMin.get(m);
        if (!x) byMin.set(m, { h: r.high, l: r.low, c: r.close, n: r.ticks, secs: 1 }); else { x.h = Math.max(x.h, r.high); x.l = Math.min(x.l, r.low); x.c = r.close; x.n += r.ticks; x.secs++; } }
      const r2 = (v: number) => Math.round(v * 100) / 100, list: Record<string, unknown>[] = [], shifts: number[] = [];
      let both = 0, rawN = 0, alN = 0, m1N = 0;
      for (const c of mr as { t: string; o: number; h: number; l: number; c: number }[]) {
        m1N++; const m = Math.floor(Date.parse(c.t) / 60000), x = byMin.get(m); if (!x) continue; both++;
        const sh = c.c - x.c, dh = x.h - c.h, dl = x.l - c.l, ah = dh + sh, al = dl + sh; shifts.push(sh);
        const raw = Math.abs(dh) >= thr || Math.abs(dl) >= thr, ali = Math.abs(ah) >= thr || Math.abs(al) >= thr;
        if (raw) rawN++; if (ali) alN++;
        if (raw || ali) list.push({ minute_utc: new Date(m * 60000).toISOString().replace(":00.000Z", "Z"), m1: { high: c.h, low: c.l, close: c.c }, seconds: { high: r2(x.h), low: r2(x.l), close: r2(x.c), seconds: x.secs, ticks: x.n },
          raw_diff: { high: r2(dh), low: r2(dl) }, shift_to_m1_close: r2(sh), aligned_diff: { high: r2(ah), low: r2(al) } });
      }
      shifts.sort((p, q) => p - q);
      return { symbol: sym, trading_day: day, from_utc: d0, to_utc: d1, seconds_rows: sr.length, m1_candles: m1N, minutes_with_both: both, threshold_usd: thr,
        median_shift_to_m1_close: shifts.length ? r2(shifts[Math.floor(shifts.length / 2)]) : null,
        minutes_differing_raw: rawN, minutes_differing_aligned: alN,
        note: sr.length ? "diff = seconds minus the 1-minute candle; aligned = the seconds shifted by the minute's close difference (PrimeXBT, aligned)" : "no seconds stored for this day yet (the feed started 23 Dec 09:37 UTC; older days need the feed's back-fill)",
        minutes: list.slice(0, 2000), ...(list.length > 2000 ? { cut: `${list.length} minutes, the first 2000 shown` } : {}) };
    }
    const f = iso(a.from), t = iso(a.to);
    const build = () => { let q = pub.from("tick_seconds").select(COLS).eq("symbol", sym); if (f) q = q.gte("s", f); if (t) q = q.lt("s", t); return q.order("s", { ascending: !f && !t ? false : true }); };
    const { rows, more } = await paged(build, lim(a.limit, 3600, 20000)).catch((e: Error) => { throw new Error(noTbl(e.message)); });
    const out = (rows as SR[]).map((r) => ({ ...r, s: new Date(r.s).toISOString().replace(".000Z", "Z") }));
    if (!f && !t) out.reverse();
    return { symbol: sym, source: "PrimeXBT MT5 terminal (demo), XAUUSDp, mid of bid / ask", count: out.length, ...note(more), rows: out };
  }
  if (name === "golden_harvest") {
    const data = await toolData(pub, a);
    if (data.error) throw new Error(data.error);
    const want: Partial<Record<HvKey, boolean>> = {}, board = nowSw("harvest", data.swl, HV_SW);
    if (typeof a.switches === "string") for (const kv of a.switches.split(",")) { const [k, v] = kv.split("=").map((x) => x.trim().toLowerCase()); if (k in HV_SW && (v === "on" || v === "off")) want[k as HvKey] = v === "on"; }
    const sw: HvSw = hvSw(data, want);
    const days = pick(a.period, ["all", "today", "yesterday", "week", "lastweek", "month", "lastmonth", "custom"] as const, "all") as GDay;
    const ymd = (v: unknown, d: string) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : d);
    const g = hvGolden(data, sw, days, ymd(a.from, "2026-10-26"), ymd(a.to, new Date().toISOString().slice(0, 10)));
    const src = planSources(data), tier = hvTier(src), rec = hvRecord(g, src, sw);
    const lm = lotsArg(a.lots), per = rec.filter((x) => x.s0 >= g.from / 60000 && x.s0 < g.to / 60000), hv = hvStats(per, data.four, tier, lm ?? "page");
    const m2 = (v: number) => Math.round(v * 100) / 100;
    const eq = (e: NonNullable<typeof hv>["st"]["eq"]) => { const x = (d: typeof e.peak) => (d.usd < 0 ? { usd: m2(d.usd), from_utc: d.from, low_utc: d.t } : null);
      return { closed: x(e.closed), below_best_balance: x(e.below), below_best_balance_inside_minute: x(e.belowIn), equity_peak_to_low: x(e.peak), equity_peak_to_low_inside_minute: x(e.peakIn), most_lots_open_at_once: m2(e.mostLots), most_lots_utc: e.mostLotsT || null }; };
    const sum = (x: NonNullable<typeof hv>["st"]) => ({ trades: x.n, profit_after_cost: m2(x.profit), lots: m2(x.lots), average_lot: Math.round(x.avgLot * 1000) / 1000, spread_fees_usd: m2(x.fees), before_cost: m2(x.profit + x.fees),
      worst_day: x.worstDay ? { day: x.worstDay.day, usd: m2(x.worstDay.usd) } : null, losing_days: x.losingDays, trading_days: x.days, cut_by_3pct: x.cut, not_placed: x.skipped, drawdowns: eq(x.eq) });
    return {
      page: "Golden Harvest (/golden-harvest)", period: g.dayLabel, calculated_at: new Date().toISOString(),
      lots_line: hv?.line ? lotsJson({ id: "", mode: hv.line.mode, acct: HV_SPEC.acct, lot: new Map(), skip: new Map(), line: hv.line }) : "page",
      basis: "Golden Map exit, after $17 a lot round trip; trades by entry; equity = closed balance + open trades at every 1-minute close and at the worst price inside the minute; the part out at the first target (Run / Split 50 %, Guard 30 %) closed at that minute",
      lot_plan: { golden_grid_base: HV_LOTS.gate, top: sw.hp1 ? HV_NEW.top : HV_LOTS.top, core: HV_LOTS.core, wide: HV_LOTS.wide, test: HV_LOTS.test, max_risk_a_trade_pct: 3,
        new_plan_24dec: { item1_top_at_0_25: sw.hp1, item2_reclaim_m5_m6_line_at_0_3: sw.hp2, item3_reclaim_new_york_no_extra_lot: sw.hp3, item4_signal_steers_120_min: sw.hp4, hour_lots_24dec: sw.hl,
          rules: `item 1: Top at ${HV_NEW.top} (was ${HV_LOTS.top}); item 2: the Community view's Reclaim M5-M6 line (10:00-17:59 PKT) at ${sw.hrm45 ? HV_NEW.rm45 : HV_NEW.rm} or the trade's Golden Grid lot on Harvest if larger, result = the Golden Map of the Golden Grid row, the Reclaim M5-M6 list dropped (its other trades at the Golden Grid lot); item 3: the Reclaim New York test dropped (taken only as a Golden Grid trade); item 4: a Community view signal (Top or the Reclaim M5-M6 line) steers every trade but Top for ${HV_NEW.steerMin} minutes after its entry minute, same side x${HV_NEW.same}, against x${HV_NEW.against}, the latest signal only, a trade in the signal's own minute not changed by it; item 5: the factors multiplied, rounded down once to 0.01 (at least 0.01), 3% cap on the starting balance, Core 0.2 at 05:00-08:59 PKT and Break M5 at 0.1 stay`,
          item4_since_26_oct: hvSteerCount(g, src, sw) } },
      switch_board: Object.fromEntries(HV_FAMILIES.map(([fam, , l]) => [fam, Object.fromEntries(l.map(([k, n]) => [n, sw[k] ? "on" : "off"]))])),
      // 28 Dec (team note 1): Move-day targets on Harvest's Golden Grid trades, its settings, and with / without by day on request
      move_day_targets: { on: sw.md, settings: { score_line: 0.2, first_target_usd: HV_MD.mdU, stop_to_entry_after_usd: HV_MD.mdS, entries_before_pkt: "18:00", live: "28 and 12 from the open of Mon 28 Dec (27 Dec 23:00 UTC)" }, acts_on: "Bounces and Reclaims M1-M6 of Harvest's Golden Grid trades; signals, tests, breakouts and every lot as they are; the demo account takes the same exits",
        ...(asked(a.move_day_paper) ? { paper: HV_MD_FORMS.map((F) => { const M = hvMdPaper(data, src, sw, per, g.from, g.to, F.k); const wd = (w: { day: string; usd: number } | null) => (w ? { day: w.day, usd: m2(w.usd) } : null);
          return { form: M.label, lots: "its lot plan (3 % cut), after cost", board: { total: m2(M.total.with), trades: M.trades.with, losing_days: M.losing.with, worst_day: wd(M.worst.with) }, paper: { total: m2(M.total.without), trades: M.trades.without, losing_days: M.losing.without, worst_day: wd(M.worst.without) }, trades_changed: M.total.n,
            by_day: M.days.filter((d) => d.n > 0 || Math.abs(d.with - d.without) >= 0.005).map((d) => ({ day: d.day, trades_changed: d.n, board: m2(d.with), paper: m2(d.without) })) }; }) } : {}) },
      hold_a_quarter: !asked(a.quarter_paper) ? "off; every form: ask with quarter_paper: true (a few seconds)" : (() => { const P = qInPeriod(rec);
        return quarterJson({ P, T: sizeTrades(P, 1, HV_ACCT, "none", true).T, line: (p) => acctLine(p, HV_SPEC, "ladder", data.four), elig: (x) => (tier.get(x.key) ?? 0) === 0 }, data.four, data.d1, boOpens(data), [Q_FORMS[0], Q_NO_BO, ...Q_FORMS.slice(1)], qDay(a.quarter_entry)); })(),
      switches_changed_from_default: (Object.keys(HV_SW) as HvKey[]).filter((k) => sw[k] !== board[k]),
      at_lot_plan: hv ? { ...sum(hv.st), won: hv.won, lost: hv.st.n - hv.won, win_rate_pct: hv.st.n ? Math.round((hv.won / hv.st.n) * 1000) / 10 : null } : null,
      parts: hv ? Object.fromEntries(HV_PART.map((p, k) => [p, { trades: hv.parts[k].n, lots: m2(hv.parts[k].lots), profit_after_cost: m2(hv.parts[k].usd), won: hv.parts[k].won }])) : null,
      by_week: hv ? [...hv.weeks.map((w) => ({ week_of: w.k, trades: w.n, lots: m2(w.lots), profit_after_cost: m2(w.usd), worst_day: w.worstDay ? { day: w.worstDay, usd: m2(w.worst) } : null })),
        { week_of: "TOTAL", trades: hv.st.n, lots: m2(hv.st.lots), profit_after_cost: m2(hv.st.profit), worst_day: hv.st.worstDay ? { day: hv.st.worstDay.day, usd: m2(hv.st.worstDay.usd) } : null }] : [],
      account_50000: hv ? { note: "17 Dec part 2: $50,000 at 1.25 x the lot plan from the period start, no compounding; 1.25 x each trade's plan lot rounded down to 0.01 (e.g. Golden Grid 0.06, aligned 0.08; Top 0.31 with the 24 Dec item 1, else 0.62; Core 05:00-08:59 PKT 0.25), tests 0.12; account stop on equity: close all, cancel pending orders, stop the bot, alert (the demo account EA does it itself from 28 Dec, also the day-end close at 16:45 New York, on an early-close day 15 minutes before the end of trading; these are the figures on the record)",
        account: HV_ACCT, multiplier: HV_X, ...sum(hv.acc), stop: { highest_closed_balance: m2(hv.stop.hi), closed_balance_now: m2(hv.stop.now), floor: hv.stop.floor, floor_away: m2(hv.stop.floorAway), ten_pct_level: m2(hv.stop.ten), ten_pct_away: m2(hv.stop.tenAway),
          lowest_equity: m2(hv.stop.lowest), lowest_equity_utc: hv.stop.lowestT || null, closest_to_ten_pct_stop: { usd_above: m2(hv.stop.near10.usd), utc: hv.stop.near10.t || null, highest_closed_then: m2(hv.stop.near10.hi) }, touched: hv.stop.touched } } : null,
      // 24 Dec (account option note): the $50,000 account card, Fixed / Ladder / Weekly (Fixed = 1.25 x the lot plan) from the period start
      account_lines: per.length ? acctLinesJson(per, HV_SPEC, data.four) : null,
      fourth_day: hv ? fdJson(hv.T, data.d1, !!sw.day4) : null,
      room_rule: { on: !!sw.room, acts_on: "the Ladder line of the $50,000 account card and the demo account only", size: sw.room && sw.size ? ROOM_SET.size : 1, ...roomRuleJson(per.length ? acctLine(per, HV_SPEC, "ladder", data.four) : null, ROOM_SET) },
      one_more_day: hv ? omdJson(hv.T, data.d1, !!sw.omd, cardDay(Date.now())) : null,
      // 2 Jan 2027 (team note, part A): the lot cards with their guard
      lot_cards: { on: Object.fromEntries(LOT_KEYS.map((k) => [LOT_NAME[k], sw[k]])), settings: { limits_by_balance: LOT_SET.limits.map(([b, n]) => ({ balance_from: b, lots: n })), grid_lots: LOT_SET.gx, reclaim_24h: LOT_SET.r24, three_breakouts: LOT_SET.bo3, macd: LOT_SET.m4l },
        rule: "on its Golden Grid trades only; a raise counts only while fewer lots than the limit are open on that side (closed balance at the trading-day start); factors multiplied with all others and the Ladder step, rounded down once; the 7% side limit reads the lot without them",
        ...(asked(a.lot_cards) && hv ? { trades: lotRows(hv.T).slice(0, 400).map((r) => ({ key: r.key, entry_utc: new Date(r.s0 * 60000).toISOString(), side: r.dir === 1 ? "buy" : "sell", place_24h: r.p == null ? null : Math.round(r.p * 1e4) / 1e4, breakouts_open: r.n, turn_4h: r.s ? { side: r.s > 0 ? "up" : "down", age_minutes: r.age } : null, lots_open_side: r.open, limit: r.limit, factors: Object.fromEntries(LOT_KEYS.filter((k) => r.f[k] != null).map((k) => [LOT_NAME[k], Math.round(r.f[k]! * 1e4) / 1e4])), lot: r.lot, ...(r.run ? { open: true } : {}) })) } : { trades: "ask with lot_cards: true" }) },
      // 24 Dec new lot plan, item 7: on paper since 26 Oct (no trade changes): the plan as before, two half-lot lines, the Rebound two-close stop
      paper_lines_since_26_oct: a.paper_lines === "yes" ? HV_PAPER.map((q) => { const h = hvStats(hvPaperRun(data, src, sw, q.k, hvGolden(data, sw, "all", "2026-10-26", "")), data.four, tier); return { line: q.label, ...(h ? sum(h.st) : {}) }; }) : "ask with paper_lines: yes (an engine run, a few seconds)"
    };
  }
  if (name === "golden_signals") {
    const data = await toolData(pub, a);
    if (data.error) throw new Error(data.error);
    const fromMs = f ? Date.parse(f) : CHECK_FROM, toMs = t ? Date.parse(t) : CHECK_TO;
    // 23 Dec: the M15 filter as the page opens (M15_DEFAULT: on for the Wide tier, the two tests on paper)
    const m15 = a.switch_m15_wide == null && a.switch_m15_reclaim_ny == null && a.switch_m15_break_m5 == null ? null : { wide: oo(a.switch_m15_wide, m15On(data, Infinity) ? "on" : "off"), rny: oo(a.switch_m15_reclaim_ny, M15_DEFAULT.rny ? "on" : "off"), bm5: oo(a.switch_m15_break_m5, M15_DEFAULT.bm5 ? "on" : "off") };
    // 24 Dec (compounding option): lots = fixed / ladder / weekly - every signal and test at its lot on that line of the account card
    const sgSrc = planSources(data), inSg = (x: { s0: number }) => x.s0 >= fromMs / 60000 && x.s0 < toMs / 60000;
    const lm = lotsArg(a.lots), sgPlan = lm ? lotPlan(signalsAcctTrades(sgSrc, String(a.lots_tests ?? "yes").trim().toLowerCase() !== "no").filter(inSg), SG_SPEC, lm, data.four, lm) : null;
    const rep = signalsReport(data, fromMs, toMs, undefined, m15, sgPlan);
    const fig = (x: ReturnType<typeof signalsReport>["wideTier"]) => ({ ...x, weeks: { ...x.weeks } });
    const want = typeof a.list === "string" ? LISTS.find((l) => l.toLowerCase() === a.list!.toString().trim().toLowerCase()) : undefined;
    const wantCommunity = typeof a.list === "string" && a.list.trim().toLowerCase() === "old community";
    const wantView = typeof a.list === "string" && a.list.trim().toLowerCase() === "community";
    const sec = typeof a.section === "string" ? (["Early", "Community", "Night"] as const).find((k) => k.toLowerCase() === String(a.section).trim().toLowerCase()) : undefined;
    const n = rowsWanted(a.rows);
    const row = (x: Signal) => ({ key: x.key, time_utc: x.t0, section: x.section, play: x.play, chart: x.tf, side: x.side, zone: x.zone, entry: x.entry, result: x.net, golden_map_result: x.mapNet, golden_map_exit: x.mapHow || null, exit_utc: x.exitIso, double: x.double,
      tiers: [x.top && "Top", x.core && "Core", x.wide && "Wide"].filter(Boolean), confirmed: x.confirmed, tier: x.tier, tier_lot: x.tierLot, tier_result: x.tierNet, golden_map_tier_result: x.mapTierNet, bot_paused: x.paused });
    // 16 Dec: the Golden Map result of the same signals (results above = Run, the play's own exit)
    const mf = (x: ReturnType<typeof signalsReport>["wideTier"]) => ({ signals: x.n, wins: x.wins, losses: x.losses, win_rate: x.winRate, total: x.total, deepest_drop: x.drop.amount });
    const listRows = want ? (sec ? rep.lists[want].sec[sec].signals : rep.lists[want].signals) : [];
    const wantTest = typeof a.list === "string" ? [...rep.tests, ...rep.paper].find((x) => x.name.toLowerCase() === String(a.list).trim().toLowerCase()) : undefined;
    // 24 Dec (account option note): the $50,000 account card at a quarter of the page lots, with and without the three tests
    const sgAcct = (tests: boolean) => { const T = signalsAcctTrades(sgSrc, tests).filter(inSg); return T.length ? acctLinesJson(T, SG_SPEC, data.four) : null; };
    return r2({ period: { from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), ...rep.period }, lots_line: lotsJson(sgPlan), tier_lots: rep.lots,
      hold_a_quarter: !asked(a.quarter_paper) ? "off; every form: ask with quarter_paper: true" : (() => { const P = qInPeriod(signalsAcctTrades(sgSrc, true));
        return quarterJson({ P, T: sizeTrades(P, 1, 0, "none").T, line: (p) => acctLine(p, SG_SPEC, "ladder", data.four) }, data.four, data.d1, boOpens(data), Q_FORMS.filter((q) => q.k === "6h_clock"), qDay(a.quarter_entry)); })(),
      account_lines: { lots: "a quarter of the page lots: Top 0.5, Core 0.25, Wide 0.12; tests Reclaim M5-M6 0.25, Reclaim New York and Break M5 0.12", with_tests: sgAcct(true), without_tests: sgAcct(false) },
      lists: Object.fromEntries(LISTS.map((l) => [l, fig(rep.lists[l].fig)])), wide_tier_lot: fig(rep.wideTier),
      doubles_in_core: rep.lists.Core.signals.filter((x) => x.double).length,
      result_is: "Run (the play's own exit), one lot after the $17 cost; golden_map = the same signals with the Golden Map exit",
      golden_map: { lists: Object.fromEntries(LISTS.map((l) => [l, mf(rep.lists[l].mapFig)])), wide_tier_lot: mf(rep.wideTierMap), golden_gate: { one_lot: mf(rep.gg.mapOneLot), lot_used: mf(rep.gg.mapLotUsed) }, golden_harvest: mf(rep.harvest.map),
        sections: Object.fromEntries(LISTS.map((l) => [l, Object.fromEntries((["Early", "Community", "Night"] as const).map((k) => [k, mf(rep.lists[l].sec[k].mapFig)]))])),
        community: { one_lot: mf(rep.communityFig.mapOneLot), tier_lot: mf(rep.communityFig.mapTierLot) }, tests: rep.tests.map((x) => ({ test: x.name, at_test_lot: mf(x.mapTestLot), one_lot: mf(x.mapOneLot) })),
        all_signals_and_tests: { at_lots: mf(rep.together.mapAtLot), one_lot: mf(rep.together.mapOneLot) } },
      golden_gate: { one_lot: fig(rep.gg.oneLot), lot_used: fig(rep.gg.lotUsed) },
      // Golden Harvest (demo account 7): every Golden Gate trade at 0.05; a signal once at Top 0.5 / Core 0.2 / Wide 0.1, a test at 0.1; Reclaim x zone-size lot
      golden_harvest: fig(rep.harvest.run),
      // 18 Dec v4 item 9: Golden Harvest's Golden Grid trades follow the new switches (signals as now); paper lines (data only)
      new_switches_paper: { note: "18 Dec v4 item 9: the new switches (Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound 3-zone target) act on Golden Harvest's Golden Grid trades only; the signals keep the present rules. Below: each list at its tier lot and Golden Harvest, Golden Map after cost, now and with the new switches (off, not traded)",
        lists: Object.fromEntries((["Top", "Core", "Wide"] as const).map((l) => { const o = rep.newSwitches[l], sm = (x: typeof o.now) => ({ profit: x.total, worst_drawdown: x.drop.amount, worst_day: x.days.worst ? { day: x.days.worst[0], usd: x.days.worst[1] } : null, losing_days: x.days.losing, signals: x.n });
          return [l, { tier_lot: o.lot, now: sm(o.now), with_new_switches: sm(o.withNew), difference: o.withNew.total - o.now.total }]; })),
        golden_harvest: (() => { const sm = (x: typeof rep.harvest.map) => ({ profit: x.total, worst_drawdown: x.drop.amount, worst_day: x.days.worst ? { day: x.days.worst[0], usd: x.days.worst[1] } : null, losing_days: x.days.losing, trades: x.n });
          return { live_item9_grid_trades_switched: sm(rep.harvest.map), before_item9: sm(rep.harvestBefore.map), paper_switches_on_all_trades: sm(rep.harvestPaper.map) }; })() },
      sections: Object.fromEntries(LISTS.map((l) => [l, Object.fromEntries((["Early", "Community", "Night"] as const).map((k) => [k, fig(rep.lists[l].sec[k].fig)]))])),
      community: { one_lot: fig(rep.communityFig.oneLot), tier_lot: fig(rep.communityFig.tierLot), note: "the OLD Community view (Core 09:00-17:59 PKT, Run exit); the view now is community_view" },
      // 23 Dec: the Community view now - Top and the Reclaim M5-M6 line, 10:00-17:59 PKT, Golden Map exit after $17 a lot
      community_view: (() => { const V = rep.view, vfm = (x: { one: typeof V.both.one; tier: typeof V.both.one }) => ({ one_lot: fig(x.one), tier_lots: fig(x.tier) });
        return { note: "Two lines 10:00-17:59 PKT (05:00-12:59 UTC): Top (Top · Confirmed = a Top signal with a double) and Reclaim M5-M6 (the first taken Reclaim M5 or M6 of a move: same side, more than 5 minutes after the Reclaim M5/M6 before it on that side, either chart, any hour; same minute: the M6; from the Golden Grid rows). Totals, days and weeks on the Golden Map exit, after $17 a lot. old_view = Top and Core 09:00-17:59 PKT (until 23 Dec). paper = worked out, not applied. Rows: list=Community (old view rows: list=Old community)",
          lots: V.lots, together: vfm(V.both), top: { ...vfm(V.top), confirmed: V.top.signals.filter((x) => x.double).length }, reclaim_m5_m6: vfm(V.reclaim), old_view: vfm(V.old),
          paper: V.paper.map((p) => ({ key: p.key, what: p.label, ...vfm(p), change_one_lot: p.one.total - V.both.one.total, change_tier_lots: p.tier.total - V.both.tier.total })) }; })(),
      // 15 Dec: the three tagged tests (apart from the signals) and all signals and tests together
      tests: rep.tests.map((x) => ({ test: x.name, hours: x.hours, what: x.what, test_lot: x.lot, at_test_lot: fig(x.testLot), one_lot: fig(x.oneLot), golden_map_at_test_lot: mf(x.mapTestLot), golden_map_one_lot: mf(x.mapOneLot), with_the_tide_and_quiet: x.tagged ? { signals: x.tagged.n, golden_map_at_test_lot: mf(x.tagged.mapTestLot) } : null })),
      // 22 Dec item 17: paper lists (data only, not traded) and the Wide-only signals with the Guard exit
      // 23 Dec "Signals M15 filter": what it held back, with and without it (Golden Map after cost), day by day
      m15_filter: (() => { const M = rep.m15, sm = (x: typeof M.one.withF) => ({ signals: x.n, profit: x.total, worst_drawdown: x.drop.amount, losing_days: x.days.losing });
        const dayT = (w: typeof M.one.withF, o: typeof M.one.withF) => [...new Set([...w.days.list, ...o.days.list].map((d) => d.day))].sort().map((d) => ({ day: d, with: w.days.list.find((x) => x.day === d)?.total ?? 0, without: o.days.list.find((x) => x.day === d)?.total ?? 0 }));
        return { note: "Wide-tier signals (not Top, not Core) whose last closed M15 candle at the entry minute closed against their side of the M15 EMA 50 (reason 'M15 against'); only left out: no other signal is let in, no limit or count changes; Golden Grid and Golden Harvest unchanged",
          wide_signals: M.set.wide ? "on" : "off", reclaim_new_york_test: M.set.rny ? "on" : "paper", break_m5_test: M.set.bm5 ? "on" : "paper", wide_lot: M.lotWide,
          wide_list_one_lot: { with_filter: sm(M.one.withF), without: sm(M.one.without) }, wide_list_tier_lot: { with_filter: sm(M.tier.withF), without: sm(M.tier.without), by_day: dayT(M.tier.withF, M.tier.without) },
          held_back: M.held.map((x) => ({ time_utc: x.t0, play: x.play, chart: x.tf, side: x.side, entry: x.entry, reason: "M15 against", golden_map_one_lot: x.mapNet, golden_map_tier_lot: x.mapTierNet, exit: x.mapHow || null })),
          tests: rep.tests.filter((x) => x.m15).map((x) => ({ test: x.name, applied: x.m15!.on, held_back: x.m15!.held.length, with_filter: sm(x.m15!.withF), without: sm(x.m15!.without),
            held_list: x.m15!.held.map((y) => ({ time_utc: y.t0, chart: y.tf, side: y.side, golden_map_at_test_lot: y.mapLotNet })) })) }; })(),
      paper_lists: rep.paper.map((x) => ({ list: x.name, hours: x.hours, what: x.what, one_lot: fig(x.oneLot), golden_map_one_lot: mf(x.mapOneLot) })),
      wide_only_guard_exit: { signals: rep.wideGuard.n, one_lot: fig(rep.wideGuard.oneLot), tier_lot: fig(rep.wideGuard.tierLot), golden_map_one_lot: mf(rep.wideGuard.mapOneLot) },
      all_signals_and_tests: { at_lots: fig(rep.together.atLot), one_lot: fig(rep.together.oneLot), most_open: rep.together.open, note: "Bounce and Rebound signals = the Wide list at the tier lot (Top 2 / Core 1 / Wide 0.5); Reclaim M5-M6 at the Core lot; the other tests at 0.5 lot" },
      rows: wantTest ? wantTest.signals.slice(0, n).map((x) => ({ key: x.key, time_utc: x.t0, test: x.test, play: x.play, chart: x.tf, side: x.side, zone: x.zone, entry: x.entry, exit_utc: x.exitIso, result: x.net, golden_map_result: x.mapNet, result_1_lot: x.net, result_test_lot: x.lotNet, golden_map_1_lot: x.mapNet, golden_map_test_lot: x.mapLotNet, golden_map_exit: x.mapHow || null, tag: x.tag || null, tide: x.tide, h1_adx: x.adx })) : wantView ? rep.view.both.signals.slice(0, n).map((x) => ({ key: x.key, time_utc: x.t0, line: x.line, label: x.label, play: x.play, chart: x.tf, side: x.side, zone: x.zone, entry: x.entry, exit_utc: x.exitIso, golden_map_1_lot: x.mapNet, golden_map_exit: x.mapHow || null, lot: x.lot, golden_map_at_lot: x.mapLotNet, double: x.double })) : wantCommunity ? rep.community.slice(0, n).map((x) => ({ ...row(x), label: x.label, lot: x.lot, result_at_lot: x.lotNet, golden_map_at_lot: x.mapLotNet })) : listRows.slice(0, n).map(row) });
  }
  if (name === "golden_demos") return r2(await goldenTool(pub, a));
  if (name === "golden_dashboard") return r2(await dashboardTool(pub, a, db));
  if (name === "replay" || name === "product_switches") return await replayTool(name, a, pub);   // prices kept at 3 places, as the replay page
  if (name === "history_page") return r2(await historyTool(pub, a));
  if (name === "zones") return zonesTool(db, pub, a);
  if (name === "mt5_account") return mt5Read(a);
  throw new Error(`unknown tool: ${name}`);
}

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

// answers kept for a minute (see tools/call), shared by every request of this server process
const ANSWERS: Map<string, { at: number; snap: string; text: string }> = ((globalThis as { __mcpAnswers?: Map<string, { at: number; snap: string; text: string }> }).__mcpAnswers ??= new Map());

// 28 Dec: the tools that work on the whole Golden copy run one after the other. Each needs 0.3 - 1 GB while it works; eleven at once
// filled the site's memory at 10:36 UTC and the site (and the demo feed with it) was away for two minutes. The server works on one
// question at a time anyway, so nobody waits longer. A question that hangs holds the line for one minute at most.
const HEAVY = new Set(["golden_demos", "golden_dashboard", "golden_harvest", "golden_signals", "product_switches", "replay", "history_page", "trade_results"]);
// 31 Dec: the tools whose figures are worked out with the switches of now, or with trades = booked (booked.ts)
const NOW_OR_BOOKED = new Set(["golden_demos", "golden_dashboard", "golden_harvest", "golden_signals", "replay"]);
const LINE = ((globalThis as { __mcpLine?: { p: Promise<unknown> } }).__mcpLine ??= { p: Promise.resolve() });
function inLine<T>(name: string, run: () => Promise<T>): Promise<T> {
  if (!HEAVY.has(name)) return run();
  const mine = LINE.p.then(run);
  let t: ReturnType<typeof setTimeout> | undefined;
  LINE.p = Promise.race([mine.then(() => undefined, () => undefined), new Promise((r) => { void LINE.p.then(() => { t = setTimeout(r, 60_000); }); })]).then(() => clearTimeout(t));
  return mine;
}

async function handle(db: Db, pub: Db, m: Msg, mine: boolean) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id ?? null, error: { code, message } });
  if (m.id === undefined) return null; // notification: nothing to answer
  switch (m.method) {
    case "initialize": {
      const asked = typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : PROTOCOL;
      return ok({ protocolVersion: asked, capabilities: { tools: {} }, serverInfo: { name: "tradingbotwebsite", version: "1.0.0" },
        instructions: "Read-only data of the trading website: M1 candles, Pine script trades (Golden Bounce / Break / Rebound / Reclaim) and MT5 EA trades, Alexior Research strategies (name, YouTube link, explanation), and the computed numbers of the Golden Gate Updated page (golden_demos) of the history pages such as Touch & Go (history_page), and the economic calendar of the News page (news), and the Golden Signals lists and figures (golden_signals) and the Data Series table (data_series: yields, COT, China gold and every other non-candle series, with the time each number became public) and the Tick Data table (tick_summary: one row per minute summing up the ticks, per symbol, e.g. XAUUSD_DUKA) and the Golden Replay page (replay: days, a day's trades, a trade with its 1-minute candles) and the dashboard's switches of each product (product_switches) - the same figures the pages show - and a read-only live view of the MT5 account on the VPS (mt5_account: balance, positions, deals; it can not trade). Times are UTC." });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: mine ? [...TOOLS, ...MINE_TOOLS] : TOOLS });
    case "tools/call": {
      const name = typeof m.params?.name === "string" ? m.params.name : "";
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      // the two tools of the private page: only with its own key, never kept, and nothing of them in the log. Every other connection does not know them
      if (mine && MINE_TOOLS.some((t) => t.name === name)) { const r = mineTool(name, args); return ok({ content: [{ type: "text", text: r.text }], ...(r.error ? { isError: true } : {}) }); }
      // timing log (22 Dec, speed): site.log gets "[mcp] tool total: golden data / work / answer" for every call
      const timing = { dataMs: 0 }, t0 = performance.now();
      // the same question again within a minute, on the same kept Golden copy: the answer worked out then (22 Dec, speed);
      // only answers that used the Golden copy are kept (candles, news ... are always read fresh)
      // (31 Dec: not one from before a switch was turned)
      const ck = `${name}|${JSON.stringify(args)}|${switchMark()}`, snap = goldenSnapReadAt(), hit = ANSWERS.get(ck);
      if (hit && snap && hit.snap === snap && Date.now() - hit.at < 60_000) {
        console.log(`[mcp] ${name} ${Math.round(performance.now() - t0)} ms: same question within a minute, answer kept`);
        return ok({ content: [{ type: "text", text: hit.text }] });
      }
      try {
        if (NOW_OR_BOOKED.has(name) && name !== "golden_dashboard") checkTrades(args);
        const out = await inLine(name, () => toolTimer.run(timing, () => callTool(db, pub, name, args)));
        const t1 = performance.now();
        // 17 Dec (B4): every answer says when it was worked out (UTC)
        const stamped = isoAll(out && typeof out === "object" && !Array.isArray(out) ? { calculated_at: new Date().toISOString(), ...(NOW_OR_BOOKED.has(name) && args.source !== "demo" ? { worked_out_with: WORKED_OUT(args) } : {}), ...(out as Record<string, unknown>) } : { calculated_at: new Date().toISOString(), data: out });
        const text = JSON.stringify(stamped);
        console.log(`[mcp] ${name} ${Math.round(performance.now() - t0)} ms: golden data ${timing.dataMs} ms, work ${Math.round(t1 - t0 - timing.dataMs)} ms, answer ${Math.round(performance.now() - t1)} ms, ${text.length} chars`);
        if (timing.dataMs > 0 && snap) {
          if (ANSWERS.size >= 200) ANSWERS.clear();
          ANSWERS.set(ck, { at: Date.now(), snap, text });
        }
        return ok({ content: [{ type: "text", text }] });
      } catch (e) {
        console.log(`[mcp] ${name} failed after ${Math.round(performance.now() - t0)} ms`);
        return ok({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    default:
      return err(-32601, `method not found: ${m.method}`);
  }
}

export async function POST(request: Request) {
  const token = process.env.MCP_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "MCP_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 503 });
  const who = access(request, token);
  if (!who) return Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });

  let body: Msg | Msg[];
  try { body = JSON.parse(await request.text()); } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, { status: 400 });
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const pub = pubKey ? createClient(url, pubKey, { auth: { persistSession: false } }) : db;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(db, pub, m, who === "mine")))).filter(Boolean);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(db, pub, body, who === "mine");
  return out ? Response.json(out) : new Response(null, { status: 202 });
}

// stateless server: no event stream, no sessions
export async function GET() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
export async function DELETE() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
