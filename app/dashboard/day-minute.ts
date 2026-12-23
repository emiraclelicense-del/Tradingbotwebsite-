// Golden Dashboard, Results "The day minute by minute" (23 Dec): one trading day (17:00 to 17:00 New York) of the chosen
// product at its own lots, after cost, Golden Map exit: every minute the closed profit, plus the open profit of the trades still
// running marked at the 1-minute close (as the equity of the Results tab: the cost of a trade counts from its entry, a part out at
// the first target is closed profit from that minute); the lots open (buy / sell), each entry and exit, and the day's figures.
// 23 Dec (base lot note, item 6): risk = minute by minute, the money lost if every open trade hit its stop at that minute
// (golden-demos/risk-line.ts: the emergency stop where a trade has one; a part out at the first target stays banked).
import { COST, type GoldenData } from "../golden-demos/engine";
import { minutePx } from "../golden-demos/four";
import { ptOf } from "../golden-demos/planner";
import { stopOf } from "../golden-demos/risk-line";
import { closedOf, type CT, type Filters, type Prod } from "./model";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../trading-day";

export type DmPt = { t: number; whole: number; closed: number; buy: number; sell: number; risk: number; nOpen: number };
export type DmTrade = { c: CT; s0: number; x: number; e: number; dir: number; lot: number; part: { m: number; f: number; px: number } | null; stop: number | null };
export type DmMark = { t: number; buy: boolean; entry: boolean };
export type DayMinute = {
  day: string; d0: number; d1: number; pts: DmPt[]; trades: DmTrade[]; marks: DmMark[]; priced: boolean; result: number; n: number;
  hi: { v: number; t: number }; lo: { v: number; t: number }; drop: { v: number; from: number; to: number; hi: number };
  below: number; above: number; most: { lots: number; t: number; buy: number; sell: number };
  risk: { v: number; t: number; n: number }; noStop: number;
  losers: { c: CT; usd: number }[];
};

// the trading days (entry day) with a closed trade of the product and filters, oldest first
export function daysOf(p: Prod, f: Filters): string[] {
  const s = new Set<string>(); for (const c of closedOf(p, { ...f, exit: "map", oneLot: false, cost: true }, -Infinity, Infinity, false)) s.add(c.day);
  return [...s].sort();
}

export function dayMinute(p: Prod, f: Filters, day: string, four: GoldenData["four"], now = Date.now()): DayMinute {
  const d0 = tradingDayStart(day), dEnd = tradingDayEnd(day);
  const cs = closedOf(p, { ...f, exit: "map", oneLot: false, cost: true }, d0, dEnd, false).filter((c) => c.day === day);
  const m0 = Math.floor(d0 / 60000);
  const trades: DmTrade[] = [];
  for (const c of cs) {
    const pt = ptOf(c.r, c.lot, c.v / c.lot), e = pt?.e ?? Number(c.r.entry);
    const s0 = pt?.s0 ?? Math.floor(c.t0 / 60000), x = Math.max(s0, Math.floor(c.x / 60000));
    trades.push({ c, s0, x, e, dir: c.dir, lot: c.lot, part: pt?.p && pt.p.m > s0 && pt.p.m < x ? pt.p : null, stop: stopOf(c.r) });
  }
  // the day runs to 17:00 New York; a trade closed later (none should) stretches it; today ends at the last minute so far
  const lastX = trades.reduce((a, t) => Math.max(a, t.x), m0);
  const m1 = Math.max(lastX, Math.min(Math.floor(dEnd / 60000) - 1, Math.floor(now / 60000)));
  const PX = minutePx(four);
  const pts: DmPt[] = [], marks: DmMark[] = [];
  for (const t of trades) { marks.push({ t: t.s0 * 60000, buy: t.dir === 1, entry: true }); marks.push({ t: t.x * 60000, buy: t.dir === 1, entry: false }); }
  // the value of one trade at minute m (closed part + open part at the close c): the same sums as planner.equityOf
  const val = (t: DmTrade, m: number, c: number) => {
    if (m < t.s0) return { v: 0, cl: 0, open: 0 };
    if (m >= t.x) return { v: t.c.v, cl: t.c.v, open: 0 };
    let cl = 0, q = t.lot;
    if (t.part && m >= t.part.m) { cl = (t.part.px - t.e) * t.dir * t.part.f * t.lot * 100; q = (1 - t.part.f) * t.lot; }
    const o = (c - t.e) * t.dir * q * 100 - COST * t.lot;
    return { v: cl + o, cl, open: q };
  };
  // the value of one open trade at its stop at minute m (the part out at the first target stays banked)
  const atStop = (t: DmTrade, m: number) => {
    if (t.stop == null || m < t.s0 || m >= t.x) return 0;
    const s = (t.stop - t.e) * t.dir * 100;
    if (t.part && m >= t.part.m) return (t.part.px - t.e) * t.dir * t.part.f * t.lot * 100 + s * (1 - t.part.f) * t.lot - COST * t.lot;
    return s * t.lot - COST * t.lot;
  };
  let c = NaN, priced = !!PX;
  for (let m = m0; m <= m1; m++) {
    const i = PX ? m - PX.pb : -1, cc = PX && i >= 0 && i < PX.c.length ? PX.c[i] : NaN;
    if (!Number.isNaN(cc)) c = cc;
    let whole = 0, closed = 0, buy = 0, sell = 0, risk = 0, nOpen = 0;
    for (const t of trades) {
      if (m < t.s0) continue;
      if (m < t.x && t.stop != null) { risk += atStop(t, m); nOpen++; }
      const cx = Number.isNaN(c) ? t.e : c, r = val(t, m, cx);
      if (Number.isNaN(c) && m < t.x) priced = false;
      whole += r.v; closed += r.cl;
      if (r.open > 0) { if (t.dir === 1) buy += r.open; else sell += r.open; }
    }
    pts.push({ t: m * 60000, whole, closed, buy, sell, risk: Math.round(risk * 100) / 100, nOpen });
  }
  // the figures of the day: high / low (at the minute close), the biggest drop from a high (the day starts at 0), minutes above /
  // below zero, the most lots open at once
  let hi = { v: 0, t: d0 }, lo = { v: 0, t: d0 }, run = { v: 0, t: d0 }, drop = { v: 0, from: d0, to: d0, hi: 0 }, below = 0, above = 0;
  let most = { lots: 0, t: d0, buy: 0, sell: 0 }, risk = { v: 0, t: d0, n: 0 };
  for (const x of pts) {
    if (x.whole > hi.v) hi = { v: x.whole, t: x.t };
    if (x.whole < lo.v) lo = { v: x.whole, t: x.t };
    if (x.whole > run.v) run = { v: x.whole, t: x.t };
    if (x.whole - run.v < drop.v) drop = { v: x.whole - run.v, from: run.t, to: x.t, hi: run.v };
    if (Math.round(x.whole) < 0) below++; else if (Math.round(x.whole) > 0) above++;
    if (x.buy + x.sell > most.lots + 1e-9) most = { lots: x.buy + x.sell, t: x.t, buy: x.buy, sell: x.sell };
    if (x.risk < risk.v - 1e-9) risk = { v: x.risk, t: x.t, n: x.nOpen };
  }
  // the five trades that lost most during the biggest drop: each trade's value at the drop's last minute less its value at the high
  const cAt = (ms: number) => { const m = Math.floor(ms / 60000); for (let k = m; PX && k >= PX.pb && k > m - 600; k--) { const z = PX.c[k - PX.pb]; if (!Number.isNaN(z)) return z; } return NaN; };
  const losers: { c: CT; usd: number }[] = [];
  if (drop.v < 0) {
    const ma = Math.floor(drop.from / 60000), mb = Math.floor(drop.to / 60000), ca = cAt(drop.from), cb = cAt(drop.to);
    for (const t of trades) {
      const a = val(t, ma, Number.isNaN(ca) ? t.e : ca).v, b = val(t, mb, Number.isNaN(cb) ? t.e : cb).v;
      if (b - a < -0.5) losers.push({ c: t.c, usd: b - a });
    }
    losers.sort((x, y) => x.usd - y.usd); losers.length = Math.min(5, losers.length);
  }
  const result = cs.reduce((a, x) => a + x.v, 0);
  return { day, d0, d1: (m1 + 1) * 60000, pts, trades, marks, priced, result, n: cs.length, hi, lo, drop, below, above, most, losers, risk, noStop: trades.filter((t) => t.stop == null).length };
}

// the session lines (05:00, 13:00, 18:30 PKT = 00:00, 08:00, 13:30 UTC) and the High-impact USD releases inside [d0, d1)
export function dayLines(d0: number, d1: number, high: number[] | null) {
  const out: { t: number; k: "asia" | "london" | "ny" | "news" }[] = [];
  for (let dd = Math.floor(d0 / 86400000) * 86400000; dd < d1; dd += 86400000)
    for (const [h, k] of [[0, "asia"], [8, "london"], [13.5, "ny"]] as const) { const t = dd + h * 3600000; if (t >= d0 && t < d1) out.push({ t, k }); }
  for (const t of high ?? []) if (t >= d0 && t < d1) out.push({ t, k: "news" });
  return out.sort((a, b) => a.t - b.t);
}
export const todayDay = () => tradingDayOf(Date.now());
