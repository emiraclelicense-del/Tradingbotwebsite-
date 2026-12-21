// The connector's golden_dashboard tool (Kaiser 18 Dec design, Part 6): the Golden Dashboard, the website's opening page, section by
// section with the SAME numbers the page shows (the page and this tool use the same code: app/dashboard/data.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { COST, loadGolden, periodRange, type DayMode, type LiveBar } from "../../golden-demos/engine";
import { tradingDayOf, tradingDayStart } from "../../trading-day";
import { DEFAULT_FILTERS, DOTS, EXITS, PARTS, PRODUCTS, SHORT, closedOf, gridOf, productOf, statOf, todayStart, type CT, type ExitK, type Filters, type Product, type Stat } from "../../dashboard/model";
import { BT_YEARS, VERSIONS, dailyOf, summaryOf, switchesOf, vStat, type SwDay, type VDay, type VStat } from "../../dashboard/versions";
import { FILE_STATES_END, LIVE_START, liveVersions } from "../../dashboard/versions-live";
import { readVersionsFiles } from "../../dashboard/versions-files";
import { loadHighNews, timeData, type Group } from "../../dashboard/data-time";
import { conditionsData, loadZoneTouches } from "../../dashboard/data-cond";
import { dayLine, resultsData, rowParts, timeframesData, todayData, todayTiles, type TfCell } from "../../dashboard/data";
import { tfName } from "../../dashboard/ui-text";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;
const SECTIONS = ["today", "results", "versions", "timeframes", "time", "conditions", "switches", "exits", "zones", "signals", "risk", "combinations", "day"] as const;
const READY = ["today", "results", "versions", "timeframes", "time", "conditions", "switches"];
const DAYS = ["today", "yesterday", "week", "lastweek", "7", "14", "month", "lastmonth", "all"] as const;

export const DASH_TOOL = {
  name: "golden_dashboard",
  description: "Golden Dashboard, the website's opening page (/, Kaiser 18 Dec design): every statistic of Golden Grid, Golden Signals or Golden Harvest (one product at a time, at its own lots and exit) with the SAME numbers the page shows. Built section by section: "
    + `ready now: ${READY.join(", ")}; coming in the design's order: ${SECTIONS.filter((x) => !READY.includes(x)).join(", ")}. `
    + "today = section A, the Live tab on the page (closed today by exit time, open now at the last 1-minute close, if closed now, at the stops, the three product cards, lots open, open trades, today's closed trades, the open profit minute by minute, the dot hour by hour). "
    + "timeframes = section C for a period: the play x chart heat map (trades, total, per trade, win rate, profit factor; under 30 trades marked few), the 10 best and 10 weakest play + chart pairs by total and by per trade (30 trades or more), and the standard stat block of every chart for all plays and each play. "
    + "time = section D for a period: profit by hour of entry (PKT, 24 hours) for all plays and each play with Kaiser's part of the day; the standard stat block by session, by part of the day, by weekday, High-news days (USD, the News page) against other days, the minutes from the entry to the nearest High release, and the Fed day / the day after / other days. "
    + "conditions = section E for a period: the nine dots as a 3 x 3 map (came from x now: profit a trade, trades, days, total; few under 30), and the standard stat block by the market's size before the day (5-day range % of price, thirds), tide 0-4, H1 ADX band, the day's run from the 18:05 New York open in H1 ATRs (trade's direction), H1 structure with / against and hours since its turn, aligned charts 0-10, zone size (entry to stop $), the zone's touch count (zones log, from 17 Dec) and the H1 ATR band (thirds of the 60 days before). "
    + "results = section B for a period (trades by the trading day of their entry, as the Golden Grid page): the standard stat block, the tiles (a day, deepest fall with open trades minute by minute, closed drawdown, below the best balance, worst day), the plain-words leads, every day (balance and the day's lowest equity), every week with its lowest day and TOTAL, the four plays, each play by exit / side / daily trend, trades by result, buy and sell by week, trades a day. "
    + "versions = Golden Grid only, the version row (Kaiser 20 Dec pack): Golden Origin (the page as it runs), Golden Shield, Golden Power and Golden Balance side by side for a period - live (default: the page works Shield / Power / Balance out itself from Golden Origin's trades: R1 daily Supertrend 7/3 trend side, R2 trend switch, R3 S1, R4 Fed day, R5 weekly cap, R7 stand-aside, exits E1-E4) or source=backtest (Kaiser's back-test files 2021-2026, engine zones; year=2021..2026 or all): total at the lot used and at 1 lot, trades, won, win rate, losing days, worst day, weakest week, fall at the day closes, every week (live) / every year, every day (live). "
    + "switches = Golden Grid only, the Switches tab for a version (shield default, power, balance): today's switch states, what each switch did (days closed, trades skipped, net saved = minus what the skipped trades would have made) live and over the six back-test years, and the switch log of the period. "
    + "Trading day = to 17:00 New York, named by the date it ends on; times UTC (PKT = UTC + 5).",
  inputSchema: {
    type: "object",
    properties: {
      section: { type: "string", description: `${SECTIONS.join(", ")} (default today; ready: ${READY.join(", ")})` },
      product: { type: "string", description: "golden_grid (default), golden_signals or golden_harvest" },
      days: { type: "string", description: "results / timeframes: the period - today, yesterday, week (this trading week, from Sunday 17:00 New York), lastweek, 7, 14, month, lastmonth or all (default); or give from / to" },
      from: { type: "string", description: "results: first trading day YYYY-MM-DD" },
      to: { type: "string", description: "results: last trading day YYYY-MM-DD" },
      play: { type: "string", description: "all (default), bounce, break, rebound or reclaim" },
      tf: { type: "string", description: "Charts, comma list, e.g. '1,5,M15,H1' (default all)" },
      side: { type: "string", description: "all (default), buy or sell" },
      session: { type: "string", description: "all (default), asian, london, newyork, or Kaiser's parts of the day (PKT): night (00:00-04:59), early (05:00-08:59), community (09:00-17:59), evening (18:00-23:59)" },
      dot: { type: "string", description: `any (default) or one of the nine dots: ${DOTS.join(", ")} (-> also accepted for →)` },
      exit: { type: "string", description: "golden_map (default), run, strike, split or guard" },
      trades: { type: "string", description: "rules (default: taken with the rules), traded (all as traded) or paper (every row)" },
      lot: { type: "string", description: "used (default: the lot each trade had on its product) or one (every trade at 1 lot)" },
      cost: { type: "string", description: "on (default: after $17 a lot) or off" },
      rows: { type: "number", description: "results: how many trades to list, newest first (default 0, max 3000)" },
      version: { type: "string", description: "switches: golden_shield (default), golden_power or golden_balance" },
      source: { type: "string", description: "versions / switches: live (default, the team zones since 26 Oct 2026) or backtest (Kaiser's files, engine zones 2021-2026)" },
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
  const product = (["grid", "signals", "harvest"] as Product[])[["golden_grid", "golden_signals", "golden_harvest"].indexOf(pick(a.product, ["golden_grid", "golden_signals", "golden_harvest"] as const, "golden_grid"))];
  const play = ["all", "bounce", "break", "rebound", "reclaim"].indexOf(pick(a.play, ["all", "bounce", "break", "rebound", "reclaim"] as const, "all")) - 1;
  const dotIn = String(a.dot ?? "").replace(/->/g, "→").trim(), dot = !dotIn || dotIn.toLowerCase() === "any" ? "" : DOTS.find((d) => d.toLowerCase() === dotIn.toLowerCase()) ?? "";
  if (dotIn && dotIn.toLowerCase() !== "any" && !dot) throw new Error(`unknown dot '${dotIn}': use ${DOTS.join(", ")}`);
  const exit = pick(a.exit, ["golden_map", "run", "strike", "split", "guard"] as const, "golden_map");
  return { ...DEFAULT_FILTERS, product, play, tf: tfs(a.tf), side: pick(a.side, ["all", "buy", "sell"] as const, "all"),
    session: pick(a.session, ["all", "asian", "london", "newyork", "night", "early", "community", "evening"] as const, "all"), dot,
    exit: (exit === "golden_map" ? "map" : exit) as ExitK, which: pick(a.trades, ["rules", "traded", "paper"] as const, "rules"),
    oneLot: pick(a.lot, ["used", "one"] as const, "used") === "one", cost: pick(a.cost, ["on", "off"] as const, "on") === "on" };
}

const statJson = (s: Stat) => ({ trades: s.n, days_traded: s.days, wins: s.wins, losses: s.losses, win_rate_pct: m2(s.winRate * 100), total: m2(s.total), per_trade: m2(s.perTrade), per_lot: m2(s.perLot),
  average_win: m2(s.avgWin), average_loss: m2(s.avgLoss), profit_factor: s.pf == null ? null : m2(s.pf), biggest_loss: m2(s.biggestLoss),
  closed_drawdown: s.dd < 0 ? { usd: m2(s.dd), from_utc: utc(s.ddFrom), to_utc: utc(s.ddTo) } : null, worst_day: s.worstDay ? { day: s.worstDay.day, usd: m2(s.worstDay.usd) } : null,
  lowest_day: s.lowDay ? { day: s.lowDay.day, usd: m2(s.lowDay.usd) } : null, losing_days: s.losingDays, losing_weeks: s.losingWeeks, weeks_traded: s.weeks,
  share_of_total_pct: s.share == null ? null : m2(s.share * 100), lots: m2(s.lots), spread_fees: m2(s.fees), first_target_hit_pct: s.t1Hit == null ? null : m2(s.t1Hit * 100),
  average_minutes_in_trade: Math.round(s.avgMin), few_trades: s.n < 30 });
const tradeJson = (t: CT) => ({ key: t.r.tk ?? t.r.key, play: SHORT[t.play], chart: tfName(t.tf), side: t.dir === 1 ? "buy" : "sell", ...(t.tier ? { tier: t.tier } : {}),
  entry_utc: utc(t.t0), exit_utc: utc(t.x), trading_day: t.day, lot: m2(t.lot), result_usd: m2(t.v), dot: t.r.h1s?.dot || null });

// db = the server client (the zones log is not readable with the publishable key)
export async function dashboardTool(pub: Db, a: Record<string, unknown>, db: Db = pub) {
  const section = pick(a.section, SECTIONS, "today");
  if (!READY.includes(section)) return { page: "Golden Dashboard (/)", section, ready: false, note: `This section is not built yet; it comes in the order of Kaiser's design. Ready now: ${READY.join(", ")}.` };
  const f = filtersOf(a);
  const data = await loadGolden(pub);
  if (data.error) throw new Error(data.error);
  const grid = gridOf(data, false), p = productOf(f.product, data, grid, false), name = PRODUCTS.find((x) => x[0] === f.product)![1];
  const filters = { product: name, play: f.play < 0 ? "all" : SHORT[f.play], charts: f.tf.length ? f.tf.map(tfName) : "all", side: f.side, session: f.session, dot: f.dot || "any",
    exit: EXITS.find((x) => x[0] === f.exit)![1], trades: f.which, lot: f.oneLot ? "1 lot" : "lot used", cost: f.cost ? "after $17 a lot" : "before cost" };
  const base = { page: "Golden Dashboard (/)", calculated_at: new Date().toISOString(), filters };

  if (section === "today") {
    const live = await liveToday(pub), d0 = todayStart();
    const prods = { [f.product]: p, ...Object.fromEntries((["grid", "signals", "harvest"] as Product[]).filter((k) => k !== f.product).map((k) => [k, productOf(k, data, grid, false)])) };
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
      open_trades: [...bk.rows].sort((x, y) => (y.pl == null ? -Infinity : y.pl + y.banked) - (x.pl == null ? -Infinity : x.pl + x.banked)).map((b) => { const rp = rowParts(b, adj); return { key: b.r.tk ?? b.r.key, play: SHORT[b.r.play], chart: tfName(b.r.tf), side: b.dir === 1 ? "buy" : "sell", tier: p.tier.get(b.r.tk ?? b.r.key) ?? null,
        opened_utc: utc(Date.parse(b.r.rl!.t0)), entry: b.e, stop: b.stopMin ?? b.stop, stop_on_m5_close: b.m5, first_target: b.t1, lot: m2(b.lot), lot_still_open: m2(b.openLot), part_closed_usd: m2(rp.part), open_usd: rp.open == null ? null : m2(rp.open),
        open_before_cost: b.plGross == null ? null : m2(b.plGross), cost: adj ? 0 : -m2(COST * b.lot), trade_usd: b.pl == null ? null : m2(b.banked + b.pl + adj * b.lot), past_first_target: b.hit, first_target_utc: b.hitT ? utc(Date.parse(b.hitT)) : null }; }),
      closed_today: D.closed.map(tradeJson),
      ...(() => { const L = dayLine(D), ext = (k: "open" | "whole") => { if (!L.length) return null; let lo = L[0], hi = L[0]; for (const x of L) { if (x[k] < lo[k]) lo = x; if (x[k] > hi[k]) hi = x; } return { high: { usd: m2(hi[k]), utc: utc(hi.t)!.slice(11) }, low: { usd: m2(lo[k]), utc: utc(lo.t)!.slice(11) } }; };
        return {
          whole_day_by_minute: { columns: ["utc", "whole", "closed_by_then", "open"], ...ext("whole"), went_below_zero: L.some((x) => x.whole < 0),
            note: "closed today (the trades closed in full and the parts closed by then, each after its own share of the cost) + the part still running, at every 1-minute close from the start of the trading day",
            rows: L.map((x) => [utc(x.t)!.slice(11), m2(x.whole), m2(x.whole - x.open), m2(x.open)]) },
          open_pl_by_minute: { columns: ["utc", "total", "buy", "sell", "buy_trades", "sell_trades"], ...ext("open"),
            note: "the part still running only, after the cost of its own lots: a trade leaves at its exit minute (Golden Map exit: its Golden Map exit minute, as in closed_today); a part closed at its first target leaves at that minute",
            rows: L.map((x) => [utc(x.t)!.slice(11), m2(x.open), m2(x.buy), m2(x.sell), x.buyN, x.sellN]) } }; })(),
      dot_by_hour: grid.h1Dots(d0, Date.now()).map((x) => ({ h1_closed_utc: utc(x.e), dot: x.dot || null })) };
  }

  if (section === "versions" || section === "switches") return { ...base, ...(await versionsSection(section, a, f, data, p)) };

  // timeframes (section C): the play x chart heat map, the rankings of the pairs, the stat block of every chart for each play
  if (section === "timeframes") {
    const dFrom = ymd(a.from), dTo = ymd(a.to);
    const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
    const per = periodRange(days, dFrom, dTo), T = timeframesData(p, f, per.from, per.to);
    const cj = (c: TfCell) => (c.n ? { trades: c.n, total: m2(c.total), per_trade: m2(c.perTrade), win_rate_pct: m2(c.winRate * 100), profit_factor: c.pf == null ? "no losses" : m2(c.pf), ...(c.n < 30 ? { few_trades: true } : {}) } : null);
    const pj = (c: TfCell) => ({ pair: `${SHORT[c.play]} ${tfName(c.tf)}`, trades: c.n, total: m2(c.total), per_trade: m2(c.perTrade), win_rate_pct: m2(c.winRate * 100), ...(c.n < 30 ? { few_trades: true } : {}) });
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

  // results
  const dFrom = ymd(a.from), dTo = ymd(a.to);
  const days: DayMode = dFrom || dTo ? "custom" : pick(a.days, DAYS, "all");
  const per = periodRange(days, dFrom, dTo), R = resultsData(p, f, per.from, per.to, data.four), st = R.st, eq = R.eq;
  const dd = (x: { usd: number; t: string; from: string } | undefined) => (x && x.usd < 0 ? { usd: m2(x.usd), low_utc: utc(Date.parse(x.t)), from_utc: utc(Date.parse(x.from)) } : null);
  const half = (s: Stat) => ({ trades: s.n, win_rate_pct: m2(s.winRate * 100), total: m2(s.total) });
  return { ...base, section: "results (B)", period: per.dayLabel, basis: `trades by the trading day of their entry, closed only; ${filters.exit} exit, ${filters.lot}, ${filters.cost}; equity figures for the Golden Map exit (open trades marked at every 1-minute close / at the minute's worst price)`,
    profit: m2(st.total), stat_block: statJson(st),
    tiles: { a_day: m2(st.total / Math.max(1, st.days)), trades_a_day: m2(st.n / Math.max(1, st.days)), trades: st.n, deepest_fall: dd(eq?.peak), deepest_fall_inside_minute: dd(eq?.peakIn),
      closed_drawdown: st.dd < 0 ? { usd: m2(st.dd), from_utc: utc(st.ddFrom), to_utc: utc(st.ddTo) } : null, below_best_balance: dd(eq?.below), below_best_balance_inside_minute: dd(eq?.belowIn),
      worst_day: st.worstDay ? { day: st.worstDay.day, usd: m2(st.worstDay.usd) } : null, lowest_day: st.lowDay ? { day: st.lowDay.day, usd: m2(st.lowDay.usd) } : null,
      win_rate_pct: m2(st.winRate * 100), losing_weeks: `${st.losingWeeks} of ${st.weeks}`, losing_days: `${st.losingDays} of ${st.days}`, profit_factor: st.pf == null ? null : m2(st.pf) },
    in_plain_words: R.leads.map((x) => ({ title: x.t, text: x.s, needs_a_look: !!x.warn })),
    days: R.balance.map((x) => ({ day: x.day, usd: m2(x.usd), balance: m2(x.balance), lowest_equity: x.low == null ? null : m2(x.low), losing: x.usd < 0 })),
    weeks: [...R.weekRows.map((w) => ({ week_of: w.w, trades: w.n, total: m2(w.v), lowest_day: w.lo ? { day: w.lo[0], usd: m2(w.lo[1]) } : null, losing_days: `${w.losingDays} of ${w.days}` })),
      { week_of: "TOTAL", trades: st.n, total: m2(st.total), lowest_day: st.lowDay ? { day: st.lowDay.day, usd: m2(st.lowDay.usd) } : null, losing_days: `${st.losingDays} of ${st.days}` }],
    plays: { ...Object.fromEntries(SHORT.map((s, k) => [s, statJson(statOf(R.plays[k], st.total, f.cost))])), Total: statJson(statOf(R.ts, st.total, f.cost)) },
    plays_by_exit: Object.fromEntries(R.exitTable.map(({ k, vs }) => [k < 0 ? "Total" : SHORT[k], Object.fromEntries(EXITS.map(([, l], j) => [l, j ? { total: m2(vs[j]), vs_golden_map: m2(vs[j] - vs[0]) } : { total: m2(vs[0]) }]))])),
    plays_by_side: Object.fromEntries(R.bySide.map(({ k, a: x, b: y }) => [k < 0 ? "Total" : SHORT[k], { buy: half(x), sell: half(y) }])),
    plays_by_daily_trend: Object.fromEntries(R.byTrend.map(({ k, a: x, b: y }) => [k < 0 ? "Total" : SHORT[k], { with: half(x), against: half(y) }])),
    trades_by_result: R.bins.map((b) => ({ from_usd: m2(b.from), to_usd: m2(b.to), trades: b.n })),
    buy_and_sell_by_week: R.buySell.map((x) => ({ week_of: x.w, buy: m2(x.buy), sell: m2(x.sell) })),
    trades_a_day: { average: m2(st.n / Math.max(1, st.days)), days: R.perDay.map((x) => ({ day: x.d, trades: x.n })) },
    parts_of_the_day_pkt: PARTS.map(([k, l, h0, h1]) => ({ part: l, hours_pkt: `${String(h0).padStart(2, "0")}:00-${String(h1 - 1).padStart(2, "0")}:59`, key: k })),
    rows: [...R.ts].sort((x, y) => y.t0 - x.t0).slice(0, Math.min(3000, Math.max(0, Number(a.rows) || 0))).map(tradeJson) };
}

// ---- Golden Grid versions (Kaiser 20 Dec pack): the version row and the Switches tab, the same code as the page ----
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
    R7: "stand-aside (Shield, Balance): the version's 1-lot paper line below its 20-day average at a day's close -> next trading day out", exits: "Power / Balance: E1 every Rebound target 4 x stop distance, 4-hour close; E2 with-trend Bounce = Run; E3 with-trend Reclaim half at the first target, rest stop at entry, 16:45 New York; E4 against-trend Reclaim target 2 x first-target distance, 16:45 New York; Reclaim stop = first 5-minute close beyond the row stop, at least $10; the rest Golden Map",
    first_days: `the trend switch and S1 of ${LIVE_START} to ${FILE_STATES_END} are Kaiser's file states` };
  const swJson = (x: SwDay, d?: VDay) => ({ day: x.day, trend_side: x.trend || null, trend_switch: x.ts ? "closed" : "open", s1: x.s1 ? "closed" : "open", fed_day: x.fed, atr14_prev_close: x.atr == null ? null : m2(x.atr),
    ...(d ? { weekly_cap_stopped: d.cap, stand_aside: d.aside, skipped: d.skipped, skipped_would_have_made: m2(d.skippedV), day_result: m2(d.lot) } : {}) });
  if (section === "versions") {
    if (src === "backtest") {
      if (!bt) return { section: "versions", source: "backtest", error: "the back-test files are not on this server" };
      const sum = F ? summaryOf(F.btSummary) : null;
      return { section: "versions", source: "backtest (Kaiser's files, engine zones 2021-2026)", year, basis: "after $17 a lot; lot used and 1 lot",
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
