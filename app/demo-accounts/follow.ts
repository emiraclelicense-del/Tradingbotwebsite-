// 28 Dec (team note, point 10b): the four demo accounts (Golden Grid, Signals, Harvest, Breakout) against their pages, trade by
// trade and day by day, at the same lots.
//   page = the product's Ladder line (the account card) from the day the accounts started: the text /api/demo-feed serves, which is
//          exactly what the EA (GoldenFollow_EA) copies (format in app/api/demo-feed/route.ts)
//   demo = the EA's own record of every open and close (trade_entries.demo_info, one row per half of a trade):
//          (half Q, 28 Dec note part 2: the quarter kept at the first target; EA v1.16: A2, B2, Q2 = lots added, X.. or why "lot" = lots closed
//          because the page had fewer: only their result counts, the trade's lot and prices are those of the lots it went on with)
//          GF|product|page key|half A/B/Q|lot|in price|in ms|out price|out ms|page entry|page entry ms|page stop|page target|why
// Every gap is demo minus page; for prices minus = worse for the demo. Page results are after the page's cost a lot, demo results are
// what the broker booked (spread in the prices, commission and swap in the result).
import { tradingDayOf, tradingDayStart } from "../trading-day";

export const FOLLOW_FROM = "2026-12-28";   // the trading day the accounts started first (the EA's InpFrom)
// 2 Jan 2027 (team note, fresh start): the accounts can start again with their first balances. Every start is a run of its own (the start days stand
// in runs.txt beside the feed's files, runs.ts): its trades are the ones entered from that trading day on until the next run. Money put in or taken
// out at the broker is no trade and is in no result
/** the time a run covers, unix ms: from its first trading day to the start of the next run */
export const runSpan = (runs: string[], from: string): [number, number] => { const k = runs.indexOf(from), z = runs[k + 1]; return [k <= 0 ? -Infinity : tradingDayStart(from), k >= 0 && z ? tradingDayStart(z) : Infinity]; };
export type FollowP = "grid" | "signals" | "harvest" | "breakout";
export const FOLLOW: { p: FollowP; name: string; start: number; floor: number; pct: number }[] = [
  { p: "grid", name: "Golden Grid", start: 100000, floor: 85000, pct: 15 },
  { p: "signals", name: "Golden Signals", start: 50000, floor: 45000, pct: 10 },
  { p: "harvest", name: "Golden Harvest", start: 50000, floor: 45000, pct: 10 },
  { p: "breakout", name: "Golden Breakout", start: 50000, floor: 45000, pct: 10 },
];
export const WAIT_MS = 10 * 60000;   // a page trade this young that the demo does not hold yet is "waiting", not missed

export type GfRow = { ea_key: string; side: string; timeframe?: string | null; result: string | null; profit_usd: number | string | null; demo_info: string | null };
export type PageT = { key: string; dir: 1 | -1; lot: number; t0: number; e: number | null; x: number | null; px: number | null; v: number | null; stop: number | null;
  q?: { lot: number; t1: number; x: number | null; px: number | null; v: number | null };   // the quarter kept at its first target (x null = still held)
  k?: { lot: number; from: number; x: number | null; px: number | null; v: number | null } };   // the part kept over 16:45 New York (x null = still held)
export type DemoT = { key: string; login: string; dir: 1 | -1; lot: number; t: number; e: number; x: number | null; px: number | null; v: number | null; open: boolean; banked: number; why: string;
  pageT0: number | null; stop: number | null; openLot: number; q?: { lot: number; open: boolean; x: number | null; px: number | null; v: number; why: string } };
export type State = "same" | "page open" | "demo open" | "both open" | "waiting" | "missed" | "extra";
export type CmpT = { key: string; day: string; play: string; tf: string; dir: 1 | -1; state: State; page: PageT | null; demo: DemoT | null; note: string;
  dE: number | null; dX: number | null; dT: number | null; dTx: number | null; dLot: number | null; gap: number | null };
// page / demo: closed results; price = the same trades at the same lots (prices, times, costs); lot = the demo's lot against the page's;
// missed / extra = trades on one side only; half = closed on one side while the other still holds it. price + lot + missed + extra + half = demo - page
export type CmpSum = { pageN: number; demoN: number; same: number; missed: number; extra: number; waiting: number; page: number; demo: number; gap: number;
  gPrice: number; gLot: number; gMissed: number; gExtra: number; gHalf: number };
export type Compare = { p: FollowP; name: string; from: string; feed: boolean; feedAt: number | null; start: number; login: string; balance: number; stopLine: number; openN: number; openLots: number; atStops: number | null;
  high: number; dayStart: number; step: number | null;   // highest closed balance, balance at the start of the trading day, the Ladder step of the page's line from it (null: Golden Breakout by its own rule)
  total: CmpSum; days: (CmpSum & { day: string })[]; trades: CmpT[] };

// the Ladder rule (golden-demos/acct-lines.ts LADDER): balance / (1.2 x the start), down to 0.25, at least 0.75, at most 2
export const ladderStep = (bal: number, acct: number) => Math.min(2, Math.max(0.75, Math.floor(bal / (1.2 * acct) / 0.25 + 1e-9) * 0.25));
const PAGE_COST = 17;   // the page's cost a lot
const num = (s: string | undefined) => { if (s == null || s === "") return null; const v = Number(s); return Number.isFinite(v) ? v : null; };
const PLAY: Record<string, string> = { BGXI: "Bounce", GBRK: "Break", GRB: "Rebound", GRC: "Reclaim", GBO: "Breakout" };
const LV = ["Day", "New York", "4-hour"];   // BO_LEVELS of the Golden Breakout
export function labelOf(key: string): { play: string; tf: string } {
  const k = key.split(" "), play = PLAY[k[0]] ?? k[0];
  if (k[0] === "GBO") return { play, tf: LV[Number(k[2])] ?? k[2] ?? "" };
  const m = Number(k[2]);
  return { play, tf: !m ? k[2] ?? "" : m >= 60 && m % 60 === 0 ? `H${m / 60}` : `M${m}` };
}

// 29 Dec: the page's exit price is the average of the lot, as the demo's is: a trade with half its lot out at the first target had the
// page's last exit against the average of the demo's two halves ($2.74 apart on a trade whose exits were $0.03 apart)
const avgOut = (dir: number, lot: number | null, e: number | null, v: number | null) => (lot && e != null && v != null ? Math.round((e + (dir * (v / lot + PAGE_COST)) / 100) * 1000) / 1000 : null);

export type Feed = { at: number | null; trades: Map<string, PageT>; notPlaced: Map<string, string>; stopPct?: number };   // stopPct = the Room rule is on (4 Jan 2027): the account stop is that many % under the highest closed balance
export function parseFeed(text: string): Feed | null {
  const out: Feed = { at: null, trades: new Map(), notPlaced: new Map() };
  const Q = new Map<string, NonNullable<PageT["q"]>>();
  const K = new Map<string, NonNullable<PageT["k"]> & { stop: number | null }>();
  let end = false;
  for (const l of text.split("\n")) {
    const f = l.trim().split("|"), dir = f[2] === "b" ? 1 : -1;
    if (f[0] === "H") out.at = num(f[2]);
    else if (f[0] === "O" && f.length >= 13) out.trades.set(f[1], { key: f[1], dir, lot: num(f[3]) ?? 0, t0: num(f[10]) ?? 0, e: num(f[4]), x: null, px: null, v: null, stop: num(f[5]) });
    else if (f[0] === "C" && f.length >= 9) out.trades.set(f[1], { key: f[1], dir, lot: num(f[3]) ?? 0, t0: num(f[4]) ?? 0, e: num(f[5]), x: num(f[6]), px: avgOut(dir, num(f[3]), num(f[5]), num(f[8])) ?? num(f[7]), v: num(f[8]), stop: null });
    else if (f[0] === "Q" && f[4] === "H") Q.set(f[1], { lot: num(f[3]) ?? 0, t1: num(f[6]) ?? 0, x: null, px: null, v: null });
    else if (f[0] === "R" && f.length >= 9) Q.set(f[1], { lot: num(f[3]) ?? 0, t1: num(f[4]) ?? 0, x: num(f[6]), px: num(f[7]), v: num(f[8]) });
    else if (f[0] === "K" && f.length >= 10) K.set(f[1], { lot: num(f[3]) ?? 0, from: num(f[7]) ?? 0, x: null, px: null, v: null, stop: num(f[4]) });
    else if (f[0] === "L" && f.length >= 9) K.set(f[1], { lot: num(f[3]) ?? 0, from: num(f[4]) ?? 0, x: num(f[6]), px: num(f[7]), v: num(f[8]), stop: null });
    else if (f[0] === "RM") out.stopPct = num(f[2]) ?? undefined;
    else if (f[0] === "S") out.notPlaced.set(f[1], f[4] ?? "");
    else if (f[0] === "E") end = true;
  }
  // a trade with a quarter is one trade: open while its quarter is held, then with the whole result (exit price = the average of the lot)
  for (const [k, q] of Q) {
    const t = out.trades.get(k); if (!t) continue;
    t.q = q; if (t.v == null) continue;
    if (q.v == null || q.x == null) { t.v = t.x = t.px = null; t.stop = t.e; continue; }
    t.v += q.v; t.x = Math.max(t.x ?? 0, q.x); if (t.e != null && t.lot > 0) t.px = t.e + (t.dir * (t.v / t.lot + PAGE_COST)) / 100;
  }
  // a trade kept over 16:45 New York is one trade too: open while its part is kept, then with the whole result
  for (const [k, { stop, ...q }] of K) {
    const t = out.trades.get(k); if (!t) continue;
    t.k = q; if (q.v == null || q.x == null) { t.v = t.x = t.px = null; t.stop = stop; continue; }
    if (t.v == null) continue;
    t.v += q.v; t.x = Math.max(t.x ?? 0, q.x); if (t.e != null && t.lot > 0) t.px = t.e + (t.dir * (t.v / t.lot + PAGE_COST)) / 100;
  }
  return end ? out : null;   // a cut text is not used
}

// the halves A and B (and the quarter Q) of one trade (one MT5 position each) put together
export function demoTrades(rows: GfRow[], p: FollowP): DemoT[] {
  const by = new Map<string, { half: string; login: string; lot: number; inPx: number; inMs: number; outPx: number | null; outMs: number | null; t0: number | null; sl: number | null; v: number; open: boolean; why: string; dir: 1 | -1; key: string }[]>();
  for (const r of rows) {
    const f = (r.demo_info ?? "").split("|");
    if (f[0] !== "GF" || f.length < 14 || f[1] !== p) continue;
    const lot = num(f[4]), inPx = num(f[5]), inMs = num(f[6]);
    if (lot == null || inPx == null || inMs == null) continue;
    const open = r.result === "open", login = r.ea_key.split("_")[1] ?? "", id = `${login}|${f[2]}`;
    const x = { half: f[3], login, lot, inPx, inMs, outPx: open ? null : num(f[7]), outMs: open ? null : num(f[8]), t0: num(f[10]) || null, sl: num(f[11]) || null, v: open ? 0 : Number(r.profit_usd ?? 0), open, why: f[13], dir: (r.side === "buy" ? 1 : -1) as 1 | -1, key: f[2] };
    const a = by.get(id); if (a) a.push(x); else by.set(id, [x]);
  }
  return [...by.values()].map((all) => {
    const isCut = (x: (typeof all)[number]) => (x.half[0] === "X" && x.why !== "day end") || x.why === "lot", cut = all.filter(isCut).reduce((a, x) => a + x.v, 0), own = all.filter((x) => !isCut(x)), h = own.length ? own : all;
    const lot = h.reduce((a, x) => a + x.lot, 0), w = (g: (x: (typeof h)[number]) => number) => h.reduce((a, x) => a + g(x) * x.lot, 0) / (lot || 1), open = h.some((x) => x.open);
    const last = h.filter((x) => !x.open).sort((a, b) => (b.outMs ?? 0) - (a.outMs ?? 0))[0], sum = h.reduce((a, x) => a + x.v, 0) + (own.length ? cut : 0), Qs = h.filter((x) => x.half[0] === "Q"), qh = Qs[0];
    return { key: h[0].key, login: h[0].login, dir: h[0].dir, lot: Math.round(lot * 100) / 100, t: Math.min(...h.map((x) => x.inMs)), e: w((x) => x.inPx), x: open ? null : last?.outMs ?? null,
      px: open || h.some((x) => x.outPx == null) ? null : w((x) => x.outPx!), v: open ? null : sum, open, banked: open ? sum : 0, why: open ? "" : last?.why ?? "",
      pageT0: h[0].t0, stop: h[0].sl, openLot: h.filter((x) => x.open).reduce((a, x) => a + x.lot, 0), ...(qh ? { q: { lot: Math.round(Qs.reduce((a, x) => a + x.lot, 0) * 100) / 100, open: Qs.some((x) => x.open), x: qh.outMs, px: qh.outPx, v: Qs.reduce((a, x) => a + x.v, 0), why: qh.open ? "" : qh.why } } : {}) };
  });
}

// 30 Dec (team note): why the account does not have a trade of the page. came = when the trade's row reached the site (tv_trades.created_at)
export const LATE_MS = 5 * 60000;   // the bot enters a trade up to five minutes after the page's entry (InpMaxLateMin)
const BOT_FAULT_END = Date.parse("2026-12-28T05:14:00Z");
export function missedWhy(t0: number, came: number | undefined): string {
  if (came == null) return "no time known for its row";
  const late = came - t0, hm = new Date(came).toISOString().slice(11, 16), day = tradingDayOf(came) === tradingDayOf(t0) ? "" : ` ${new Date(came).toISOString().slice(5, 10)}`;
  if (late > LATE_MS) return `row came late: at ${hm} UTC${day}, ${Math.round(late / 60000)} minutes after the entry (a trade is not opened more than 5 minutes late)`;
  const sec = Math.max(0, Math.round(late / 1000));
  if (t0 < BOT_FAULT_END) return `not opened: the bot had a fault until 05:14 UTC on 28 December (row in time, ${sec} s after the entry)`;
  return `row came in time (${sec} s after the entry), not opened: the reason is in the bot's own log in MT5`;
}

const zero = (): CmpSum => ({ pageN: 0, demoN: 0, same: 0, missed: 0, extra: 0, waiting: 0, page: 0, demo: 0, gap: 0, gPrice: 0, gLot: 0, gMissed: 0, gExtra: 0, gHalf: 0 });
function add(s: CmpSum, t: CmpT) {
  const pv = t.page?.v ?? null, dv = t.demo?.v ?? null;
  if (t.page) s.pageN++;
  if (t.demo) s.demoN++;
  if (t.page && t.demo) s.same++;
  if (t.state === "missed") s.missed++; else if (t.state === "extra") s.extra++; else if (t.state === "waiting") s.waiting++;
  s.page += pv ?? 0; s.demo += dv ?? 0; s.gap = s.demo - s.page;
  if (t.state === "same" && t.page!.lot > 0) { const lot = pv! * (t.demo!.lot / t.page!.lot - 1); s.gLot += lot; s.gPrice += dv! - pv! - lot; }
  else if (t.page && t.demo) s.gHalf += (dv ?? 0) - (pv ?? 0);
  else if (t.demo) s.gExtra += dv ?? 0;
  else s.gMissed -= pv ?? 0;
}

export function compare(p: FollowP, feed: Feed | null, rows0: GfRow[], now: number, from = FOLLOW_FROM, runs: string[] = [from]): Compare {
  const [ra, rz] = runSpan(runs, from), rows = runs.length < 2 ? rows0 : rows0.filter((r) => { const t = num((r.demo_info ?? "").split("|")[6]) ?? 0; return t >= ra && t < rz; });
  const A = FOLLOW.find((a) => a.p === p)!, demo = demoTrades(rows, p), pages0 = feed?.trades ?? new Map<string, PageT>(), pages = rz === Infinity ? pages0 : new Map([...pages0].filter(([, t]) => t.t0 < rz)), used = new Set<string>(), trades: CmpT[] = [];
  const put = (pg: PageT | null, d: DemoT | null) => {
    const key = (pg ?? d)!.key, dir = (pg ?? d)!.dir, t0 = pg?.t0 ?? d!.pageT0 ?? d!.t;
    const pOpen = !!pg && pg.v == null, state: State = pg && d ? (pOpen ? (d.open ? "both open" : "page open") : d.open ? "demo open" : "same") : d ? "extra" : pOpen && now - pg!.t0 < WAIT_MS ? "waiting" : "missed";
    const no = feed?.notPlaced.get(key), both = pg && d;
    trades.push({ key, day: tradingDayOf(t0), ...labelOf(key), dir, state, page: pg, demo: d, note: d ? (state === "extra" ? (no ? `the page's line did not place it: ${no}` : "not in the page's line now") : d.why) : "",
      dE: both && pg.e != null ? (pg.e - d.e) * dir : null, dX: both && pg.px != null && d.px != null ? (d.px - pg.px) * dir : null, dT: both ? d.t - pg.t0 : null, dTx: both && pg.x != null && d.x != null ? d.x - pg.x : null,
      dLot: both ? Math.round((d.lot - pg.lot) * 100) / 100 : null, gap: both && pg.v != null && d.v != null ? d.v - pg.v : null });
  };
  for (const d of demo) { const pg = pages.get(d.key) ?? null; if (pg && !used.has(d.key)) { used.add(d.key); put(pg, d); } else put(null, d); }
  for (const pg of pages.values()) if (!used.has(pg.key)) put(pg, null);
  trades.sort((a, b) => (b.page?.t0 ?? b.demo!.t) - (a.page?.t0 ?? a.demo!.t) || a.key.localeCompare(b.key));
  const total = zero(), by = new Map<string, CmpSum>();
  for (const t of trades) { add(total, t); let s = by.get(t.day); if (!s) by.set(t.day, (s = zero())); add(s, t); }
  // the account by its own record: the closed balance (every closed half), the highest closed balance, the account stop under it
  const halves = rows.filter((r) => (r.demo_info ?? "").startsWith(`GF|${p}|`) && r.result !== "open").map((r) => ({ t: num(r.demo_info!.split("|")[8]) ?? 0, v: Number(r.profit_usd ?? 0) })).sort((a, b) => a.t - b.t);
  const d0 = tradingDayStart(tradingDayOf(Math.min(now, rz - 1))); let bal = A.start, hi = A.start, dayStart = A.start; for (const h of halves) { bal += h.v; hi = Math.max(hi, bal); if (h.t < d0) dayStart = bal; }
  const open = trades.filter((t) => t.demo?.open);
  const stops = open.map((t) => { const st = t.page?.stop ?? t.demo!.stop; return st == null ? null : (st - t.demo!.e) * t.dir * t.demo!.openLot * 100; });
  return { p, name: A.name, from, feed: !!feed, feedAt: feed?.at ?? null, start: A.start, login: [...new Set(demo.map((d) => d.login))].join(", "), balance: bal, stopLine: Math.max(A.floor, hi * (1 - (feed?.stopPct ?? A.pct) / 100)), high: hi, dayStart, step: p === "breakout" ? null : ladderStep(dayStart, A.start),
    openN: open.length, openLots: open.reduce((a, t) => a + t.demo!.openLot, 0), atStops: stops.some((x) => x == null) ? null : stops.reduce<number>((a, x) => a + x!, 0),
    total, days: [...by.entries()].map(([day, s]) => ({ day, ...s })).sort((a, b) => b.day.localeCompare(a.day)), trades };
}

// the connector's answer (demo_accounts, and golden_dashboard section risk): the same figures, rounded; times UTC
const r2 = (v: number | null | undefined) => (v == null ? null : Math.round(v * 100) / 100 || 0);
const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString().slice(0, 19) + "Z");
const sumJson = (s: CmpSum) => ({ page_trades: s.pageN, demo_trades: s.demoN, missed: s.missed, extra: s.extra, ...(s.waiting ? { waiting: s.waiting } : {}), page: r2(s.page), demo: r2(s.demo), gap: r2(s.gap),
  gap_from: { price_and_cost: r2(s.gPrice), lot: r2(s.gLot), missed: r2(s.gMissed), extra: r2(s.gExtra), closed_on_one_side: r2(s.gHalf) } });
const qJson = (t: CmpT) => (t.page?.q || t.demo?.q ? { quarter: { page: t.page?.q ? { lot: t.page.q.lot, kept_utc: iso(t.page.q.t1), closed_utc: iso(t.page.q.x), exit: r2(t.page.q.px), result: r2(t.page.q.v) } : null,
  demo: t.demo?.q ? { lot: t.demo.q.lot, open: t.demo.q.open, closed_utc: iso(t.demo.q.x), exit: r2(t.demo.q.px), result: r2(t.demo.q.v), why: t.demo.q.why || null } : null } } : {});
export const COMPARE_NOTE = "page = the product's Ladder line (the account card) since the start day, after the page's cost a lot; demo = the account's own trades with the broker's prices and costs, same lots; gap = demo - page; price gaps in dollars an ounce, minus = worse for the demo; missed = on the page, not in the account; waiting = a page trade under 10 minutes old the account does not hold yet. A trade that keeps a quarter past its first target (Golden Grid, from 30 December) is one trade here: open until its quarter has closed, its whole result on the trading day of its entry (the page books the quarter on the day it closes)";
export function compareJson(c: Compare, o: { trades?: "none" | "all" | "differences"; day?: string; limit?: number } = {}) {
  const list = c.trades.filter((t) => (!o.day || t.day === o.day) && (o.trades !== "differences" || !["same", "both open", "waiting"].includes(t.state) || !!t.dLot)), n = o.limit ?? 200;
  return { product: c.name, from: c.from, page_line_read: c.feed, page_line_at: iso(c.feedAt), mt5_login: c.login || null, start_balance: c.start, balance: r2(c.balance), highest_closed_balance: r2(c.high), account_stop_at: r2(c.stopLine), balance_at_trading_day_start: r2(c.dayStart), ladder_step: c.step, open_trades: c.openN, open_lots: r2(c.openLots),
    if_every_open_trade_hit_its_stop: c.openN ? r2(c.atStops) : 0, total: sumJson(c.total), by_day: Object.fromEntries(c.days.filter((d) => !o.day || d.day === o.day).map((d) => [d.day, sumJson(d)])),
    ...(o.trades && o.trades !== "none" ? { trades_shown: Math.min(n, list.length), trades_in_all: list.length, trades: list.slice(0, n).map((t) => ({ day: t.day, play: t.play, chart: t.tf, side: t.dir === 1 ? "buy" : "sell", state: t.state,
      page: t.page ? { entry_utc: iso(t.page.t0), entry: r2(t.page.e), exit_utc: iso(t.page.x), exit: r2(t.page.px), lot: r2(t.page.lot), result: r2(t.page.v) } : null,
      demo: t.demo ? { entry_utc: iso(t.demo.t), entry: r2(t.demo.e), exit_utc: iso(t.demo.x), exit: r2(t.demo.px), lot: r2(t.demo.lot), result: r2(t.demo.v), ...(t.demo.open && t.demo.banked ? { banked: r2(t.demo.banked) } : {}) } : null,
      gap: { entry_price: r2(t.dE), entry_seconds: t.dT == null ? null : Math.round(t.dT / 1000), exit_price: r2(t.dX), exit_seconds: t.dTx == null ? null : Math.round(t.dTx / 1000), lot: r2(t.dLot), result: r2(t.gap) }, ...qJson(t), note: t.note || null, key: t.key })) } : {}) };
}
