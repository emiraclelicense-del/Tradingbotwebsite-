// The connector's golden_dashboard tool (18 Dec design, Part 6): the Golden Dashboard, the website's opening page, section by
// section with the SAME numbers the page shows (the page and this tool use the same code: app/dashboard/data.ts).
import { BO_LEVELS, BO_MARKS, boMarks, boStats } from "../../golden-breakout/breakout";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COST, GRID_BASE_LOT, loadGolden, periodRange, type DayMode, type LiveBar, type GoldenData } from "../../golden-demos/engine";
import { LOTS_ARG_DESC, lotsArg, lotsJson } from "../../golden-demos/acct-lines";
import { asBooked, toolData } from "./booked";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../../trading-day";
import { qLotOf } from "../../golden-demos/quarter";
import { DEFAULT_FILTERS, DOTS, EXITS, PARTS, PRODUCTS, SHORT, closedOf, gridOf, oneName, planProds, productOf, signalsProd, harvestProd, statOf, todayStart, type CT, type ExitK, type Filters, type Product, type Stat } from "../../dashboard/model";
import { BT_YEARS, VERSIONS, dailyOf, summaryOf, switchesOf, vStat, type SwDay, type VDay, type VStat } from "../../dashboard/versions";
import { FILE_STATES_END, LIVE_START, liveVersions } from "../../dashboard/versions-live";
import { readVersionsFiles } from "../../dashboard/versions-files";
import { loadHighNews, timeData, type Group } from "../../dashboard/data-time";
import { conditionsData, loadZoneTouches } from "../../dashboard/data-cond";
import { exitsData, type Agg } from "../../dashboard/data-exits";
import { loadZoneRows, zonesData } from "../../dashboard/data-zones";
import { signalsData, testsProd } from "../../dashboard/data-signals";
import { dayData } from "../../dashboard/data-day";
import { FIRST_DAY, chartDays, dayChart } from "../../dashboard/day-chart";
import { combosData, MIN_DAYS, MIN_TRADES, type Combo } from "../../dashboard/data-combos";
import { causeText, loadRowChanges, riskData, type Causes } from "../../dashboard/data-risk";
import { COMPARE_NOTE, compareJson } from "../../demo-accounts/follow";
import { loadCompare } from "../../demo-accounts/follow-data";
import { dayLine, resultsData, rowParts, timeframesData, todayData, todayResults, todayTiles, type TfCell } from "../../dashboard/data";
import { tfName } from "../../dashboard/ui-text";
import { hvSw } from "../../golden-harvest/harvest";
import { planSourcesWith } from "../../golden-signals/report";
import { setOfText } from "../../switch-cards/short";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;
const SECTIONS = ["today", "results", "versions", "timeframes", "time", "conditions", "switches", "exits", "zones", "signals", "risk", "combinations", "day"] as const;
const READY = ["today", "results", "versions", "timeframes", "time", "conditions", "switches", "exits", "zones", "signals", "risk", "combinations", "day"];
const DAYS = ["today", "yesterday", "week", "lastweek", "7", "14", "month", "lastmonth", "all"] as const;

export const DASH_TOOL = {
  name: "golden_dashboard",
  description: "Golden Dashboard, the website's opening page (/, 18 Dec design): every statistic of Golden Grid, Golden Signals or Golden Harvest (one product at a time, at its own lots and exit) with the SAME numbers the page shows. Built section by section: "
    + `ready now: ${READY.join(", ")}; coming in the design's order: ${SECTIONS.filter((x) => !READY.includes(x)).join(", ")}. `
    + "today = section A, the page's Results tab with the period Today (21 Dec: one Today page, no Live tab): closed today by exit time, open now at the last 1-minute close, if closed now, at the stops, the three product cards, today's results (trades entered today: trades, closed, open, won, lost, win rate, biggest loss, the day's low and high with their minute, by play, skipped today with would have won / lost and the skips saved), lots open, open trades, today's closed trades, the whole day and the open profit minute by minute, the dot hour by hour. "
    + "timeframes = section C for a period: the play x chart heat map (trades, total, per trade, win rate, profit factor; under 30 trades marked few), the 10 best and 10 weakest play + chart pairs by total and by per trade (30 trades or more), and the standard stat block of every chart for all plays and each play. "
    + "time = section D for a period: profit by hour of entry (PKT, 24 hours) for all plays and each play with the team's part of the day; the standard stat block by session, by part of the day, by weekday, High-news days (USD, the News page) against other days, the minutes from the entry to the nearest High release, and the Fed day / the day after / other days. "
    + "conditions = section E for a period: the nine dots as a 3 x 3 map (came from x now: profit a trade, trades, days, total; few under 30), and the standard stat block by the market's size before the day (5-day range % of price, thirds), tide 0-4, H1 ADX band, the day's run from the 18:05 New York open in H1 ATRs (trade's direction), H1 structure with / against and hours since its turn, aligned charts 0-10, zone size (entry to stop $), the zone's touch count (zones log, from 17 Dec) and the H1 ATR band (thirds of the 60 days before). "
    + "exits = section G for a period: the Golden Map's choices (Run, Strike, Guard ...) by play with the result of each, every exit compared by play, the first target (hit %, average minutes to the hit), and the moves while open from the 1-minute candles (best / worst move and open profit given back before the exit, averages a trade at the lot used). "
    + "zones = section H for a period (zones marked in it, from the zones log): zones per chart and per day, reached %, traded / skipped / missed / never reached / no script data by play and by chart, and for the skipped and missed zones the best gold-price move in the 4 hours after and how many would have reached the row's first target. "
    + "signals = section I for a period: the standard stat block of Top, Core and Wide (tier lots), all signals, each of the three tests (lot 0.5) and Golden Harvest (its own lots), Golden Map exit; then for all signals, the tests and Golden Harvest: by part of the day, by play and by dot. "
    + "risk = section J for a period: the risk tiles (deepest fall minute by minute with open trades, below the best closed balance, closed drawdown, worst day, most lots open at once with the time, open risk now at the stops, losing days and weeks), the live demo account of the product (Grid = account 5, Signals = 6, Harvest = 7) against the script by day and week with the gap split into slippage, missed trades, lot and demo-only trades, its open risk as % of the balance and the distance to the account stop, the change-watch flags (daily trend turned: EMA 20 / EMA 50 of the daily closes with the distance every day), data health (last row received, zones logged, taken trades without an exit), the drawdowns of the closed balance with the time to the next high, the longest losing runs in trades and days, and the 10 worst days and weeks with what lost (play, chart, dot, hour PKT). "
    + "combinations = section K for a period: groups of 2 and of 3 of play, chart, dot and part of the day (PKT) with at least 100 trades on at least 10 days; the luck test by day at ONE lot (each day the group's trades against the average of the other trades of the same day; score = the average day difference / its standard error), the bar sqrt(2 ln N) for N groups, each group past or below it; the two lists (strongest leads, earns less than the rest; a group of 3 inside a listed group of 2 folded under it unless it passes against that parent) and the plain rankings (top 20 by total, per trade, profit factor, the 20 steadiest, the bottom 20, the 10 that improved most / fell most: last 2 weeks against the 6 weeks before, per trade). Leads to test, never rules. "
    + "day = one trading day (parameter day, YYYY-MM-DD, default the last one; with lots = ladder etc. the line starts that day unless days / from / to are given): day_by_minute = the page's card 'The day, minute by minute' for any trading day since 26 Oct 2026, every trade with the open ones: per minute (named by the opening minute of its candle) whole, closed, open, lots buy, lots sell, trades, risk at the stops, the open profit of the buys and of the sells, with high, low and the biggest drop; then (closed trades only) the day's result, trades, lots, cost, the day's drawdown with the open trades and the most lots open, the rows taken / skipped by a rule (each rule counted) / not traded by play, the four plays (standard stat block), every exit compared by play, the dot at each H1 close and the day's trades. "
    + "results = section B for a period (trades by the trading day of their entry, as the Golden Grid page): the standard stat block, the tiles (a day, deepest fall with open trades minute by minute, closed drawdown, below the best balance, worst day), the plain-words leads, every day (balance and the day's lowest equity), every week with its lowest day and TOTAL, the four plays, each play by exit / side / daily trend, trades by result, buy and sell by week, trades a day. "
    + "versions = Golden Grid only, the version row (20 Dec pack): Golden Origin (the page as it runs), Golden Shield, Golden Power and Golden Balance side by side for a period - live (default: the page works Shield / Power / Balance out itself from Golden Origin's trades: R1 daily Supertrend 7/3 trend side, R2 trend switch, R3 S1, R4 Fed day, R5 weekly cap, R7 stand-aside, exits E1-E4) or source=backtest (the team's back-test files 2021-2026, engine zones; year=2021..2026 or all): total at the lot used and at 1 lot, trades, won, win rate, losing days, worst day, weakest week, fall at the day closes, every week (live) / every year, every day (live). "
    + "switches = Golden Grid only, the Switches tab for a version (shield default, power, balance): today's switch states, what each switch did (days closed, trades skipped, net saved = minus what the skipped trades would have made) live and over the six back-test years, and the switch log of the period. "
    + "Trading day = to 17:00 New York, named by the date it ends on; times UTC (PKT = UTC + 5).",
  inputSchema: {
    type: "object",
    properties: {
      section: { type: "string", description: `${SECTIONS.join(", ")} (default today; ready: ${READY.join(", ")})` },
      product: { type: "string", description: "golden_grid (default), golden_signals, golden_harvest or golden_breakout (24 Dec: Golden Breakout, a product of its own: breakouts of the Day / New York / 4-hour value areas at $500 at the first stop; results also lists every breakout with its points a-f, the Golden Grid point and R)" },
      lots: { type: "string", description: LOTS_ARG_DESC + ". The period of the line: the section's period (today for today)" },
      days: { type: "string", description: "results / timeframes: the period - today, yesterday, week (this trading week, from Sunday 17:00 New York), lastweek, 7, 14, month, lastmonth or all (default); or give from / to" },
      from: { type: "string", description: "results: first trading day YYYY-MM-DD" },
      to: { type: "string", description: "results: last trading day YYYY-MM-DD" },
      play: { type: "string", description: "all (default), bounce, break, rebound or reclaim" },
      tf: { type: "string", description: "Charts, comma list, e.g. '1,5,M15,H1' (default all)" },
      side: { type: "string", description: "all (default), buy or sell" },
      session: { type: "string", description: "all (default), asian, london, newyork, or the team's parts of the day (PKT): night (00:00-04:59), early (05:00-08:59), community (09:00-17:59), evening (18:00-23:59)" },
      dot: { type: "string", description: `any (default) or one of the nine dots: ${DOTS.join(", ")} (-> also accepted for →)` },
      exit: { type: "string", description: "golden_map (default), run, strike, split or guard" },
      trades: { type: "string", description: "rules (default: taken with the rules, every day since 26 October 2026 with the switches as they are now, as the page), booked (31 Dec: taken with the rules, each trade as it was decided at its own minute with the switches of that minute, as the demo accounts were sent it), traded (all as traded) or paper (every row)" },
      lot: { type: "string", description: "used (default: the lot each trade had on its product) or one (every trade at 1 lot)" },
      cost: { type: "string", description: "on (default: after $17 a lot) or off" },
      cards: { type: "string", description: "30 Dec: whole cards or parts of the product's short board turned another way for every trade (a what-if, it changes no switch), e.g. 'releases=off' or 'rw=off,mt=off'; golden_grid, golden_harvest or golden_signals. A card = all its parts together. The keys are in product_switches" },
      rows: { type: "number", description: "results: how many trades to list, newest first (default 0, max 3000)" },
      day: { type: "string", description: "day: the trading day YYYY-MM-DD (default: the last trading day, today while it runs)" },
      version: { type: "string", description: "switches: golden_shield (default), golden_power or golden_balance" },
      source: { type: "string", description: "versions / switches: live (default, the team zones since 26 Oct 2026) or backtest (the team's files, engine zones 2021-2026)" },
      year: { type: "string", description: "versions / switches with source=backtest: 2021-2026 or all (default)" },
    },
  },
};

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
const pick = <T extends string>(v: unknown, ok: readonly T[], def: T): T => {
  if (v == null || v === "") return def;
  const hit = ok.find((o) => norm(o) === norm(v));
  if (!hit) throw new Error(`unknown value '${String(v)}': use ${ok.join(", ")}`);
  return hit;
};
const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const tfs = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "all" ? v.split(/[\s,]+/).filter(Boolean).map((x) => {
  const m = /^([mh])?(\d+)$/i.exec(x); if (!m) throw new Error(`unknown chart '${x}'`); return String(m[1]?.toLowerCase() === "h" ? Number(m[2]) * 60 : Number(m[2])); }) : []);
const m2 = (v: number) => Math.round(v * 100) / 100;
const utc = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 16).replace("T", " ") : null);

// today's 1-minute gold candles (the open P/L at the last close); also used by the golden_demos tool
export async function liveToday(pub: Db): Promise<LiveBar[]> {
  const from = new Date(tradingDayStart(tradingDayOf(Date.now()))).toISOString(), out: LiveBar[] = [];
  for (let k = 0; k < 3; k++) {
    const { data: rows, error } = await pub.from("m1_candles").select("t,h,l,c").eq("symbol", "XAUUSD").gte("t", from).order("t").range(k * 1000, k * 1000 + 999);
    if (error || !rows) break;
    for (const x of rows as { t: string; h: number; l: number; c: number }[]) out.push({ m: Math.floor(Date.parse(x.t) / 60000), h: Number(x.h), l: Number(x.l), c: Number(x.c) });
    if (rows.length < 1000) break;
  }
  return out;
}

function filtersOf(a: Record<string, unknown>): Filters {
  const product = (["grid", "signals", "harvest", "breakout"] as Product[])[["golden_grid", "golden_signals", "golden_harvest", "golden_breakout"].indexOf(pick(a.product, ["golden_grid", "golden_signals", "golden_harvest", "golden_breakout"] as const, "golden_grid"))];
  const play = ["all", "bounce", "break", "rebound", "reclaim"].indexOf(pick(a.play, ["all", "bounce", "break", "rebound", "reclaim"] as const, "all")) - 1;
  const dotIn = String(a.dot ?? "").replace(/->/g, "→").trim(), dot = !dotIn || dotIn.toLowerCase() === "any" ? "" : DOTS.find((d) => d.toLowerCase() === dotIn.toLowerCase()) ?? "";
  if (dotIn && dotIn.toLowerCase() !== "any" && !dot) throw new Error(`unknown dot '${dotIn}': use ${DOTS.join(", ")}`);
  const exit = pick(a.exit, ["golden_map", "run", "strike", "split", "guard"] as const, "golden_map");
  return { ...DEFAULT_FILTERS, product, play, tf: tfs(a.tf), side: pick(a.side, ["all", "buy", "sell"] as const, "all"),
    session: pick(a.session, ["all", "asian", "london", "newyork", "night", "early", "community", "evening"] as const, "all"), dot,
    exit: (exit === "golden_map" ? "map" : exit) as ExitK, which: ((x) => (x === "booked" ? "rules" : x))(pick(a.trades, ["rules", "traded", "paper", "booked"] as const, "rules")),
    oneLot: pick(a.lot, ["used", "one"] as const, "used") === "one", cost: pick(a.cost, ["on", "off"] as const, "on") === "on" };
}

const statJson = (s: Stat) => ({ trades: s.n, days_traded: s.days, wins: s.wins, losses: s.losses, win_rate_pct: m2(s.winRate * 100), total: m2(s.total), per_trade: m2(s.perTrade), per_lot: m2(s.perLot),
  average_win: m2(s.avgWin), average_loss: m2(s.avgLoss), profit_factor: s.pf == null ? null : m2(s.pf), biggest_loss: m2(s.biggestLoss),
  closed_drawdown: s.dd < 0 ? { usd: m2(s.dd), from_utc: utc(s.ddFrom), to_utc: utc(s.ddTo) } : null, worst_day: s.worstDay ? { day: s.worstDay.day, usd: m2(s.worstDay.usd) } : null,
  lowest_day: s.lowDay ? { day: s.lowDay.day, usd: m2(s.lowDay.usd) } : null, losing_days: s.losingDays, losing_weeks: s.losingWeeks, weeks_traded: s.weeks,
  share_of_total_pct: s.share == null ? null : m2(s.share * 100), lots: m2(s.lots), spread_fees: m2(s.fees), first_target_hit_pct: s.t1Hit == null ? null : m2(s.t1Hit * 100),
  average_minutes_in_trade: Math.round(s.avgMin), few_trades: s.n < 30 });
const tradeJson = (t: CT) => ({ key: t.r.tk ?? t.r.key, play: SHORT[t.play], chart: tfName(t.tf), side: t.dir === 1 ? "buy" : "sell", ...(t.tier ? { tier: t.tier } : {}),
  entry_utc: utc(t.t0), exit_utc: utc(t.x), trading_day: t.day, lot: m2(t.lot), result_usd: m2(t.v), dot: t.r.h1s?.dot || null,
  // 28 Dec note, part 2: a quarter kept past the first target (alone when it closed on another day than the rest)
  ...(t.q ? { its_quarter_alone: true } : t.r.q ? { quarter: { lot: m2(qLotOf(t.whole ?? t.lot, t.r.q.bk)), first_target_utc: utc(t.r.q.t1 * 60000), ...(t.r.q.why === "open" ? { still_held: true } : { closed_utc: utc(t.r.q.m * 60000), at: t.r.q.px, by: t.r.q.why }) } } : {}) });

// section day: the day asked for, else the last trading day with a price (today while it runs)
const dayOf = (a: Record<string, unknown>, data: GoldenData) => ymd(a.day) || (() => { const d = chartDays(data.four); return d[d.length - 1]; })() || tradingDayOf(Date.now());

// db = the server client (the zones log is not readable with the publishable key)
export async function dashboardTool(pub: Db, a: Record<string, unknown>, db: Db = pub) {
  const section = pick(a.section, SECTIONS, "today");
  if (!READY.includes(section)) return { page: "Golden Dashboard (/)", section, ready: false, note: `This section is not built yet; it comes in the order of the team's design. Ready now: ${READY.join(", ")}.` };
  const f = filtersOf(a);
  const data = await toolData(pub, a);
  if (data.error) throw new Error(data.error);
  // 30 Dec: cards or parts of the short board another way for the product asked for (the other products as they run)
  const ov = f.product === "breakout" ? {} : setOfText(f.product, a.cards, data.swl, data.qsw), asked = Object.keys(ov).length > 0;
  if ("quarter" in ov) throw new Error("Hold a quarter: ask golden_demos with hold_quarter=off, or product_switches for its figures");
  const grid = gridOf(data, false, f.product === "grid" ? ov : {}), p0 = asked && f.product === "harvest" ? harvestProd(data, hvSw(data, ov)) : asked && f.product === "signals" ? signalsProd(planSourcesWith(data, ov), grid) : productOf(f.product, data, grid, false), name = PRODUCTS.find((x) => x[0] === f.product)![1];
  // 24 Dec (compounding option): lots = fixed / ladder / weekly - the product at that line of its account card for the section's period
  const lm = lotsArg(a.lots), lper = (() => { const dF = ymd(a.from), dT = ymd(a.to);
    if (section === "day" && !dF && !dT && a.days == null) { const d = dayOf(a, data); return { ...periodRange("custom", d, d), from: tradingDayStart(d), to: tradingDayEnd(d) }; }
    return periodRange(section === "today" ? "today" : dF || dT ? "custom" : pick(a.days, DAYS, "all"), dF, dT); })();
  const planAll = (P: Partial<Record<Product, ReturnType<typeof productOf>>>) => (lm ? { ...P, ...planProds(P, data, lm, lper.from, lper.to, f.product === "grid" ? ov : {}, false) } : P);
  const p = lm ? planAll({ [f.product]: p0 })[f.product]! : p0;
  const filters = { product: name, play: f.play < 0 ? "all" : SHORT[f.play], charts: f.tf.length ? f.tf.map(tfName) : "all", side: f.side, session: f.session, dot: f.dot || "any",
    exit: EXITS.find((x) => x[0] === f.exit)![1], trades: asBooked(a) ? "booked" : f.which, lot: f.oneLot ? oneName(f.product) : "lot used", cost: f.cost ? "after $17 a lot" : "before cost", ...(asked ? { cards_turned: ov } : {}) };
  const base = { page: "Golden Dashboard (/)", calculated_at: new Date().toISOString(), filters, lots_line: lotsJson(p.plan),
    // 23 Dec (base lot note): the Golden Grid figures are at the base lot 0.1 (its one-lot view at a flat 0.1); Signals and Harvest keep their own lots
    base_lot: { golden_grid: GRID_BASE_LOT, golden_signals: "own tier lots", golden_harvest: "own lot plan", golden_breakout: "$500 at the first stop (lot = 500 / (100 x distance), rounded down to 0.01)" } };

  if (section === "today") {
    const live = await liveToday(pub), d0 = todayStart();
    const prods = { [f.product]: p, ...planAll(Object.fromEntries((["grid", "signals", "harvest", "breakout"] as Product[]).filter((k) => k !== f.product).map((k) => [k, productOf(k, data, grid, false)]))) };
    const days = todayData(prods, f, live, d0), D = days[f.product]!, T = todayTiles(D), bk = D.bk, adj = D.adj;
    const closedJson = (t: ReturnType<typeof todayTiles>, d: (typeof days)[Product]) => ({ usd: m2(t.closed), fully_closed: { trades: t.fullN, won: d!.won, lost: d!.lost, usd: m2(t.fullUsd) }, part_closed: { trades: t.partN, usd: m2(t.partUsd) } });
    const card = (k: Product) => { const d = days[k]!, b = d.bk, q = prods[k]!, t = todayTiles(d), parts: Record<string, number> = {};
      for (const t of d.closed) { const x = t.tier === "Grid" || !t.tier ? "golden_grid" : t.tier === "Test" ? "tests" : "signals"; parts[x] = (parts[x] ?? 0) + 1; }
      return { closed_today: closedJson(t, d), open_now: { trades: b.n, lots_still_open: m2(b.lots.t), usd: m2(t.open), at_the_stops: m2(t.stops), at_first_targets: m2(t.tgt) },
        ...(k === "signals" ? { open_signals: b.rows.map((x) => ({ play: SHORT[x.r.play], chart: tfName(x.r.tf), side: x.r.side.toLowerCase(), tier: q.tier.get(x.r.tk ?? x.r.key) ?? null, lot: m2(x.lot), sent_utc: utc(Date.parse(x.r.rl!.t0)) })) } : {}),
        ...(k === "harvest" ? { closed_parts: parts, note: "Harvest's closed trades are Golden Grid trades plus signals (and tests), at its own lots, so its dollars are not compared with the Golden Grid" } : {}) }; };
    return { ...base, section: "today (A)", trading_day: tradingDayOf(Date.now()), trading_day_start_utc: utc(d0), price_now: bk.px, price_utc: bk.pxT || null,
      tiles: { closed_today: { ...closedJson(T, D), note: "everything taken off since the start of the trading day (17:00 New York): the trades closed in full, by exit time, and the parts of the open trades closed at their first target (Golden Map exit Run / Split 1/2, Guard 30 %), each after its own share of the $17 cost" },
        open_now: { usd: m2(T.open), trades: bk.n, lots_still_open: m2(bk.lots.t), note: "only the part still running, at the last 1-minute close, after the $17 cost of its own lots" },
        if_closed_now: m2(T.closed + T.open),
        at_the_stops: { usd: m2(T.stops), day_then: m2(T.closed + T.stops), at_least: bk.m5n > 0, m5_close_stops: bk.m5n, at_row_stops: m2(T.rowStops), without_stop: bk.noStop, note: "the part still running if every open trade hits its stop (the parts already closed are in closed_today); stops that act on an M5 close (M1-M6, Rebound / Reclaim at entry -/+ $10) can end beyond it; day_then = closed_today + at_the_stops" },
        at_first_targets: { usd: m2(T.tgt), day_then: m2(T.closed + T.tgt), without_target: bk.noTgt, note: "the part still running if every open trade reaches its first target (a trade already past it at the price now), after the $17 cost of its own lots; day_then = closed_today + at_first_targets" } },
      products: Object.fromEntries(PRODUCTS.map(([k, n]) => [n, card(k)])),
      from_stops_to_targets: { at_the_stops: m2(T.stops), now: m2(T.open), at_first_targets: m2(T.tgt), note: "the part still running of the open trades" },
      lots_open: { by_play: Object.fromEntries(SHORT.map((s, i) => [s, { lots: m2(bk.lots.play[i]), trades: bk.byPlay[i] }])), buy: { lots: m2(bk.lots.buy), trades: bk.rows.filter((b) => b.dir === 1).length },
        sell: { lots: m2(bk.lots.sell), trades: bk.rows.filter((b) => b.dir === -1).length }, past_first_target: bk.hitN },
      open_trades: [...bk.rows].sort((x, y) => (y.pl == null ? -Infinity : y.pl + y.banked) - (x.pl == null ? -Infinity : x.pl + x.banked)).map((b) => { const rp = rowParts(b, adj); return { key: b.r.tk ?? b.r.key, ...(b.q ? { quarter_kept_past_first_target: true, lot_of_the_whole_trade: m2(b.whole ?? b.lot) } : {}), play: SHORT[b.r.play], chart: tfName(b.r.tf), side: b.dir === 1 ? "buy" : "sell", tier: p.tier.get(b.r.tk ?? b.r.key) ?? null,
        opened_utc: utc(Date.parse(b.r.rl!.t0)), golden_map_still_running: !!b.r.mo, entry: b.e, stop: b.stopMin ?? b.stop, stop_on_m5_close: b.m5, first_target: b.t1, lot: m2(b.lot), lot_still_open: m2(b.openLot), part_closed_usd: m2(rp.part), open_usd: rp.open == null ? null : m2(rp.open),
        open_before_cost: b.plGross == null ? null : m2(b.plGross), cost: adj ? 0 : -m2(COST * b.lot), trade_usd: b.pl == null ? null : m2(b.banked + b.pl + adj * b.lot), past_first_target: b.hit, first_target_utc: b.hitT ? utc(Date.parse(b.hitT)) : null }; }),
      closed_today: D.closed.map(tradeJson),
      // 21 Dec (Today design): today's results, 3 x 3, by play, skipped today and what the skips saved
      today_results: (() => { const R = todayResults(D, p, f, dayLine(D)), S = R.skip, pt = (x: typeof R.low) => (x ? { usd: m2(x.whole), utc: utc(x.t)!.slice(11) } : null);
        return { note: `the trades entered today (since 17:00 New York), ${f.cost ? "after $17 a lot" : "before cost"}; day's low / high = the whole day (closed today + open now) minute by minute`,
          trades_today: R.trades, closed: R.closed, open: R.open, won: R.won, lost: R.lost, win_rate: R.winRate == null ? null : m2(R.winRate * 100), biggest_loss: m2(R.biggest),
          days_low: R.low ? { ...pt(R.low), minutes_below_zero: R.belowMin } : null, days_high: R.high ? { ...pt(R.high), now: m2(R.now), given_back_from_high: m2(R.now - R.high.whole) } : null,
          by_play: R.plays.map((x) => ({ play: SHORT[x.k], trades: x.n, closed: x.closed, usd: m2(x.usd) })),
          skipped_today: { note: `the rows skipped today by the rules, at 1 lot ${f.cost ? "after the $17 cost" : "before cost"}, at the exit chosen; saved = minus what they would have made together`,
            skipped: S.n, still_running_on_paper: S.running, would_have_won: { trades: S.wonN, usd: m2(S.wonUsd) }, would_have_lost: { trades: S.lostN, usd: m2(S.lostUsd) },
            the_skips_saved: m2(S.saved), most_skipped: S.why.slice(0, 3).map(([k, n]) => ({ rule: k, rows: n })), all_reasons: Object.fromEntries(S.why) } }; })(),
      ...(() => { const L = dayLine(D), ext = (k: "open" | "whole") => { if (!L.length) return null; let lo = L[0], hi = L[0]; for (const x of L) { if (x[k] < lo[k]) lo = x; if (x[k] > hi[k]) hi = x; } return { high: { usd: m2(hi[k]), utc: utc(hi.t)!.slice(11) }, low: { usd: m2(lo[k]), utc: utc(lo.t)!.slice(11) } }; };
        return {
          whole_day_by_minute: { columns: ["utc", "whole", "closed_by_then", "open"], ...ext("whole"), went_below_zero: L.some((x) => x.whole < 0),
            note: "closed today (the trades closed in full and the parts closed by then, each after its own share of the cost) + the part still running, at every 1-minute close from the start of the trading day; a row is named by the opening minute of its candle",
            rows: L.map((x) => [utc(x.t)!.slice(11), m2(x.whole), m2(x.whole - x.open), m2(x.open)]) },
          open_pl_by_minute: { columns: ["utc", "total", "buy", "sell", "buy_trades", "sell_trades"], ...ext("open"),
            note: "the part still running only, after the cost of its own lots: a trade leaves at its exit minute (Golden Map exit: its Golden Map exit minute, as in closed_today); a part closed at its first target leaves at that minute; a row is named by the opening minute of its candle",
            rows: L.map((x) => [utc(x.t)!.slice(11), m2(x.open), m2(x.buy), m2(x.sell), x.buyN, x.sellN]) } }; })(),
      dot_by_hour: grid.h1Dots(d0, Date.now()).map((x) => ({ h1_closed_utc: utc(x.e), dot: x.dot || null })) };
  }

  if (section === "versions" || section === "switches") return { ...base, ...(await versionsSection(section, a, f, data, p)) };

  // timeframes (section C): the play x chart heat map, the rankings of the pairs, the stat block of every chart for each play
  if (section === "timeframes") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), T = timeframesData(p, f, per.from, per.to);
    const cj = (c: TfCell) => (c.n ? { trades: c.n, total: m2(c.total), per_lot: m2(c.perLot), days_traded: c.days, per_day: m2(c.perDay), per_trade: m2(c.perTrade), win_rate_pct: m2(c.winRate * 100), profit_factor: c.pf == null ? "no losses" : m2(c.pf), ...(c.n < 30 ? { few_trades: true } : {}) } : null);
    const pj = (c: TfCell) => ({ pair: `${SHORT[c.play]} ${tfName(c.tf)}`, trades: c.n, total: m2(c.total), per_lot: m2(c.perLot), days_traded: c.days, per_day: m2(c.perDay), per_trade: m2(c.perTrade), win_rate_pct: m2(c.winRate * 100), ...(c.n < 30 ? { few_trades: true } : {}) });
    const tfs = T.tfs.filter((_, i) => T.grid[0][i].n > 0), last = T.grid[0].length - 1;
    return { ...base, section: "timeframes (C)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}`,
      total: m2(T.st.total), trades: T.st.n,
      heat_map: { note: "play x chart: each box = trades, total, per trade, win rate, profit factor; null = no trades; few_trades = under 30",
        rows: Object.fromEntries([1, 2, 3, 4, 0].map((k) => [k ? SHORT[k - 1] : "All plays", { ...Object.fromEntries(tfs.map((tf) => [tfName(tf), cj(T.grid[k][T.tfs.indexOf(tf)])])), "All charts": cj(T.grid[k][last]) }])) },
      rankings: { best_10_by_total: T.rank.bestTotal.map(pj), weakest_10_by_total: T.rank.weakTotal.map(pj), best_10_by_per_trade_30_or_more: T.rank.bestPer.map(pj), weakest_10_by_per_trade_30_or_more: T.rank.weakPer.map(pj) },
      stat_blocks: Object.fromEntries([-1, 0, 1, 2, 3].map((k) => [k < 0 ? "All plays" : SHORT[k], Object.fromEntries([...tfs.map((tf) => [tfName(tf), T.grid[k + 1][T.tfs.indexOf(tf)].ts] as const).filter(([, ts]) => ts.length), ["All charts", T.grid[k + 1][last].ts] as const]
        .map(([n, ts]) => [n, statJson(statOf(ts, T.st.total, f.cost))]))])) };
  }

  // time (section D): by hour of entry, session, part of the day, weekday, news and Fed
  if (section === "time") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), T = timeData(p, f, per.from, per.to, await loadHighNews(pub));
    const gj = (gs: Group[]) => Object.fromEntries(gs.filter((g) => g.ts.length).map((g) => [g.label, statJson(statOf(g.ts, T.st.total, f.cost))]));
    return { ...base, section: "time (D)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}; hours in PKT (UTC + 5)`,
      total: m2(T.st.total), trades: T.st.n,
      by_hour_pkt: { columns: ["hour_pkt", "part_of_day", "trades", "all_plays", ...SHORT], rows: T.hours.filter((x) => x.n).map((x) => [`${String(x.h).padStart(2, "0")}:00`, PARTS.find(([, , lo, hi]) => x.h >= lo && x.h < hi)![1], x.n, m2(x.all), ...x.play.map((y) => (y.n ? m2(y.v) : null))]) },
      by_session: gj(T.sessions), by_part_of_day: gj(T.parts), by_weekday: gj(T.weekdays),
      news: { high_releases_in_period: T.releases, note: "High-impact USD releases from the News page; a trade is put with the release nearest to its entry", by_day: gj(T.newsDay), by_minutes_to_release: gj(T.newsMin) },
      fed: gj(T.fed) };
  }

  // conditions (section E): the nine dots and the market cuts
  if (section === "conditions") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), C = conditionsData(p, f, per.from, per.to, data, await loadZoneTouches(db));
    const gj = (gs: Group[]) => Object.fromEntries(gs.filter((g) => g.ts.length).map((g) => [g.label, statJson(statOf(g.ts, C.st.total, f.cost))]));
    return { ...base, section: "conditions (E)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}`,
      total: m2(C.st.total), trades: C.st.n, average_per_trade: m2(C.avg),
      nine_dots: { note: "rows = where the market came from, columns = where it is now (the last H1 candle closed before the entry); the diagonal = steady. Colour rule on the page: above the average a trade = blue (brighter further above), earns but below the average = pale blue, -$100 to +$100 a trade = grey, below -$100 = red",
        boxes: C.boxes.map((b) => ({ came_from: b.from, now: b.now, dot: b.dot, trades: b.n, days: b.days, total: m2(b.total), per_trade: m2(b.perTrade), ...(b.n && b.n < 30 ? { few_trades: true } : {}) })), trades_without_a_dot: C.noDot.length },
      market_size_before_the_day: gj(C.marketSize), tide: gj(C.tide), h1_adx: gj(C.adx), day_run_h1_atr: gj(C.run), h1_structure: gj(C.struct), hours_since_h1_turn: gj(C.turn),
      aligned_charts: gj(C.aligned), zone_size: gj(C.zsize), zone_touch_count: C.zonesRead ? gj(C.touch) : "the zones log could not be read", h1_atr_band: gj(C.atr) };
  }

  // exits (section G)
  if (section === "exits") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), E = exitsData(p, f, per.from, per.to, data.four);
    const pn = (k: number) => (k < 0 ? "All plays" : SHORT[k]), aj = (x: Agg) => (x.n ? { trades: x.n, total: m2(x.total), per_trade: m2(x.total / x.n), win_rate_pct: m2((x.won / x.n) * 100) } : null);
    return { ...base, section: "exits (G)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.lot}, ${filters.cost}`, total: m2(E.st.total), trades: E.st.n,
      golden_map_choices: Object.fromEntries(E.choice.map((r) => [pn(r.k), Object.fromEntries(E.choices.map((c, i) => [c, aj(r.cells[i])]))])),
      exits_compared: Object.fromEntries(E.byExit.map((x) => [x.name, Object.fromEntries(x.plays.map((q, i) => [pn(E.plays[i]), aj(q)]))])),
      first_target: Object.fromEntries(E.t1.map((x) => [pn(x.k), { with_a_target: x.n, hit: x.hit, hit_pct: x.pct == null ? null : m2(x.pct * 100), average_minutes_to_hit: x.avgMin == null ? null : m2(x.avgMin) }])),
      moves_while_open: { note: "from the 1-minute candles, entry minute to exit minute, at the lot used; averages a trade; kept = the trade's result before cost / its best move", ...Object.fromEntries(E.move.map((m) => [pn(m.k), { trades: m.n, best_move: m.best == null ? null : m2(m.best), worst_move: m.worst == null ? null : m2(m.worst), given_back: m.giveBack == null ? null : m2(m.giveBack), kept_of_best_pct: m.kept == null ? null : m2(m.kept * 100) }])) } };
  }

  // zones (section H)
  if (section === "zones") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo);
    const zs = await loadZoneRows(db, per.from > 0 ? new Date(per.from).toISOString().slice(0, 10) : "", Number.isFinite(per.to) ? new Date(per.to + 86400000).toISOString().slice(0, 10) : "");
    if (!zs) throw new Error("the zones log could not be read");
    const Z = zonesData(zs, grid.all, data.four), gj = (x: { n: number; moved: number; sum: number; withT: number; hitT: number; mapN: number; map: number; mapHitN: number; mapHit: number }) => ({ zones: x.n, average_best_move_4h_price_usd: x.moved ? m2(x.sum / x.moved) : null, with_a_first_target: x.withT, would_reach_first_target_before_stop: x.hitT, golden_map_1_lot_after_cost: { rows: x.mapN, usd: m2(x.map), of_those_reaching_the_target: { rows: x.mapHitN, usd: m2(x.mapHit) } } });
    return { ...base, section: "zones (H)", period: per.dayLabel, basis: "zones marked in the period (zones log); the four plays as the zones tool", zones_marked: Z.n, trading_days: Z.days.length, reached: Z.reached, reached_pct: Z.n ? m2((Z.reached / Z.n) * 100) : null,
      per_chart: Object.fromEntries(Z.perChart.map((c) => [tfName(c.tf), { zones: c.n, reached: c.reached, per_day: m2(c.perDay) }])), per_day: Object.fromEntries(Z.perDay.map((x) => [x.d, x.n])),
      status_by_play: Z.counts, status_by_chart: Object.fromEntries([...Z.byChart].sort((x, y) => Number(x[0]) - Number(y[0])).map(([tf, c]) => [tfName(tf), c])),
      skipped_and_missed_after: Object.fromEntries(Z.after.map((x) => [x.name, { skipped: gj(x.skipped), missed: gj(x.missed) }])), prices_to_utc: Z.pricesTo };
  }

  // the Day view (section L)
  if (section === "day") {
    const d = dayOf(a, data), X = dayData(p, f, d, data), st = X.R.st, eq = X.R.eq;
    // 28 Dec (day chart): every minute of the day with EVERY trade, the open ones too - the page's card "The day, minute by minute"
    const C = d >= FIRST_DAY ? dayChart(p, f, d, data, d === tradingDayOf(Date.now()) ? await liveToday(pub) : []) : null, z = C?.pts[C.pts.length - 1], pt = (x: { v: number; t: number }) => ({ usd: m2(x.v), utc: utc(x.t)!.slice(11) });
    const dd = (x: { usd: number; t: string; from: string } | undefined) => (x && x.usd < 0 ? { usd: m2(x.usd), low_utc: utc(Date.parse(x.t)), from_utc: utc(Date.parse(x.from)) } : null);
    return { ...base, section: "day (L)", day: d, trading_day_utc: `${utc(X.from)} to ${utc(X.to)}`, basis: `result, trades, plays and the lists: trades by the trading day of their entry, closed only; day_by_minute: every trade, the open ones included; ${filters.exit} exit, ${filters.lot}, ${filters.cost}`,
      day_by_minute: !C || !z ? null : { note: "the card 'The day, minute by minute'; a row is named by the opening minute of its 1-minute candle and marked at that candle's close: whole = closed + open. closed = the trades closed in full by then (by exit time) and the parts closed at their first target, each after its own share of the cost; open = the parts still running, after the cost of their own lots (open_buys + open_sells = open); lots and trades = still running; risk_at_stops = the parts still running if each one hits the stop it has at that minute, after cost (a stop that acts on an M5 close can end beyond it)",
        still_running: C.running, now_or_end: { utc: utc(z.t)!.slice(11), whole: m2(z.whole), closed: m2(z.closed), open: m2(z.open), open_buys: z.ob, open_sells: z.os, lots_buy: z.buy, lots_sell: z.sell, trades: z.n, risk_at_stops: m2(z.risk), day_if_all_stops_hit: m2(z.closed + z.risk) }, won: C.won, lost: C.lost,
        high: pt(C.hi), low: pt(C.lo), biggest_drop: C.drop.v < 0 ? { usd: m2(C.drop.v), from_utc: utc(C.drop.from)!.slice(11), to_utc: utc(C.drop.to)!.slice(11) } : null, given_back_from_high: m2(Math.min(0, z.whole - C.hi.v)),
        most_lots: { lots: C.most.lots, utc: utc(C.most.t)!.slice(11) }, highest_risk: pt(C.risk), trades_without_stop: C.noStop,
        columns: ["utc", "whole", "closed", "open", "lots_buy", "lots_sell", "trades", "risk_at_stops", "open_buys", "open_sells"], rows: C.pts.map((x) => [utc(x.t)!.slice(11), x.whole, x.closed, x.open, x.buy, x.sell, x.n, x.risk, x.ob, x.os]) },
      result: m2(st.total), trades: st.n, won: st.wins, lost: st.losses, lots: m2(st.lots), cost: m2(-st.fees), before_cost: m2(st.total + st.fees),
      days_drawdown: dd(eq?.peak), most_lots_open_at_once: eq ? { lots: m2(eq.mostLots), utc: eq.mostLotsT ? utc(Date.parse(eq.mostLotsT)) : null } : null,
      rows: { all: X.rows, taken_with_the_rules: X.taken, skipped_by_a_rule: X.skipped, not_traded_by_the_script: X.notTraded, by_play: Object.fromEntries(X.playRows.map((r) => [SHORT[r.k], { taken: r.taken, skipped: r.skipped, not_traded: r.notTraded }])),
        skipped_by_rule: Object.fromEntries(X.byRule) },
      plays: { ...Object.fromEntries(SHORT.map((s, k) => [s, statJson(statOf(X.plays[k], st.total, f.cost))])), Total: statJson(st) },
      exits_compared: Object.fromEntries(X.R.exitTable.map(({ k, vs }) => [k < 0 ? "Total" : SHORT[k], Object.fromEntries(EXITS.map(([, l], j) => [l, m2(vs[j])]))])),
      dot_by_hour: X.dots.map((x) => ({ h1_closed_utc: utc(x.e), dot: x.dot || null })),
      trades_list: [...X.R.ts].sort((x, y) => y.t0 - x.t0).map(tradeJson) };
  }

  // combinations (section K)
  if (section === "combinations") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), C = combosData(p, f, per.from, per.to);
    const cj = (c: Combo): Record<string, unknown> => ({ group: c.label, of: c.dims.join(" + "), trades: c.n, days: c.days, win_rate_pct: m2((c.won / c.n) * 100), total: m2(c.total), per_trade: m2(c.per),
      profit_factor: c.pf == null ? null : m2(c.pf), vs_rest_same_days_1_lot: m2(c.vsRest), score: c.score == null ? null : m2(c.score), past_the_bar: c.past, halves_vs_rest_1_lot: c.halves.map((x) => (x == null ? null : m2(x))), in_both_halves: c.both,
      losing_weeks: `${c.losingWeeks} of ${c.weeks}`, ...(c.clock ? { note: "compared with the other sessions of the same days" } : {}),
      ...(c.change != null ? { per_trade_last_2_weeks: m2(c.recent!), per_trade_6_weeks_before: m2(c.before!), change: m2(c.change) } : {}),
      ...(c.kids.length ? { folded_under_it: c.kids.map((k) => ({ group: k.label, trades: k.n, total: m2(k.total), score: k.score == null ? null : m2(k.score), score_against_this_parent: k.foldScore == null ? null : m2(k.foldScore) })) } : {}) });
    const lim = (xs: Combo[]) => xs.map(cj);
    return { ...base, section: "combinations (K)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; groups of ${MIN_TRADES}+ trades on ${MIN_DAYS}+ days; the score at 1 lot, dollars at the lot used, ${filters.cost}`,
      in_plain_words: C.plain, groups_scored: C.N, bar: C.bar == null ? null : m2(C.bar), past_the_bar: C.nPast, weeks: C.weeks,
      strongest_leads: lim(C.strong), earns_less_than_the_rest: { note: "leads to test, not skip rules", groups: lim(C.weak) },
      rankings: { top_20_by_total: lim(C.ranks.byTotal), top_20_by_per_trade: lim(C.ranks.byPer), top_20_by_profit_factor: lim(C.ranks.byPf), steadiest_20: lim(C.ranks.steadiest), bottom_20_by_total: lim(C.ranks.bottom),
        improved_most_10: lim(C.ranks.improved), fell_most_10: lim(C.ranks.fell), last_2_weeks: C.recentWeeks, six_weeks_before: C.beforeWeeks } };
  }

  // risk (section J)
  if (section === "risk") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), K = riskData(p, f, per.from, per.to, data), st = K.st, eq = K.eq;
    const live = await liveToday(pub), D = todayData({ [f.product]: p }, f, live, todayStart())[f.product]!, T = todayTiles(D);
    const [zt, demo, chg] = await Promise.all([loadZoneTouches(db), loadCompare(pub, f.product), loadRowChanges(pub)]);
    const dd = (x: { usd: number; t: string; from: string } | undefined) => (x && x.usd < 0 ? { usd: m2(x.usd), low_utc: utc(Date.parse(x.t)), from_utc: utc(Date.parse(x.from)) } : null);
    const cj = (c: Causes) => Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x ? { name: x.k, usd: m2(x.usd) } : null]));
    return { ...base, section: "risk (J)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}; equity figures for the Golden Map exit (open trades marked at every 1-minute close)`,
      tiles: { deepest_fall: dd(eq?.peak), deepest_fall_inside_minute: dd(eq?.peakIn), below_best_balance: dd(eq?.below), closed_drawdown: st.dd < 0 ? { usd: m2(st.dd), from_utc: utc(st.ddFrom), to_utc: utc(st.ddTo) } : null,
        worst_day: st.worstDay ? { day: st.worstDay.day, usd: m2(st.worstDay.usd) } : null, most_lots_open_at_once: eq ? { lots: m2(eq.mostLots), utc: eq.mostLotsT ? utc(Date.parse(eq.mostLotsT)) : null } : null,
        open_risk_now_at_the_stops: m2(T.stops), losing_days: `${st.losingDays} of ${st.days}`, losing_weeks: `${st.losingWeeks} of ${st.weeks}` },
      live_demo: demo.error ? `the demo record could not be read: ${demo.error}` : { note: `${COMPARE_NOTE}; since the start day, whatever the period asked; trade by trade in demo_accounts`, ...compareJson(demo.list[0]) },
      change_watch: K.flags.map((x) => ({ flag: x.t, on: x.on, detail: x.s })),
      daily_trend_watch: { note: "EMA 20 and EMA 50 of the daily gold closes, each seeded with the first close; turned = EMA 20 crossed EMA 50 that day", today: K.last ? { day: K.last.d, ema20: m2(K.last.e20), ema50: m2(K.last.e50), distance: m2(K.last.gap), ema20_above: K.last.up } : null,
        last_turn: K.lastTurn ? { day: K.lastTurn.d, to: K.lastTurn.up ? "up" : "down", ema50_warmed_up: K.lastTurn.warm } : null, daily_candles_from: K.trend[0]?.d ?? null, days: K.trend.slice(-Math.max(10, Math.min(400, Number(a.rows) || 30))).map((x) => ({ day: x.d, close: x.close, ema20: m2(x.e20), ema50: m2(x.e50), distance: m2(x.gap), turned: x.turned ? (x.up ? "up" : "down") : null })) },
      data_health: { last_row_received_utc: K.health.newest ? utc(K.health.newest) : null, rows: K.health.rows, zones_logged: zt ? zt.length : "the zones log could not be read", taken_trades_without_exit: K.health.open, of_them_open_over_24h: K.health.stale,
        past_rows_frozen: chg == null ? "the change log table tv_trade_changes is not in Supabase yet" : { note: "Golden rows older than the last 3 trading days keep their values; what a Pine resend would have changed is logged here", values_kept_out: chg.n, last: chg.last.slice(0, Math.max(10, Math.min(50, Number(a.rows) || 20))).map((c) => ({ at_utc: utc(Date.parse(c.at)), key: c.key, column: c.col, kept: c.old_v, resend: c.new_v })) } },
      drawdowns: { count: K.eps.length, deepest_10: K.deep.map((e) => ({ from_high_utc: utc(e.from), depth: m2(e.low), lowest_utc: utc(e.lowT), back_to_high_utc: e.to ? utc(e.to) : null, hours_to_next_high: e.to ? m2((e.to - e.from) / 3600000) : null, losing_trades: e.n })) },
      longest_losing_run: { trades: { count: K.runs.trades.n, usd: m2(K.runs.trades.usd), from_utc: K.runs.trades.n ? utc(K.runs.trades.from) : null, to_utc: K.runs.trades.n ? utc(K.runs.trades.to) : null },
        days: { count: K.runs.days.n, usd: m2(K.runs.days.usd), from: K.runs.days.from || null, to: K.runs.days.to || null } },
      worst_days: K.days.map((x) => ({ day: x.d, usd: m2(x.usd), trades: x.n, what_lost: cj(x.why), text: causeText(x.why) })),
      worst_weeks: K.weeks.map((x) => ({ week_of: x.w, usd: m2(x.usd), trades: x.n, losing_days: x.losingDays, what_lost: cj(x.why), text: causeText(x.why) })) };
  }

  // signals (section I)
  if (section === "signals") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo);
    const sig = f.product === "signals" ? p : productOf("signals", data, grid, false), hv = f.product === "harvest" ? p : productOf("harvest", data, grid, false);
    const S = signalsData(f, per.from, per.to, sig, testsProd(data, grid), hv);
    const gj = (gs: Group[], grand: number) => Object.fromEntries(gs.filter((g) => g.ts.length).map((g) => [g.label, statJson(statOf(g.ts, grand, f.cost))]));
    const cut = (k: "signals" | "tests" | "harvest") => { const ts = S.src[k], C = S.cuts(ts), gr = statOf(ts, null, f.cost).total; return { by_part_of_day: gj(C.parts, gr), by_play: gj(C.plays, gr), by_dot: gj(C.dots, gr) }; };
    return { ...base, section: "signals (I)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; Golden Map exit (the lists' own), each at its own lots, ${filters.cost}; share against all signals`,
      stat_blocks: gj(S.blocks, S.grand), all_signals: cut("signals"), the_three_tests: cut("tests"), golden_harvest: cut("harvest") };
  }

  // results
  const dFrom = ymd(a.from), dTo = ymd(a.to);
  const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
  const per = periodRange(days, dFrom, dTo), R = resultsData(p, f, per.from, per.to, data.four), st = R.st, eq = R.eq;
  const dd = (x: { usd: number; t: string; from: string } | undefined) => (x && x.usd < 0 ? { usd: m2(x.usd), low_utc: utc(Date.parse(x.t)), from_utc: utc(Date.parse(x.from)) } : null);
  const half = (s: Stat) => ({ trades: s.n, win_rate_pct: m2(s.winRate * 100), total: m2(s.total) });
  // 24 Dec Golden Breakout: every breakout of the period (by its signal minute), also the ones not taken, with the R figures above
  const boIn = f.product === "breakout" ? (p.bo ?? []).filter((b) => b.t * 1000 >= per.from && b.t * 1000 < per.to) : null, boS = boIn ? boStats(boIn) : null;
  const breakouts = boIn && boS ? { total_r: m2(boS.total), closed: boS.n, open: boIn.filter((b) => b.taken && b.x == null).length, share_won_pct: m2(boS.won * 100), longest_losing_run: boS.losingRun, deepest_fall_r: m2(boS.fall),
    note: "points a-f: " + BO_MARKS.map((m, i) => `${"abcdef"[i]}) ${m}`).join(", ") + "; Golden Grid point +1 / 0 / -1; taken with 5 points or more and the H1 trend (EMA 50 / 200) on its side; R = ((exit - entry) x side x 100 - 17) / (|entry - stop| x 100)",
    rows: boIn.map((b) => ({ signal_utc: utc(b.t * 1000), level: BO_LEVELS[b.lv], side: b.s === 1 ? "buy" : "sell", entry: b.e, edge: b.s === 1 ? b.up : b.lo, value_area: [b.lo, b.up], day_range: m2(b.dr), stop: m2(b.st),
      points: Object.fromEntries(boMarks(b.m).map((x, i) => ["abcdef"[i], x])), golden_grid_point: b.gp, total_points: b.pts, trend_agrees: b.tr, taken: b.taken, not_taken_why: b.taken ? null : b.why,
      exit_utc: b.x == null ? null : utc(b.x * 1000), exit: b.x == null ? (b.taken ? "open" : null) : b.xw === "end" ? "16:45" : "stop", exit_price: b.xp, stop_now: b.x == null && b.taken ? m2(b.sn) : null, r: b.R == null ? null : m2(b.R) })) } : null;
  return { ...base, section: "results (B)", period: per.dayLabel, ...(breakouts ? { breakouts } : {}), basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}; equity figures for the Golden Map exit (open trades marked at every 1-minute close / at the minute's worst price)`,
    profit: m2(st.total), stat_block: statJson(st),
    tiles: { a_day: m2(st.total / Math.max(1, st.days)), trades_a_day: m2(st.n / Math.max(1, st.days)), trades: st.n, deepest_fall: dd(eq?.peak), deepest_fall_inside_minute: dd(eq?.peakIn),
      closed_drawdown: st.dd < 0 ? { usd: m2(st.dd), from_utc: utc(st.ddFrom), to_utc: utc(st.ddTo) } : null, below_best_balance: dd(eq?.below), below_best_balance_inside_minute: dd(eq?.belowIn),
      worst_day: st.worstDay ? { day: st.worstDay.day, usd: m2(st.worstDay.usd) } : null, lowest_day: st.lowDay ? { day: st.lowDay.day, usd: m2(st.lowDay.usd) } : null,
      win_rate_pct: m2(st.winRate * 100), losing_weeks: `${st.losingWeeks} of ${st.weeks}`, losing_days: `${st.losingDays} of ${st.days}`, profit_factor: st.pf == null ? null : m2(st.pf) },
    in_plain_words: R.leads.map((x) => ({ title: x.t, text: x.s, needs_a_look: !!x.warn })),
    days: R.balance.map((x) => ({ day: x.day, usd: m2(x.usd), balance: m2(x.balance), lowest_equity: x.low == null ? null : m2(x.low), losing: x.usd < 0 })),
    weeks: [...R.weekRows.map((w) => ({ week_of: w.w, trades: w.n, total: m2(w.v), lowest_day: w.lo ? { day: w.lo[0], usd: m2(w.lo[1]) } : null, losing_days: `${w.losingDays} of ${w.days}` })),
      { week_of: "TOTAL", trades: st.n, total: m2(st.total), lowest_day: st.lowDay ? { day: st.lowDay.day, usd: m2(st.lowDay.usd) } : null, losing_days: `${st.losingDays} of ${st.days}` }],
    plays: { ...Object.fromEntries(R.pk.map((k) => [SHORT[k], statJson(statOf(R.plays[k], st.total, f.cost))])), Total: statJson(statOf(R.ts, st.total, f.cost)) },
    plays_by_exit: Object.fromEntries(R.exitTable.map(({ k, vs }) => [k < 0 ? "Total" : SHORT[k], Object.fromEntries(EXITS.map(([, l], j) => [l, j ? { total: m2(vs[j]), vs_golden_map: m2(vs[j] - vs[0]) } : { total: m2(vs[0]) }]))])),
    plays_by_side: Object.fromEntries(R.bySide.map(({ k, a: x, b: y }) => [k < 0 ? "Total" : SHORT[k], { buy: half(x), sell: half(y) }])),
    plays_by_daily_trend: Object.fromEntries(R.byTrend.map(({ k, a: x, b: y }) => [k < 0 ? "Total" : SHORT[k], { with: half(x), against: half(y) }])),
    trades_by_result: R.bins.map((b) => ({ from_usd: m2(b.from), to_usd: m2(b.to), trades: b.n })),
    buy_and_sell_by_week: R.buySell.map((x) => ({ week_of: x.w, buy: m2(x.buy), sell: m2(x.sell) })),
    trades_a_day: { average: m2(st.n / Math.max(1, st.days)), days: R.perDay.map((x) => ({ day: x.d, trades: x.n })) },
    parts_of_the_day_pkt: PARTS.map(([k, l, h0, h1]) => ({ part: l, hours_pkt: `${String(h0).padStart(2, "0")}:00-${String(h1 - 1).padStart(2, "0")}:59`, key: k })),
    rows: [...R.ts].sort((x, y) => y.t0 - x.t0).slice(0, Math.min(3000, Math.max(0, Number(a.rows) || 0))).map(tradeJson) };
}

// ---- Golden Grid versions (20 Dec pack): the version row and the Switches tab, the same code as the page ----
const vJson = (s: VStat, one: VStat) => ({ total_lot_used: m2(s.total), total_1_lot: m2(one.total), trades: s.n, won: s.won, lost: s.lost, win_rate_pct: m2(s.winRate * 100),
  days: s.days, losing_days: s.losingDays, worst_day: s.worstDay ? { day: s.worstDay.day, usd: m2(s.worstDay.usd) } : null,
  weakest_full_week: s.weakestWeek ? { week_of: s.weakestWeek.wk, usd: m2(s.weakestWeek.usd) } : null, fall_day_closes: m2(s.fall) });
async function versionsSection(section: "versions" | "switches", a: Record<string, unknown>, f: Filters, data: Awaited<ReturnType<typeof loadGolden>>, p: ReturnType<typeof productOf>) {
  if (f.product !== "grid") throw new Error("versions and switches are Golden Grid only (product golden_grid)");
  if (!data.d1 || !Object.keys(data.d1).length) throw new Error("the daily candles could not be read just now (database busy): ask again in a minute");
  const src = pick(a.source, ["live", "backtest"] as const, "live"), year = pick(a.year, ["all", ...BT_YEARS] as const, "all");
  const files = await readVersionsFiles().catch(() => null), F = files?.data;
  const bt = F ? dailyOf(F.btDaily) : null, swBt = F ? switchesOf(F.btSwitches) : [], swFile = F ? switchesOf(F.liveSwitches) : [];
  // live: Golden Origin's trades from 26 Oct (every play / chart / side for the switches; the filters pick the trades counted)
  const s0 = tradingDayStart(LIVE_START), baseF = { ...DEFAULT_FILTERS, exit: f.exit, which: f.which, cost: f.cost };
  const seen = new Set(closedOf(p, { ...f, oneLot: false }, s0, Infinity, false).map((t) => t.r.key));
  const L = liveVersions(closedOf(p, { ...baseF, oneLot: false }, s0, Infinity, false), closedOf(p, { ...baseF, oneLot: true }, s0, Infinity, false), data, swFile, f.cost, (t) => seen.has(t.r.key));
  const dFrom = ymd(a.from), dTo = ymd(a.to);
  const per = periodRange(dFrom || dTo ? "custom" : pick(a.days, DAYS, "all"), dFrom, dTo);
  const from = per.from > 0 ? tradingDayOf(per.from + 3600000) : "0000-00-00", to = Number.isFinite(per.to) ? tradingDayOf(per.to - 3600000) : "9999-12-31";
  const inLive = (d: { day: string }) => d.day >= from && d.day <= to, inYear = (d: { day: string }) => year === "all" || d.day.startsWith(year);
  const rules = { R1: "trend side = daily Supertrend (7, 3) of the last closed trading day (ATR 7 Wilder, hl2, 17:00 New York candles)", R2: "trend switch: against-trend trades' Golden Origin result over the previous 20 trading days below 0 -> against-trend Bounces and Reclaims skipped",
    R3: "S1: M1-M6 Bounces and Reclaims against the daily EMA 20/50 side, previous 5 trading days below 0 -> skipped", R4: "Fed day: the whole FOMC trading day out", R5: "weekly cap: the version's week so far -$100,000 or worse (lot used) with ATR 14 >= 30 at a day's close -> rest of the week out",
    R7: "stand-aside (Shield, Balance): the version's 1-lot line without the rule below its 20-day average at a day's close -> next trading day out", exits: "Power / Balance: E1 every Rebound target 4 x stop distance, 4-hour close; E2 with-trend Bounce = Run; E3 with-trend Reclaim half at the first target, rest stop at entry, 16:45 New York; E4 against-trend Reclaim target 2 x first-target distance, 16:45 New York; Reclaim stop = first 5-minute close beyond the row stop, at least $10; the rest Golden Map",
    first_days: `the trend switch and S1 of ${LIVE_START} to ${FILE_STATES_END} are the team's file states` };
  const swJson = (x: SwDay, d?: VDay) => ({ day: x.day, trend_side: x.trend || null, trend_switch: x.ts ? "closed" : "open", s1: x.s1 ? "closed" : "open", fed_day: x.fed, atr14_prev_close: x.atr == null ? null : m2(x.atr),
    ...(d ? { weekly_cap_stopped: d.cap, stand_aside: d.aside, skipped: d.skipped, skipped_would_have_made: m2(d.skippedV), day_result: m2(d.lot) } : {}) });
  if (section === "versions") {
    if (src === "backtest") {
      if (!bt) return { section: "versions", source: "backtest", error: "the back-test files are not on this server" };
      const sum = F ? summaryOf(F.btSummary) : null;
      return { section: "versions", source: "backtest (the team's files, engine zones 2021-2026)", year, basis: "after $17 a lot; lot used and 1 lot",
        versions: Object.fromEntries(VERSIONS.map((v) => { const ds = bt[v.k].filter(inYear), s = vStat(ds, false);
          return [v.name, { ...vJson(s, vStat(ds, true)), years: Object.fromEntries([...s.years].map(([y, u]) => [y, m2(u)])),
            file_summary: sum?.[v.k].filter((x) => !x.period.includes("+") && (year === "all" || x.period === year)).map((x) => ({ period: x.period, result_lot_used: x.lot, trades: x.trades, win_rate_pct: x.winRate, worst_day: x.worstDay, worst_week: x.worstWeek, deepest_drop: x.fall })) }]; })) };
    }
    return { section: "versions", source: "live (team zones since 26 Oct 2026, worked out by the page)", period: per.dayLabel, from: from === "0000-00-00" ? LIVE_START : from, rules,
      basis: "trades by the trading day of their entry, closed only; after $17 a lot when cost is on", still_running_under_power_exits: L.open,
      versions: Object.fromEntries(VERSIONS.map((v) => { const ds = L.days[v.k].filter(inLive), s = vStat(ds, false);
        return [v.name, { ...vJson(s, vStat(ds, true)), weeks: Object.fromEntries([...s.weeks].map(([w, u]) => [w, m2(u)])),
          days: ds.map((d) => ({ day: d.day, lot_used: m2(d.lot), one_lot: m2(d.one), trades: d.n, won: d.won, ...(v.k !== "origin" ? { skipped: d.skipped, weekly_cap_stopped: d.cap, stand_aside: d.aside } : {}) })) }]; })) };
  }
  // switches
  const vk = pick(a.version, ["golden_shield", "golden_power", "golden_balance"] as const, "golden_shield").replace("golden_", "") as "shield" | "power" | "balance";
  const did = (sw: SwDay[], ds: VDay[], k: "ts" | "s1" | "fed" | "cap" | "aside") => {
    if (k === "cap" || k === "aside") { const xs = ds.filter((d) => (k === "cap" ? d.cap : d.aside)); return { days: xs.length, trades_skipped: xs.reduce((s, d) => s + (d.off ?? 0), 0), net_saved: xs.length ? m2(-xs.reduce((s, d) => s + (d.offV ?? 0), 0)) : null }; }
    const n = ds.reduce((s, d) => s + (d.sk?.[k] ?? 0), 0); return { days: sw.filter((x) => x[k]).length, trades_skipped: n, net_saved: n ? m2(-ds.reduce((s, d) => s + (d.skv?.[k] ?? 0), 0)) : null }; };
  const keys = ["ts", "s1", "fed", "cap", ...(vk === "power" ? [] : ["aside"])] as ("ts" | "s1" | "fed" | "cap" | "aside")[];
  const names = { ts: "trend switch", s1: "S1", fed: "Fed day", cap: "weekly cap", aside: "stand-aside" };
  const liveD = L.days[vk], btD = bt?.[vk] ?? [];
  const logSw = src === "live" ? L.sw.filter(inLive) : swBt.filter(inYear), dayOf = new Map((src === "live" ? liveD : btD).map((d) => [d.day, d]));
  const log = logSw.filter((x) => x.ts || x.s1 || x.fed || dayOf.get(x.day)?.cap || dayOf.get(x.day)?.aside).reverse();
  return { section: "switches", version: `Golden ${vk[0].toUpperCase()}${vk.slice(1)}`, rules, today: L.now ? swJson(L.now) : null,
    what_each_switch_did: Object.fromEntries(keys.map((k) => [names[k], { live_since_26_oct: did(L.sw, liveD, k), backtest_2021_2026: bt ? did(swBt, btD, k) : null }])),
    note: "net saved = minus what the skipped trades would have made at the version's own exits (lot used): + = money saved, - = money given up",
    log: { source: src === "live" ? `live, ${per.dayLabel}` : `backtest ${year}`, days: log.length, rows: log.slice(0, 400).map((x) => swJson(x, dayOf.get(x.day))) } };
}
