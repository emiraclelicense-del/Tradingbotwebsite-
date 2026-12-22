// The connector's replay and product_switches tools (user 22 Dec: everything of the site in the connector).
//  - replay: the Golden Replay page (/replay, Kaiser 22 Dec items 8 and 9) - its days, the trades of a day, one trade with its
//    1-minute candles - the same rows the page plays (app/api/replay/data.ts)
//  - product_switches: the dashboard Switches tab card "The switches of each product" (Golden Grid, Golden Signals, Golden Harvest)
//    and, on request, Golden Harvest with / without each 22 Dec change (the same code as the card)
import type { SupabaseClient } from "@supabase/supabase-js";
import { GRID_SW } from "../../golden-demos/engine";
import { goldenForTools } from "../../golden-snapshot";
import { HV_CHANGES, HV_SW, hvGolden, hvRecord, hvStats, hvTier, hvWithout } from "../../golden-harvest/harvest";
import { ALL_FILTERS as SIG_SW, planSources } from "../../golden-signals/report";
import { FAMS, isOn } from "../../dashboard/switch-fams";
import { weekCandles } from "../replay/candles";
import { HEAD, build, mondayOf, weekTrades } from "../replay/data";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;
type A = Record<string, unknown>;
const BOOL_SW = Object.entries(GRID_SW).filter(([, v]) => typeof v === "boolean").map(([k]) => k);
const isoMin = (m: unknown) => (typeof m === "number" && Number.isFinite(m) ? new Date(m * 60000).toISOString().replace(".000Z", "Z") : null);
const ymd = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const m2 = (v: number) => Math.round(v * 100) / 100;

export const REPLAY_TOOLS = [
  {
    name: "replay",
    description: "Golden Replay page (/replay, Kaiser 22 Dec items 8 and 9): the Golden Grid trades from 26 Oct played on the gold 1-minute chart, the same rows the page plays (its switches as the page opens, Golden Map exit, the lot used, after $17 a lot). "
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
        switches: { type: "string", description: "Golden Grid switches changed from the page, e.g. 'sc=off,bt=off'. Keys: " + BOOL_SW.join(", ") },
      },
    },
  },
  {
    name: "product_switches",
    description: "Golden Dashboard, Switches tab card 'The switches of each product' (user 22 Dec): every switch by family with its state (on / off) on Golden Grid (its page), Golden Signals (the lists' fixed set) and Golden Harvest (its own board, acting on its Golden Grid trades), and which ones differ. "
      + "harvest_without=true adds the card 'Golden Harvest · with / without each 22 Dec change': since 26 Oct at its lot plan after cost, one change undone at a time (profit and equity drawdown with / without; takes a few seconds).",
    inputSchema: {
      type: "object",
      properties: {
        harvest_without: { type: "boolean", description: "also work out Golden Harvest with / without each 22 Dec change (default false)" },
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

export async function replayTool(name: string, a: A, pub: Db) {
  if (name === "product_switches") {
    const prods: [string, object][] = [["golden_grid", GRID_SW], ["golden_signals", SIG_SW], ["golden_harvest", HV_SW]];
    const all = FAMS.flatMap(([, , l]) => l);
    const out: Record<string, unknown> = {
      page: "Golden Dashboard (/), Switches tab: The switches of each product",
      on_count: Object.fromEntries(prods.map(([p, f]) => [p, `${all.filter(([k]) => isOn(f, k)).length} of ${all.length}`])),
      families: FAMS.map(([fam, what, list]) => ({ family: fam, what, switches: list.map(([k, label]) => {
        const st = prods.map(([, f]) => isOn(f, k));
        return { key: k, switch: label, ...Object.fromEntries(prods.map(([p], i) => [p, st[i] ? "on" : "off"])), differs: st.some((x) => x !== st[0]) };
      }) })),
      note: "Golden Grid: the switches of its page. Golden Signals: the lists' own fixed set. Golden Harvest: its own board (its signal and test trades follow the Golden Signals lists).",
    };
    if (a.harvest_without === true) {
      const data = await goldenForTools(pub);
      if (data.error) throw new Error(data.error);
      const src = planSources(data), tier = hvTier(src), full = hvStats(hvRecord(hvGolden(data, HV_SW, "all"), src, HV_SW), data.four, tier);
      if (!full) throw new Error("no Golden Harvest figures");
      const base = { profit: full.st.profit, dd: full.st.eq.peak.usd };
      out.harvest_with_without = {
        basis: "since 26 Oct, Golden Harvest lot plan, Golden Map exit, after cost; one change undone at a time, the rest as on its board; drawdown = equity peak to low",
        with_now: { profit_after_cost: m2(base.profit), drawdown: m2(base.dd) },
        changes: HV_CHANGES.map((c) => {
          const R = hvWithout(data, src, HV_SW, c), h = R ? hvStats(R, data.four, tier) : null;
          return h ? { change: c.label, without_profit: m2(h.st.profit), the_change_makes: m2(base.profit - h.st.profit), drawdown_with: m2(base.dd), drawdown_without: m2(h.st.eq.peak.usd) }
            : { change: c.label, without: "off on the board" };
        }),
      };
    }
    return out;
  }

  const part = typeof a.part === "string" ? a.part.trim().toLowerCase() : "days";
  const sw = swOf(a.switches), changed = Object.keys(sw).length ? sw : undefined;
  if (part === "candles") {
    const day = ymd(a.day); if (!day) throw new Error("candles: day = YYYY-MM-DD");
    const b = await build({}), d = b.days.find((x) => x[0] === day);
    if (!d) throw new Error(`no replay day ${day} (days from 2026-10-26)`);
    const K = (await weekCandles(mondayOf(day))).filter((k) => k[0] >= (d[1] as number) - 60 && k[0] <= (d[2] as number));
    return { day, count: K.length, columns: "time_utc, open, high, low, close, tick_volume", candles: K.map((k) => [isoMin(k[0]), k[1], k[2], k[3], k[4], k[5]]) };
  }
  const b = await build(sw);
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
