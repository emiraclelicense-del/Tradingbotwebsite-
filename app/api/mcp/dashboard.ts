// The connector's golden_dashboard tool (Kaiser 18 Dec design, Part 6): the Golden Dashboard, the website's opening page, section by
// section with the SAME numbers the page shows (the page and this tool use the same code: app/dashboard/data.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { COST, loadGolden, periodRange, type DayMode, type LiveBar } from "../../golden-demos/engine";
import { tradingDayOf, tradingDayStart } from "../../trading-day";
import { DEFAULT_FILTERS, DOTS, EXITS, PARTS, PRODUCTS, SHORT, gridOf, productOf, statOf, todayStart, type CT, type ExitK, type Filters, type Product, type Stat } from "../../dashboard/model";
import { resultsData, timeframesData, todayData, todayTiles, type TfCell } from "../../dashboard/data";
import { tfName } from "../../dashboard/ui-text";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;
const SECTIONS = ["today", "results", "timeframes", "time", "conditions", "switches", "exits", "zones", "signals", "risk", "combinations", "day"] as const;
const READY = ["today", "results", "timeframes"];
const DAYS = ["today", "yesterday", "week", "lastweek", "7", "14", "month", "lastmonth", "all"] as const;

export const DASH_TOOL = {
  name: "golden_dashboard",
  description: "Golden Dashboard, the website's opening page (/, Kaiser 18 Dec design): every statistic of Golden Grid, Golden Signals or Golden Harvest (one product at a time, at its own lots and exit) with the SAME numbers the page shows. Built section by section: "
    + `ready now: ${READY.join(", ")}; coming in the design's order: ${SECTIONS.filter((x) => !READY.includes(x)).join(", ")}. `
    + "today = section A, the Live tab on the page (closed today by exit time, open now at the last 1-minute close, if closed now, at the stops, the three product cards, lots open, open trades, today's closed trades, the open profit minute by minute, the dot hour by hour). "
    + "timeframes = section C for a period: the play x chart heat map (trades, total, per trade, win rate, profit factor; under 30 trades marked few), the 10 best and 10 weakest play + chart pairs by total and by per trade (30 trades or more), and the standard stat block of every chart for all plays and each play. "
    + "results = section B for a period (trades by the trading day of their entry, as the Golden Grid page): the standard stat block, the tiles (a day, deepest fall with open trades minute by minute, closed drawdown, below the best balance, worst day), the plain-words leads, every day (balance and the day's lowest equity), every week with its lowest day and TOTAL, the four plays, each play by exit / side / daily trend, trades by result, buy and sell by week, trades a day. "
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

export async function dashboardTool(pub: Db, a: Record<string, unknown>) {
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
    const card = (k: Product) => { const d = days[k]!, b = d.bk, q = prods[k]!, parts: Record<string, number> = {};
      for (const t of d.closed) { const x = t.tier === "Grid" || !t.tier ? "golden_grid" : t.tier === "Test" ? "tests" : "signals"; parts[x] = (parts[x] ?? 0) + 1; }
      return { banked: { trades: b.rows.filter((x) => x.f > 0).length, usd: m2(b.banked.t) }, open_now: { trades: b.n, lots_still_open: m2(b.lots.t), lots_whole: m2(b.lotsAll.t), usd: m2(b.pl.t + d.adj * b.lotsAll.t) }, closed_today: { trades: d.closed.length, won: d.won, usd: m2(d.usd) },
        ...(k === "signals" ? { open_signals: b.rows.map((x) => ({ play: SHORT[x.r.play], chart: tfName(x.r.tf), side: x.r.side.toLowerCase(), tier: q.tier.get(x.r.tk ?? x.r.key) ?? null, lot: m2(x.lot), sent_utc: utc(Date.parse(x.r.rl!.t0)) })) } : {}),
        ...(k === "harvest" ? { closed_parts: parts, note: "Harvest's closed trades are Golden Grid trades plus signals (and tests), at its own lots, so its dollars are not compared with the Golden Grid" } : {}) }; };
    return { ...base, section: "today (A)", trading_day: tradingDayOf(Date.now()), trading_day_start_utc: utc(d0), price_now: bk.px, price_utc: bk.pxT || null,
      tiles: { closed_today: { usd: m2(D.usd), trades: D.closed.length, won: D.won, lost: D.lost, note: "closed since the start of the trading day, by exit time" },
        banked_today: { usd: m2(T.banked), trades: bk.rows.filter((b) => b.f > 0).length, note: "the parts of the open trades closed at their first target (Golden Map exit Run / Split 1/2, Guard 30 %), before cost" },
        open_now: { usd: m2(T.open), trades: bk.n, lots_still_open: m2(bk.lots.t), lots_whole: m2(bk.lotsAll.t), note: "the rest of the open trades at the last 1-minute close, after the $17 cost of the whole lots" },
        if_closed_now: m2(D.usd + T.banked + T.open),
        at_the_stops: { usd: m2(T.stops), at_least: bk.m5n > 0, m5_close_stops: bk.m5n, at_row_stops: m2(T.rowStops), without_stop: bk.noStop, note: "the loss if every open trade hits its stop; stops that act on an M5 close (M1-M6, Rebound / Reclaim at entry -/+ $10) can end beyond it" } },
      products: Object.fromEntries(PRODUCTS.map(([k, n]) => [n, card(k)])),
      from_stops_to_targets: { at_the_stops: m2(T.stops), now: m2(T.banked + T.open), at_first_targets: m2(T.tgt), note: "the open trades in all (banked + open)" },
      lots_open: { by_play: Object.fromEntries(SHORT.map((s, i) => [s, { lots: m2(bk.lots.play[i]), trades: bk.byPlay[i] }])), buy: { lots: m2(bk.lots.buy), trades: bk.rows.filter((b) => b.dir === 1).length },
        sell: { lots: m2(bk.lots.sell), trades: bk.rows.filter((b) => b.dir === -1).length }, past_first_target: bk.hitN },
      open_trades: [...bk.rows].sort((x, y) => (y.pl == null ? -Infinity : y.pl + y.banked) - (x.pl == null ? -Infinity : x.pl + x.banked)).map((b) => ({ key: b.r.tk ?? b.r.key, play: SHORT[b.r.play], chart: tfName(b.r.tf), side: b.dir === 1 ? "buy" : "sell", tier: p.tier.get(b.r.tk ?? b.r.key) ?? null,
        opened_utc: utc(Date.parse(b.r.rl!.t0)), entry: b.e, stop: b.stopMin ?? b.stop, stop_on_m5_close: b.m5, first_target: b.t1, lot: m2(b.lot), lot_still_open: m2(b.openLot), banked_usd: m2(b.banked), open_usd: b.pl == null ? null : m2(b.pl + adj * b.lot),
        open_before_cost: b.plGross == null ? null : m2(b.plGross), cost: adj ? 0 : -m2(COST * b.lot), trade_usd: b.pl == null ? null : m2(b.banked + b.pl + adj * b.lot), past_first_target: b.hit, first_target_utc: b.hitT ? utc(Date.parse(b.hitT)) : null })),
      closed_today: D.closed.map(tradeJson),
      open_pl_by_minute: { columns: ["utc", "total", "buy", "sell", "buy_trades", "sell_trades"], note: "the open part only: a part banked at its first target leaves the line at that minute",
        rows: bk.line.map((x) => [utc(x[0])!.slice(11), m2(x[1] + adj * (x[8] + x[9])), m2(x[2] + adj * x[8]), m2(x[3] + adj * x[9]), x[4], x[5]]) },
      dot_by_hour: grid.h1Dots(d0, Date.now()).map((x) => ({ h1_closed_utc: utc(x.e), dot: x.dot || null })) };
  }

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
