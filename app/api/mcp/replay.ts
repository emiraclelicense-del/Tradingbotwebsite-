// The connector's replay and product_switches tools (user 22 Dec: everything of the site in the connector).
//  - replay: the Golden Replay page (/replay, 22 Dec items 8 and 9) - its days, the trades of a day, one trade with its
//    1-minute candles - the same rows the page plays (app/api/replay/data.ts)
//  - product_switches: the dashboard Switches tab card "The switches of each product" (Golden Grid, Golden Signals, Golden Harvest)
//    and, on request, Golden Harvest with / without each 22 Dec change (the same code as the card)
import type { SupabaseClient } from "@supabase/supabase-js";
import { dropRowCache, GRID_SW } from "../../golden-demos/engine";
import { goldenForTools } from "../../golden-snapshot";
import { boardOut, statDetail } from "../../switch-cards/server";
import { PRODUCTS3 } from "../../switch-cards/short";
import { pastSum, weeksOf, type PartOut, type PastYear, type Side, type StatRow } from "../../switch-cards/stat-file";
import type { SwProduct } from "../../golden-demos/switch-log";
import { tradingDayEnd, tradingDayStart } from "../../trading-day";
import { asBooked, BOOKED_ARG, checkTrades } from "./booked";
import { weekCandles } from "../replay/candles";
import { HEAD, build, mondayOf, weekTrades } from "../replay/data";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;
type A = Record<string, unknown>;
const BOOL_SW = Object.entries(GRID_SW).filter(([, v]) => typeof v === "boolean").map(([k]) => k);
const isoMin = (m: unknown) => (typeof m === "number" && Number.isFinite(m) ? new Date(m * 60000).toISOString().replace(".000Z", "Z") : null);
const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const m2 = (v: number) => Math.round(v * 100) / 100;
// 29 Dec: a long question lets the other requests of the site (pages, the demo accounts' feed) through between two steps, for about as
// long as a step took (at most half a second); the switch cards without the server's copy work no longer than a minute (what is not
// reached by then says so)
const WORK_MAX = 60_000;
const breathe = (took = 0) => new Promise((r) => setTimeout(r, Math.min(500, Math.max(5, took))));

export const REPLAY_TOOLS = [
  {
    name: "replay",
    description: "Golden Replay page (/replay, 22 Dec items 8 and 9): the Golden Grid trades from 26 Oct played on the gold 1-minute chart, the same rows the page plays (its switches as the page opens, Golden Map exit, the lot used, after $17 a lot). "
      + "part=days (default): every trading day (to 17:00 New York, named by the date it ends on) with trades taken, result (lot used, after cost), wins, losses, skipped. "
      + "part=trades with day: the day's rows, taken and skipped (skip = the rule), with entry / stop / target / exit (UTC), the first-target time, result at 1 lot and at the lot used, Run / Strike / Guard, dot, H1 / H4 ADX, tide, m5stop, which new switch acted (switch); filters play, chart, taken. "
      + "part=trade with id: one row and its 1-minute candles from 30 minutes before the entry to 30 minutes after the exit. part=candles with day: that trading day's 1-minute candles [time UTC, open, high, low, close, tick volume]. "
      + "switches: the Golden Grid with switches changed, e.g. 'sc=off,bt=off' (the page's with / without).",
    inputSchema: {
      type: "object",
      properties: {
        part: { type: "string", description: "days (default), trades, trade or candles" },
        day: { type: "string", description: "trades / candles: the trading day YYYY-MM-DD" },
        id: { type: "string", description: "trade: the row id (from part=trades)" },
        from: { type: "string", description: "days: first trading day YYYY-MM-DD" },
        to: { type: "string", description: "days: last trading day YYYY-MM-DD" },
        play: { type: "string", description: "trades: all (default), bounce, break, rebound or reclaim" },
        chart: { type: "string", description: "trades: all (default) or one chart, e.g. M1, M5, M15, H1" },
        taken: { type: "string", description: "trades: all (default), taken or skipped" },
        trades: BOOKED_ARG,
        switches: { type: "string", description: "Golden Grid switches changed from the page, e.g. 'sc=off,bt=off'. Keys: " + BOOL_SW.join(", ") },
      },
    },
  },
  {
    name: "product_switches",
    description: "The short switch board of Golden Grid, Golden Harvest and Golden Signals (30 Dec): every card and its parts, and the list 'Switched off', each with key, state (on / off), since when, and three rows with the result if ON, if OFF and ON minus OFF: today and since 26 October 2026 (team zones, at the lots of the account card, Ladder), and 2007 to 25 October 2026 (computer zones, page lots, not the account; never add the two). "
      + "If on / if off = the product with only this card or part another way, worked out from the start of the period; a card = all its parts off together. Without product: the states of the three products. "
      + "With key (a card or part, e.g. 'releases' or 'p:sw') and detail = days, weeks, trades or years: what stands behind a row. This tool can never turn a switch on or off.",
    inputSchema: {
      type: "object",
      properties: {
        product: { type: "string", description: "golden_grid, golden_harvest or golden_signals: its board with the figures (default: the states of all three, without figures)" },
        key: { type: "string", description: "with product: only these cards or parts, comma separated keys, e.g. 'releases' or 'rw,mt'. c: or p: in front picks the card or the part when both have the same key" },
        detail: { type: "string", description: "with product and one key: days (the days it did something), weeks, trades (with day, or from / to) or years (the years before 26 October 2026)" },
        period: { type: "string", description: "with detail days / trades: since (default, since 26 October 2026) or today" },
        day: { type: "string", description: "with detail=trades: the trading day YYYY-MM-DD" },
        from: { type: "string", description: "with detail: first trading day YYYY-MM-DD" },
        to: { type: "string", description: "with detail: last trading day YYYY-MM-DD" },
      },
    },
  },
];

function swOf(v: unknown) {
  const out: Record<string, boolean> = {};
  if (typeof v === "string") for (const kv of v.split(",")) {
    const [k, x] = kv.split("=").map((s) => s.trim());
    if (BOOL_SW.includes(k) && (x === "on" || x === "off")) out[k] = x === "on";
  }
  return out;
}
const rowObj = (x: (string | number | null)[]) => {
  const o: Record<string, unknown> = Object.fromEntries(HEAD.map((k, i) => [k, x[i]]));
  return {
    id: o.id, day: o.day, play: o.play, chart: o.chart, side: o.side === 1 ? "buy" : "sell", taken: o.taken === 1, skip_rule: o.skip || null,
    entry_utc: isoMin(o.entryMin), entry: o.entry, stop: o.stop, target: o.target, target_hit_utc: isoMin(o.targetMin), exit_utc: isoMin(o.exitMin), exit: o.exit, exit_used: o.exitUsed,
    result_1lot: o.result1lot, lot: o.lot, result_at_lot_after_cost: o.result1lot != null && o.lot != null ? m2(((o.result1lot as number) - 17) * (o.lot as number)) : null,
    run: o.run, strike: o.strike, guard: o.guard, dot: o.dot, h1_adx: o.h1adx, h4_adx: o.h4adx, tide: o.tide, day_run: o.dayRun, m5_stop: o.m5stop === 1, how: o.how || null, switch_acted: o.switch,
  };
};

// the short board: read from what the server program wrote (scripts/switch-snap.ts) and the team's file of the years before. Read only
const PK: Record<SwProduct, string> = { grid: "golden_grid", harvest: "golden_harvest", signals: "golden_signals" };
function switchBoardTool(a: A) {
  const page = "The switch board (Golden Dashboard, tab Switches; the pages of Golden Grid, Golden Harvest and Golden Signals)", state = (v: boolean) => (v ? "on" : "off"), sinceT = (s: string) => s || "before 2026-12-28";
  if (a.product == null || a.product === "") return { page, products: Object.fromEntries(PRODUCTS3.map((p) => { const b = boardOut(p); return [PK[p], { cards: b.cards.map((c) => ({ key: c.k, card: c.label, state: state(c.now), since: sinceT(c.since), parts: c.parts.map((x) => ({ key: x.k, part: x.label, state: state(x.now), since: sinceT(x.since) })) })), switched_off: b.off.map((x) => ({ key: x.k, switch: x.label })) }]; })) };
  const p = PRODUCTS3.find((x) => PK[x] === a.product); if (!p) throw new Error("product = golden_grid, golden_harvest or golden_signals");
  const b = boardOut(p), S = b.stats?.items ?? {}, want = typeof a.key === "string" && a.key.trim() ? a.key.split(",").map((x) => x.trim()) : null, hit = (t: "c" | "p", k: string) => !want || want.includes(k) || want.includes(`${t}:${k}`);
  const side = (x: Side) => ({ result: m2(x.usd), closed_trades: x.n, losing_days: x.losing, deepest_fall_with_open_trades: m2(x.fall) }), diff = (v: number) => (Math.abs(v) < 0.5 ? "ON changed nothing" : `ON ${v > 0 ? "saved" : "cost"} $${Math.abs(Math.round(v)).toLocaleString("en-US")}`);
  const row = (r?: StatRow) => (r ? { if_on: side(r.on), if_off: side(r.off), on_minus_off: m2(r.on.usd - r.off.usd), in_words: diff(r.on.usd - r.off.usd), days_it_did_something: r.days, helped_days: r.helped, hurt_days: r.hurt, trades_skipped: r.skipped, trades_taken: r.taken, trades_changed: r.changed, winners_among_them: r.won, ...(Math.abs(r.rest) >= 0.01 ? { of_it_from_the_lot_step_on_other_days: r.rest } : {}) } : "being worked out");
  const past = (l: PastYear[] | null) => { if (!l) return "not in yet"; const s = pastSum(l); return { if_on: s.on, if_off: s.off, on_minus_off: s.diff == null ? null : m2(s.diff), years: s.years, helped_years: s.helped, hurt_years: s.hurt, trades_skipped: s.skipped, winners_among_them: s.won, losing_days: { if_on: s.losingOn, if_off: s.losingOff }, deepest_fall_in_one_year: { if_on: s.fallOn, if_off: s.fallOff }, lots: "page lots, not the account" }; };
  const rows = (k: string, l: PastYear[] | null) => ({ today: row(S[k]?.today), since_26_october_2026: row(S[k]?.since), from_2007_to_25_october_2026: past(l), ...(S[k] ? { worked_out_utc: S[k].at } : {}) });
  const part = (x: PartOut) => ({ key: x.k, part: x.label, what: x.what, state: state(x.now), since: sinceT(x.since), ...(x.fix ? { note: x.fix } : {}), ...(x.tests ? { our_tests: x.tests } : {}), ...rows(`p:${x.k}`, x.past) });
  if (typeof a.detail === "string" && a.detail.trim()) {
    if (!want || want.length !== 1) throw new Error("detail: give one key, e.g. key=releases");
    const all = [...b.cards.flatMap((c) => c.parts), ...b.off], k0 = want[0].replace(/^[cp]:/, ""), c = want[0].startsWith("p:") ? undefined : b.cards.find((x) => x.k === k0), x = c ?? all.find((y) => y.k === k0); if (!x) throw new Error(`no card or part '${want[0]}' on ${PK[p]}`);
    const k = `${c ? "c" : "p"}:${k0}`, what = a.detail.trim().toLowerCase(), head = { page, product: PK[p], key: k, name: x.label, state: state(x.now) };
    if (what === "years") return { ...head, lots: "computer zones, page lots, not the account; with the Side stop, without the 7% side limit; compare on minus off, the base is not the same for every switch", years: x.past ?? "not in yet" };
    const d = statDetail(p, k); if (!d) return { ...head, note: "being worked out" };
    const f = ymd(a.day) || ymd(a.from), t = ymd(a.day) || ymd(a.to), L = (a.period === "today" ? d.today : d.since).filter((y) => (!f || y.day >= f) && (!t || y.day <= t)), lots = "team zones, at the lots of the account card (Ladder)";
    if (what === "weeks") return { ...head, lots, worked_out_utc: d.at, weeks: weeksOf(L).map((w) => ({ week_from: w.day, days: w.days, if_on: m2(w.on), if_off: m2(w.off), on_minus_off: m2(w.on - w.off), trades: w.n })) };
    if (what === "days") return { ...head, lots, worked_out_utc: d.at, days: L.map((y) => ({ day: y.day, if_on: y.on, if_off: y.off, on_minus_off: m2(y.on - y.off), trades: y.trades.length })) };
    if (what === "trades") { const T = L.flatMap((y) => y.trades.map((z) => ({ day: y.day, entry_utc: isoMin(z.t), play: ["bounce", "break", "rebound", "reclaim", "breakout"][z.play], chart: z.tf, side: z.dir > 0 ? "buy" : "sell", what: z.what, if_on: z.on, if_off: z.off, lot_if_on: z.lotOn, lot_if_off: z.lotOff }))); return { ...head, lots, worked_out_utc: d.at, count: T.length, ...(T.length > 1500 ? { note: "the newest 1,500; ask for a day or from / to" } : {}), trades: T.slice(0, 1500) }; }
    throw new Error("detail = days, weeks, trades or years");
  }
  const cards = b.cards.filter((c) => hit("c", c.k) || c.parts.some((x) => hit("p", x.k))).map((c) => ({ key: c.k, card: c.label, state: state(c.now), since: sinceT(c.since), ...(c.tests ? { our_tests: c.tests } : {}), ...rows(`c:${c.k}`, c.past), ...(c.parts.length > 1 ? { parts: c.parts.filter((x) => hit("c", c.k) || hit("p", x.k)).map(part) } : { what: c.parts[0].what }) })), off = b.off.filter((x) => hit("p", x.k)).map(part);
  if (want && !cards.length && !off.length) throw new Error(`no card or part ${want.join(", ")} on ${PK[p]}: ${[...b.cards.map((c) => c.k), ...b.cards.flatMap((c) => c.parts.map((x) => x.k)), ...b.off.map((x) => x.k)].filter((v, i, l) => l.indexOf(v) === i).join(", ")}`);
  return { page, product: PK[p], basis: "today and since 26 October 2026: team zones, at the lots of the account card (Ladder). 2007 to 25 October 2026: computer zones, page lots, not the account. Never add the two.", cards, switched_off: off };
}

export async function replayTool(name: string, a: A, pub: Db) {
  if (name === "product_switches") return switchBoardTool(a);

  const part = typeof a.part === "string" ? a.part.trim().toLowerCase() : "days";
  const sw = swOf(a.switches), changed = Object.keys(sw).length ? sw : undefined;
  if (part === "candles") {
    const day = ymd(a.day); if (!day) throw new Error("candles: day = YYYY-MM-DD");
    const b = await build({}), d = b.days.find((x) => x[0] === day);
    if (!d) throw new Error(`no replay day ${day} (days from 2026-10-26)`);
    const K = (await weekCandles(mondayOf(day))).filter((k) => k[0] >= (d[1] as number) - 60 && k[0] <= (d[2] as number));
    return { day, count: K.length, columns: "time_utc, open, high, low, close, tick_volume", candles: K.map((k) => [isoMin(k[0]), k[1], k[2], k[3], k[4], k[5]]) };
  }
  checkTrades(a);
  const b = await build(sw, asBooked(a));
  if (part === "days") {
    const f = ymd(a.from), t = ymd(a.to);
    const days = b.days.filter((d) => (!f || (d[0] as string) >= f) && (!t || (d[0] as string) <= t))
      .map((d) => ({ day: d[0], start_utc: isoMin((d[1] as number) - 60), taken: d[3], result_after_cost: d[4], wins: d[5], losses: d[6], skipped: d[7] }));
    return { page: "Golden Replay (/replay)", ...(changed ? { switches_changed: changed } : {}), data_read_at: b.readAt, count: days.length,
      total_after_cost: days.reduce((s, d) => s + (d.result_after_cost as number), 0), days };
  }
  if (part === "trades") {
    const day = ymd(a.day); if (!day) throw new Error("trades: day = YYYY-MM-DD");
    const play = typeof a.play === "string" ? a.play.trim().toLowerCase() : "all", chart = typeof a.chart === "string" ? a.chart.trim().toUpperCase() : "ALL";
    const tk = typeof a.taken === "string" ? a.taken.trim().toLowerCase() : "all";
    const rows = (await weekTrades(b, mondayOf(day))).filter((x) => x[1] === day).map(rowObj)
      .filter((r) => (play === "all" || String(r.play).toLowerCase() === play) && (chart === "ALL" || String(r.chart).toUpperCase() === chart) && (tk === "all" || (tk === "taken") === r.taken));
    const taken = rows.filter((r) => r.taken);
    return { page: "Golden Replay (/replay)", day, ...(changed ? { switches_changed: changed } : {}), count: rows.length, taken: taken.length, skipped: rows.length - taken.length,
      taken_result_after_cost: m2(taken.reduce((s, r) => s + (r.result_at_lot_after_cost ?? 0), 0)), note: "only closed trades are replayed (an open trade has no exit yet)", trades: rows };
  }
  if (part === "trade") {
    const id = typeof a.id === "string" ? a.id.trim() : ""; if (!id) throw new Error("trade: id = the row id from part=trades");
    for (const [w, list] of b.byWeek) {
      if (!list.some((x) => String(x[0]) === id)) continue;
      const x = (await weekTrades(b, w)).find((y) => String(y[0]) === id)!, r = rowObj(x);
      const K = (await weekCandles(w)).filter((k) => k[0] >= (x[5] as number) - 30 && k[0] <= (x[10] as number) + 30);
      return { trade: r, candles_columns: "time_utc, open, high, low, close, tick_volume", candles: K.map((k) => [isoMin(k[0]), k[1], k[2], k[3], k[4], k[5]]) };
    }
    throw new Error(`no replay trade ${id}`);
  }
  throw new Error("part = days, trades, trade or candles");
}
