// Golden Dashboard: the figures of each section, worked out once for the page and for the connector's golden_dashboard tool (the
// same code, the same numbers).
import { ALL_TFS, COST, rowMapExitMs, type GoldenData, type LiveBar, type OpenBook, type Row } from "../golden-demos/engine";
import { equityOf, ptOf, sizeTrades, type PTrade } from "../golden-demos/planner";
import { qAt } from "../golden-demos/quarter";
import { tradingWeekOf } from "../trading-day";
import { DOTS, EXITS, FEW, PARTS, PRODUCTS, SHORT, closedOf, exitVal, openOf, partOf, rowOk, statOf, t0Of, type CT, type Filters, type Prod, type Product } from "./model";
import { hmP, sg0, tfName } from "./ui-text";

// ---- section A: today ----
export type Day = { closed: CT[]; bk: OpenBook; adj: number; won: number; lost: number; usd: number; d0: number; map: boolean };
// each product today: closed since the start of the trading day (by exit time) and the open book now, at its own lots
// (adj = the $17 a lot added back when the cost is off: the open book is after cost)
export function todayData(prods: Partial<Record<Product, Prod>>, f: Filters, live: LiveBar[], d0: number) {
  const out: Partial<Record<Product, Day>> = {};
  for (const [k] of PRODUCTS) { const p = prods[k]; if (!p) continue;
    const closed = closedOf(p, f, d0, Infinity), bk = openOf(p, f, live), usd = closed.reduce((a, t) => a + t.v, 0);
    out[k] = { closed, bk, adj: f.cost ? 0 : COST, won: closed.filter((t) => t.won && !t.q).length, lost: closed.filter((t) => !t.won && !t.q).length, usd, d0, map: f.exit === "map" }; }
  return out;
}
// one open trade split in two (21 Dec, Live strip): the part already closed (at the first target: Golden Map exit Run /
// Split half, Guard 30 %) after its own share of the $17 cost, and the part still running after the cost of its own lot only
// (c = the cost a lot in the figures: $17, or 0 when the cost is off); part + open = the trade now, as before
export function rowParts(b: OpenBook["rows"][number], adj: number) {
  if (b.kp) return { part: 0, open: b.pl };   // (kept over 16:45: counted from the price then, its cost is in the trade's own result)
  const c = COST - adj, gone = b.lot - b.openLot;
  return { part: b.banked - c * gone, open: b.pl == null ? null : b.pl + adj * b.lot + c * gone };
}
// the tile values of one product today (21 Dec, Live strip): every part that closes moves into Closed today the moment it
// closes, after its own share of the cost; Open now = only the part still running; the stops / the first targets = that part too
// (a part closed before the start of the trading day is in no figure of today)
export function todayTiles(D: Day) {
  const bk = D.bk, c = COST - D.adj, back = D.adj * bk.lotsAll.t;
  let partN = 0, partUsd = 0, shift = 0, gone = 0;
  for (const b of bk.rows) { if (!(b.f > 0)) continue;
    const g = b.lot - b.openLot, p = rowParts(b, D.adj).part; gone += g; shift += c * g - b.banked;
    if (!(Date.parse(b.hitT) < D.d0)) { partN++; partUsd += p; } }
  return { closed: D.usd + partUsd, fullN: D.closed.filter((t) => !t.q).length, fullUsd: D.usd, partN, partUsd, open: bk.pl.t + back + c * gone,
    stops: bk.riskMin.t + back + shift, rowStops: bk.risk.t + back + shift, tgt: bk.tgt.t + back + shift };
}

// today minute by minute (21 Dec): open = the part still running at the 1-minute close, after the cost of its own lots (a trade
// leaves at its exit minute, Golden Map exit: as in Closed today; a part closed at the first target leaves at that minute); whole =
// closed today (the trades closed in full by that minute and the parts closed by then) + open, so the day's peak and low show
export type DayPt = { t: number; open: number; whole: number; buy: number; sell: number; buyN: number; sellN: number };
const partF = (r: CT["r"]) => { const u = r.mx?.used ?? "Run"; return u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0; };
export function dayLine(D: Day): DayPt[] {
  const c = COST - D.adj, adj = D.adj;
  // the parts closed: [minute ms, value after its share of the cost, the trade's full close ms (Infinity while open)]
  const parts: [number, number, number][] = [];
  // (a trade that held a quarter: its part at the first target without it, the rest at its own exit, the quarter when it closed)
  const wq = (t: CT) => { const r = t.r; if (!D.map || !r.q || r.map0 == null || t.q) return null; const e = Number(r.entry), x0 = rowMapExitMs(r), split = t.whole != null, lot = t.whole ?? t.lot;
    return { e, x0, lot, split, ...qAt(r.q, e, t.dir, lot, c), t1: r.q.t1 * 60000, qx: r.q.m * 60000, map0: r.map0, t1p: r.q.t1p }; };
  for (const t of D.closed) { const y = wq(t);
    if (t.q) continue;
    if (y) { const b = partF(t.r) * y.lot - y.l, end = y.split ? t.x : y.x0;
      if (b > 1e-9 && y.t1 >= D.d0 && y.t1 < end) parts.push([y.t1, ((y.t1p - y.e) * t.dir * 100 - c) * b, end]);
      if (!y.split) { if (y.x0 < t.x) parts.push([y.x0, (y.map0 - c) * y.lot + y.rest, t.x]); if (y.qx < t.x) parts.push([y.qx, y.made ?? 0, t.x]); }
      continue; }
    const x1 = t.r.xp?.t1, e = Number(t.r.entry), fr = partF(t.r), m = x1?.hit && x1.t ? Math.floor(Date.parse(x1.t) / 60000) * 60000 : NaN;
    if (D.map && fr && x1?.px != null && Number.isFinite(e) && Number.isFinite(m) && m >= D.d0 && m < t.x) parts.push([m, ((x1.px - e) * t.dir * 100 - c) * fr * t.lot, t.x]); }
  for (const b of D.bk.rows) if (b.f > 0) { const m = Math.floor(Date.parse(b.hitT) / 60000) * 60000; if (!(m < D.d0)) parts.push([Number.isFinite(m) ? m : D.d0, rowParts(b, adj).part, Infinity]); }
  const full = D.closed.map((t) => [t.x, t.v] as const);
  return D.bk.line.map((x) => {
    const t = x[0], buy = x[2] + adj * x[8] + c * (x[8] - x[6]), sell = x[3] + adj * x[9] + c * (x[9] - x[7]);
    let done = 0; for (const [xm, v] of full) if (xm <= t) done += v; for (const [m, v, xm] of parts) if (m <= t && xm > t) done += v;
    return { t, open: buy + sell, whole: done + buy + sell, buy, sell, buyN: x[4], sellN: x[5] };
  });
}

// Today's results (21 Dec, Today page): the trades ENTERED today (taken with the rules): closed and open, won / lost / win
// rate / biggest loss of the closed ones; the day's low and high of the whole-day line (with the minutes below zero); by play
// (trades entered, result of the closed ones); the rows of today NOT taken (skipped) at 1 lot after cost: would have won /
// would have lost (Golden Map exit, or the exit chosen), still running on paper, the skips saved and the most-used skip reasons
export function skipReason(r: Row) {
  const x = (r.exit || "").toUpperCase();
  if (/RANGING/.test(x)) return "ranging";
  if (/BLOCKED TIME/.test(x)) return "blocked time";
  if (/DEPTH FLOOR/.test(x)) return "depth floor";
  if (/NOT TRIGGERED/.test(x)) return "not triggered";
  if (/POT CLOSED/.test(x)) return "pot closed";
  if (r.rl?.marks.length) return r.rl.marks[0];
  const g = (r.exit || "").replace(/\(.*$/, "").replace(/^(GATE )?SKIP:?\s*/i, "").replace(/[\d.].*$/, "").trim().toLowerCase();
  return g || "other";
}
export function todayResults(D: Day, p: Prod, f: Filters, pts: DayPt[]) {
  const d0 = D.d0, ent = closedOf(p, f, d0, Infinity, false), openT = D.bk.rows.filter((b) => Date.parse(b.r.rl!.t0) >= d0);
  const won = ent.filter((t) => t.won).length, big = ent.reduce((a, t) => Math.min(a, t.v), 0);
  let lo: DayPt | null = null, hi: DayPt | null = null, below = 0;
  for (const x of pts) { if (!lo || x.whole < lo.whole) lo = x; if (!hi || x.whole > hi.whole) hi = x; if (x.whole < 0) below++; }
  const plays = [0, 1, 2, 3].map((k) => { const c = ent.filter((t) => t.play === k); return { k, n: c.length + openT.filter((b) => b.r.play === k).length, usd: c.reduce((a, t) => a + t.v, 0), closed: c.length }; });
  const rows = p.rows.filter((r) => r.rl && !r.rl.inR && t0Of(r) >= d0 && rowOk(r, { ...f, which: "paper" }));
  const c1 = f.cost ? COST : 0;
  let wN = 0, wU = 0, lN = 0, lU = 0, run = 0; const why = new Map<string, number>();
  for (const r of rows) { const k = skipReason(r); why.set(k, (why.get(k) ?? 0) + 1);
    const v = exitVal(p, r, f.exit); if (v == null) { run++; continue; } const x = (v - c1) * p.one; if (x > 0) { wN++; wU += x; } else { lN++; lU += x; } }
  return { trades: ent.length + openT.length, closed: ent.length, open: openT.length, won, lost: ent.length - won, winRate: ent.length ? won / ent.length : null, biggest: big,
    low: lo, high: hi, now: pts.length ? pts[pts.length - 1].whole : 0, belowMin: below, plays,
    skip: { n: rows.length, running: run, wonN: wN, wonUsd: wU, lostN: lN, lostUsd: lU, saved: -(wU + lU), why: [...why.entries()].sort((a, b) => b[1] - a[1]) } };
}
export type TodayResults = ReturnType<typeof todayResults>;

// ---- section B: results ----
const sum = (ts: CT[]) => ts.reduce((a, t) => a + t.v, 0);
export function resultsData(p: Prod, f: Filters, from: number, to: number, four: GoldenData["four"]) {
  const ts = closedOf(p, f, from, to, false), st = statOf(ts, null, f.cost);
  // the equity, minute by minute (closed + open trades marked at the 1-minute candles), Golden Map exit
  let eq: ReturnType<typeof equityOf> | null = null;
  if (f.exit === "map" && ts.length) { const T: PTrade[] = []; for (const t of ts) { const x = ptOf(t.r, t.lot, t.r.q && t.r.map0 != null ? t.r.map0 - (f.cost ? COST : 0) : t.v / t.lot); if (x) T.push(x); } eq = equityOf(sizeTrades(T, 1, 0, "none").T, four); }
  const byExit = EXITS.map(([k]) => closedOf(p, { ...f, exit: k }, from, to, false));
  const days = [...st.byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let bal = 0;
  const balance = days.map(([d, v]) => { const before = bal; bal += v; return { day: d, usd: v, before, balance: bal, low: eq?.dayLow.get(d) ?? null }; });
  const weeks = [...st.byWeek.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const weekLow = (w: string) => { let lo: [string, number] | null = null; for (const [d, v] of days) if (tradingWeekOf(d) === w && (!lo || v < lo[1])) lo = [d, v]; return lo; };
  const weekRows = [...weeks].reverse().map(([w, v]) => { const s = statOf(ts.filter((t) => tradingWeekOf(t.day) === w)), lo = weekLow(w); return { w, v, n: s.n, lo, losingDays: s.losingDays, days: s.days }; });
  // 24 Dec: plays by index (4 = Golden Breakout); pk = the plays of the product (Golden Breakout: its own, else the four plays)
  const pk = f.product === "breakout" ? [4] : [0, 1, 2, 3];
  const plays = SHORT.map((_, k) => ts.filter((t) => t.play === k));
  const exitTable = [...pk, -1].map((k) => ({ k, vs: byExit.map((xs) => sum(k < 0 ? xs : xs.filter((t) => t.play === k))) }));
  const split = (xs: CT[], a: (t: CT) => boolean) => [...pk, -1].map((k) => { const ys = k < 0 ? xs : xs.filter((t) => t.play === k); return { k, a: statOf(ys.filter(a)), b: statOf(ys.filter((t) => !a(t))) }; });
  const bySide = split(ts, (t) => t.dir === 1), byTrend = split(ts.filter((t) => t.r.trend), (t) => t.r.trend === "with");
  const buySell = weeks.map(([w]) => { const ws = ts.filter((t) => tradingWeekOf(t.day) === w); return { w, buy: sum(ws.filter((t) => t.dir === 1)), sell: sum(ws.filter((t) => t.dir === -1)) }; });
  const perDay = days.map(([d]) => ({ d, n: ts.filter((t) => t.day === d).length }));
  return { ts, st, eq, byExit, days, balance, weeks, weekLow, weekRows, plays, pk, exitTable, bySide, byTrend, buySell, perDay, bins: binsOf(ts), leads: leadsOf(ts) };
}
export type ResultsData = ReturnType<typeof resultsData>;

// every trade by its result in dollars: about 24 round bins between the 2nd and 98th percentile (the long ends in the first / last bin)
function binsOf(ts: CT[]) {
  if (!ts.length) return [] as { from: number; to: number; n: number }[];
  const vs = ts.map((t) => t.v).sort((a, b) => a - b), q = (p: number) => vs[Math.min(vs.length - 1, Math.max(0, Math.floor(p * (vs.length - 1))))];
  const lo = q(0.02), hi = q(0.98), raw = (hi - lo) / 24 || 1, p10 = Math.pow(10, Math.floor(Math.log10(raw))), w = [1, 2, 2.5, 5, 10].map((x) => x * p10).find((x) => x >= raw) ?? raw;
  const b0 = Math.floor(lo / w) * w, n = Math.max(1, Math.ceil((hi - b0) / w)), cnt = new Array(n).fill(0);
  for (const v of vs) cnt[Math.max(0, Math.min(n - 1, Math.floor((v - b0) / w)))]++;
  return cnt.map((c, i) => ({ from: b0 + i * w, to: b0 + (i + 1) * w, n: c }));
}

// "In plain words": four short cards from the numbers (groups of at least 30 trades); leads, not rules
const DOT_DAYS = 10;
function leadsOf(ts: CT[]) {
  const grp = (key: (t: CT) => string) => { const m = new Map<string, CT[]>(); for (const t of ts) { const k = key(t); const a = m.get(k); if (a) a.push(t); else m.set(k, [t]); }
    return [...m.entries()].filter(([, x]) => x.length >= FEW).map(([k, x]) => ({ k, n: x.length, days: new Set(x.map((t) => t.day)).size, total: sum(x), per: sum(x) / x.length })); };
  const pairs = grp((t) => `${SHORT[t.play]} ${tfName(t.tf)}`).sort((a, b) => b.total - a.total);
  // 22 Dec evening, item 10: a condition counts only when it was seen on 10 trading days or more (and the card says on how many days)
  const dots = grp((t) => t.r.h1s?.dot || "").filter((x) => DOTS.includes(x.k) && x.days >= DOT_DAYS).sort((a, b) => b.per - a.per);
  const parts = grp((t) => partOf(t.t0)).sort((a, b) => b.per - a.per);
  const hours = grp((t) => hmP(t.t0).slice(0, 2)).sort((a, b) => b.total - a.total);
  const weak = [...pairs].sort((a, b) => a.per - b.per)[0];
  const pn = (k: string) => PARTS.find((x) => x[0] === k)?.[1] ?? k;
  const out: { t: string; s: string; warn?: boolean }[] = [];
  out.push({ t: "What works best", s: pairs[0] ? `${pairs[0].k} made ${sg0(pairs[0].total)} on ${pairs[0].n} trades (${sg0(pairs[0].per)} a trade)${pairs[1] ? `, then ${pairs[1].k} ${sg0(pairs[1].total)}` : ""}.` : "Not enough trades yet." });
  const dw = dots[dots.length - 1];
  out.push({ t: "The best condition", s: dots[0] ? `In the dot ${dots[0].k}: ${sg0(dots[0].per)} a trade on ${dots[0].n} trades over ${dots[0].days} days (${sg0(dots[0].total)})${dots.length > 1 ? `; the weakest dot is ${dw.k} at ${sg0(dw.per)} a trade on ${dw.n} trades over ${dw.days} days` : ""}. Dots seen on fewer than ${DOT_DAYS} days are left out.` : `Not enough trades in one dot yet (a dot needs ${FEW} trades on ${DOT_DAYS} days or more).` });
  out.push({ t: "The best hours", s: parts[0] ? `${pn(parts[0].k)} (PKT) earns the most a trade, ${sg0(parts[0].per)}${hours[0] ? `; the best single hour is ${hours[0].k}:00 PKT with ${sg0(hours[0].total)}` : ""}.` : "Not enough trades yet." });
  out.push({ t: "What needs a look", warn: true, s: weak ? `${weak.k}: ${sg0(weak.per)} a trade on ${weak.n} trades (${sg0(weak.total)}), the weakest pair with ${FEW} trades or more.` : "Nothing stands out yet." });
  return out;
}

// ---- section C: timeframes (18 Dec design) ----
// every chart M1 ... H4 for each play (trades by the trading day of their entry, as Results), the play x chart heat map and the
// plain rankings of the play + chart pairs (by total: every pair with trades; by per trade: 30 trades or more, Part 0.5)
export type TfCell = { play: number; tf: string; ts: CT[]; n: number; total: number; perTrade: number; winRate: number; pf: number | null; lots: number; days: number; perLot: number; perDay: number };
export function timeframesData(p: Prod, f: Filters, from: number, to: number) {
  const ts = closedOf(p, f, from, to, false), st = statOf(ts, null, f.cost);
  const cell = (play: number, tf: string, xs: CT[]): TfCell => {
    const n = xs.length, total = xs.reduce((a, t) => a + t.v, 0), won = xs.filter((t) => t.won), lost = xs.filter((t) => !t.won);
    const w$ = won.reduce((a, t) => a + t.v, 0), l$ = -lost.reduce((a, t) => a + t.v, 0);
    // 22 Dec evening, item 9: profit a lot (total / the lots traded) and profit a day (total / the trading days with a trade)
    const lots = xs.reduce((a, t) => a + t.lot, 0), days = new Set(xs.map((t) => t.day)).size;
    return { play, tf, ts: xs, n, total, perTrade: n ? total / n : 0, winRate: n ? won.length / n : 0, pf: l$ > 0 ? w$ / l$ : n && w$ > 0 ? null : 0, lots, days, perLot: lots ? total / lots : 0, perDay: days ? total / days : 0 };
  };
  // play -1 = every play; tf "" = every chart
  const grid = [-1, 0, 1, 2, 3].map((k) => [...ALL_TFS, ""].map((tf) => cell(k, tf, ts.filter((t) => (k < 0 || t.play === k) && (!tf || t.tf === tf)))));
  const pairs = grid.slice(1).flatMap((row) => row.slice(0, -1)).filter((c) => c.n > 0);
  const by = (k: (c: TfCell) => number, xs: TfCell[], dir: 1 | -1) => [...xs].sort((a, b) => dir * (k(b) - k(a))).slice(0, 10);
  const enough = pairs.filter((c) => c.n >= FEW);
  return { ts, st, grid, tfs: ALL_TFS, pairs,
    rank: { bestTotal: by((c) => c.total, pairs, 1), weakTotal: by((c) => c.total, pairs, -1), bestPer: by((c) => c.perTrade, enough, 1), weakPer: by((c) => c.perTrade, enough, -1) } };
}
export type TimeframesData = ReturnType<typeof timeframesData>;
