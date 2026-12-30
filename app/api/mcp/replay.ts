// The connector's replay and product_switches tools (user 22 Dec: everything of the site in the connector).
//  - replay: the Golden Replay page (/replay, 22 Dec items 8 and 9) - its days, the trades of a day, one trade with its
//    1-minute candles - the same rows the page plays (app/api/replay/data.ts)
//  - product_switches: the dashboard Switches tab card "The switches of each product" (Golden Grid, Golden Signals, Golden Harvest)
//    and, on request, Golden Harvest with / without each 22 Dec change (the same code as the card)
import type { SupabaseClient } from "@supabase/supabase-js";
import { dropRowCache, GRID_SW } from "../../golden-demos/engine";
import { goldenForTools } from "../../golden-snapshot";
import { quarterSw } from "../../quarter-store";
import { HV_CHANGES, hvSw, hvGolden, hvRecord, hvStats, hvTier, hvWithout } from "../../golden-harvest/harvest";
import { planSources } from "../../golden-signals/report";
import { BOARD_PRODUCTS, board, boardLines } from "../../switch-cards/board";
import { didOf, figOf, runOf, type Fig, type Run } from "../../switch-cards/compute";
import type { FlipRes } from "../../switch-cards/flips.worker";
import { LINES, PP_SW, notUsed, notUsedWhy, PRODUCT_NAME, flipOf, lineOn, mergedKey, mergedOn, onOf, paperOf, setKey, swOf as cardSw, type CardProduct } from "../../switch-cards/list";
import { snapRuns } from "../../switch-cards/snap-read";
import { switchChanges } from "../../switch-store";
import { tradingDayEnd, tradingDayStart } from "../../trading-day";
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
        switches: { type: "string", description: "Golden Grid switches changed from the page, e.g. 'sc=off,bt=off'. Keys: " + BOOL_SW.join(", ") },
      },
    },
  },
  {
    name: "product_switches",
    description: "Golden Dashboard, Switches tab card 'The switches of each product': every switch in the board's groups after the 22 Dec clean-up (merged pairs as one switch with their paper lines, 'Off, on paper' folded) with its state (on / off / paper / not used) on Golden Grid (its page), Golden Signals (the lists' fixed set) and Golden Harvest (its own board, acting on its Golden Grid trades), and which ones differ. "
      + "cards=golden_grid|golden_signals|golden_harvest adds the switch cards of that product (the dashboard's cards): for each switch what it did (trades skipped / taken / changed), On and Off (total, trades, drawdown - Golden Grid and Golden Harvest: the deepest equity fall with the open trades, minute by minute; Golden Signals: closed results - worst day, losing days) and switch_on_makes, its paper lines, for the period from / to (default the whole record); switch='sc,bt' limits it to some switches (the figures are the copy the server works out every few minutes, data_utc says from when). "
      + "harvest_without=true adds the card 'Golden Harvest · with / without each 22 Dec change': since 26 Oct at its lot plan after cost, one change undone at a time (profit and equity drawdown with / without; takes a few seconds).",
    inputSchema: {
      type: "object",
      properties: {
        harvest_without: { type: "boolean", description: "also work out Golden Harvest with / without each 22 Dec change (default false)" },
        cards: { type: "string", description: "golden_grid, golden_signals or golden_harvest: add that product's switch cards with their figures" },
        switch: { type: "string", description: "with cards: only these switches, comma separated keys (e.g. 'sc,bt,rtc'); default every switch" },
        from: { type: "string", description: "with cards: first trading day YYYY-MM-DD (default the whole record)" },
        to: { type: "string", description: "with cards: last trading day YYYY-MM-DD (default the whole record)" },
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
    const own = switchChanges(), B = board({}, quarterSw(), own), all = boardLines(B), PK: Record<CardProduct, string> = { grid: "golden_grid", signals: "golden_signals", harvest: "golden_harvest" };
    const out: Record<string, unknown> = {
      page: "Golden Dashboard (/), Switches tab: The switches of each product",
      on_count: Object.fromEntries(BOARD_PRODUCTS.map((p) => [PK[p], `${all.filter((l) => l.state[p] === "on").length} of ${all.length}`])),
      families: B.map((fm) => ({ family: fm.fam, what: fm.what, folded: fm.fold, cards: fm.cards.map((c) => ({ card: c.title ?? null, switches: c.lines.map((l) => ({
        key: l.k, switch: l.label, ...(l.parts.length ? { one_switch_for: l.parts } : {}), ...(l.paper.length ? { paper_lines: l.paper } : {}),
        ...Object.fromEntries(BOARD_PRODUCTS.map((p) => [PK[p], l.note?.[p] ? `${l.state[p]} (${l.note[p]})` : l.state[p]])), differs: BOARD_PRODUCTS.some((p) => l.state[p] !== l.state.grid) })) })) })),
      note: "Golden Grid: the switches of its page. Golden Signals: the lists' own fixed set. Golden Harvest: its own board (its signal and test trades follow the Golden Signals lists). Paper = worked out and shown, not traded. A merged switch is On when every part is on; Off turns its main part off.",
    };
    const cp = (Object.entries(PK).find(([, v]) => v === a.cards)?.[0] ?? null) as CardProduct | null;
    if (cp) {
      const data = await goldenForTools(pub);
      if (data.error) throw new Error(data.error);
      const f = cardSw(cp, {}, own), want = typeof a.switch === "string" && a.switch.trim() ? new Set(a.switch.split(",").map((x) => x.trim())) : null;
      const d0 = ymd(a.from), d1 = ymd(a.to), from = d0 ? tradingDayStart(d0) : 0, to = d1 ? tradingDayEnd(d1) : Infinity;
      const lines = LINES.filter((l) => !want || want.has(l.k)), stOf = (l: (typeof LINES)[number]) => (paperOf(f, l.k) || (PP_SW.has(l.k) && !lineOn(f, l)) ? "paper" : lineOn(f, l) ? "on" : "off");
      // 29 Dec: the runs come from the server's copy (snap-read.ts); only a switch it does not have is worked out here
      const snap = await snapRuns(cp, f), base: Run = snap?.base ?? runOf(cp, data, f), res: Record<string, FlipRes> = {}, t0 = Date.now(), LATE = "not worked out: the question took a minute; ask again with switch= and fewer switches";
      const fig = (x: Fig) => ({ total: m2(x.total), trades: x.n, drawdown: m2(x.dd), worst_day: x.worst ? { day: x.worst.day, usd: m2(x.worst.usd) } : null, losing_days: x.losing, days: x.days });
      const flip = async (k: string) => { if (res[k] || Date.now() - t0 > WORK_MAX) return; const s0 = Date.now(), kept = snap?.flips.get(k), r = kept ?? runOf(cp, data, flipOf(f, k)), on = !k.includes("=") && onOf(f, k), A = on ? base : r, Bx = on ? r : base;
        res[k] = { k, on: figOf(A, data, from, to), off: figOf(Bx, data, from, to), did: didOf(A, Bx, from, to) };
        if (!kept) dropRowCache(data);
        await breathe(Date.now() - s0); };
      const cards: Record<string, unknown>[] = [];
      out.switch_cards = {
        product: PRODUCT_NAME[cp], period: d0 || d1 ? `${d0 || "start"} to ${d1 || "now"}` : "the whole record", now: fig(figOf(base, data, from, to)),
        basis: "Golden Map after the $17 cost, at the lot used (Golden Grid base lot 0.1; Golden Harvest its lot plan; Golden Signals the tier lots); drawdown: Golden Grid and Golden Harvest with the open trades minute by minute (the deepest equity fall), Golden Signals closed results in entry order. six_years: the six-year back-test files hold the versions' switches only, none of these.",
        ...(snap ? { data_utc: snap.readAt } : {}),
        cards,
      };
      for (const l of lines) cards.push(await (async () => {
          if (notUsed(cp, l.k)) return { key: l.k, switch: l.label, state: "not used", note: notUsedWhy(cp, l.k) };
          // as the cards (cards.tsx lineRes): a merged line from its own key, On / Off the right way round
          let r: FlipRes | null = null;
          if (!l.merge) { await flip(l.k); r = res[l.k] ?? null; }
          else { const mk = mergedKey(f, l.merge); await flip(mk); for (const [, st] of l.merge.paper) await flip(setKey(st)); const q = res[mk];
            r = !q ? null : mergedOn(f, l.merge) ? { ...q, on: q.off, off: q.on, did: { skipped: q.did.taken, taken: q.did.skipped, changed: q.did.changed } } : q; }
          if (!r) return { key: l.k, switch: l.label, state: stOf(l), note: LATE };
          return { key: l.k, switch: l.label, state: stOf(l), what_it_did: r.did, on: fig(r.on), off: fig(r.off), switch_on_makes: m2(r.on.total - r.off.total),
            ...(l.merge ? { paper_lines: l.merge.paper.map(([lab, st]) => { const q = res[setKey(st)]; return q ? { line: lab, with_it: fig(q.on), from_now: m2(q.on.total - q.off.total) } : { line: lab, note: "not worked out" }; }) } : {}),
            six_years: "not in the six-year files" };
      })());
    }
    if (a.harvest_without === true) {
      const data = await goldenForTools(pub);
      if (data.error) throw new Error(data.error);
      await breathe(300);
      const src = planSources(data); await breathe(1000);
      const tier = hvTier(src); await breathe(300);
      const hs = hvSw(data), g = hvGolden(data, hs, "all"); await breathe(1000);
      const full = hvStats(hvRecord(g, src, hs), data.four, tier); await breathe(300);
      if (!full) throw new Error("no Golden Harvest figures");
      const base = { profit: full.st.profit, dd: full.st.eq.peak.usd };
      const changes: Record<string, unknown>[] = [];
      out.harvest_with_without = {
        basis: "since 26 Oct, Golden Harvest lot plan, Golden Map exit, after cost; one change undone at a time, the rest as on its board; drawdown = equity peak to low",
        with_now: { profit_after_cost: m2(base.profit), drawdown: m2(base.dd) },
        changes,
      };
      for (const c of HV_CHANGES) {
          const s0 = Date.now(), R = hvWithout(data, src, hs, c), h = R ? hvStats(R, data.four, tier) : null;
          changes.push(h ? { change: c.label, without_profit: m2(h.st.profit), the_change_makes: m2(base.profit - h.st.profit), drawdown_with: m2(base.dd), drawdown_without: m2(h.st.eq.peak.usd) }
            : { change: c.label, without: "off on the board" });
          if (changes.length % 6 === 0) dropRowCache(data);   // the rows of each setting are kept for a few changes only (memory)
          await breathe(Date.now() - s0);
      }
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
