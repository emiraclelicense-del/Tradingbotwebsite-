// Golden Dashboard, "The day, minute by minute" (28 Dec team note, Part 2): one trading day (17:00 to 17:00 New York) of the chosen
// product at the page's filters (exit, lots line, cost), EVERY trade in it, also the ones still open. Each minute:
//  - closed = the trades closed in full by then and the parts closed by then (Golden Map exit Run / Split half, Guard 30 %), each
//    after its own share of the $17 cost; open = the parts still running at the 1-minute close, after the cost of their own lots;
//    whole = closed + open: the same figures as the tiles and the whole-day line of the Today page;
//  - the open profit and the lots open, buys and sells apart, and the number of trades; a trade counts from its entry minute to its exit minute;
//  - risk = the parts still running if each one hits the stop it has AT THAT MINUTE, after cost: the first stop of the row (stop-of.ts,
//    as the tile "If stops hit"), after the part at the first target the runner stop of the Golden Map exit (the entry, a Bounce
//    entry + $1), a Golden Breakout its trailing stop. At the last minute it is the tile's figure;
//  - a quarter held past the first target (28 Dec note, part 2) leaves at its own minute, its stop is the entry from the first target
//    on; it counts as a trade of its own once the rest of its trade has left.
// The same code for the page and the connector (golden_dashboard, section "day").
import { COST, num, rowMapExitMs, usedOf, type GoldenData, type LiveBar, type Row } from "../golden-demos/engine";
import { minutePx } from "../golden-demos/four";
import { stopOf } from "../golden-demos/stop-of";
import { mtPart, qAt } from "../golden-demos/quarter";
import { boKey } from "../golden-breakout/breakout";
import { keptLot, keptStops, kpPart } from "../golden-demos/one-more-day";
import { closedOf, openOf, rowOk, t0Of, type CT, type ExitK, type Filters, type Prod } from "./model";
import { addDay, tradingDayEnd, tradingDayOf, tradingDayStart } from "../trading-day";

export const FIRST_DAY = "2026-10-26";
export type DcPt = { t: number; whole: number; closed: number; open: number; ob: number; os: number; buy: number; sell: number; n: number; risk: number };   // ob / os = the open profit of the buys / the sells
type Pt = { v: number; t: number };
export type DayChartData = {
  day: string; d0: number; d1: number; pts: DcPt[]; running: boolean;   // running = the day is not over yet
  won: number; lost: number; buyN: number; sellN: number; noStop: number;
  hi: Pt; lo: Pt; drop: { v: number; from: number; to: number }; most: { lots: number; t: number }; risk: Pt;
  losers: { r: Row; dir: number; lot: number; t0: number; usd: number; v: number | null }[];
};

// the trading days with a 1-minute candle since 26 Oct 2026, oldest first; the day now is always the last one
const daysCache = new WeakMap<object, string[]>();
export function chartDays(four: GoldenData["four"], now = Date.now()): string[] {
  const PX = minutePx(four), today = tradingDayOf(now);
  let out = PX ? daysCache.get(PX) : undefined;
  if (!out) {
    out = [];
    for (let d = FIRST_DAY, g = 0; PX && d <= today && g < 4000; d = addDay(d, 1), g++) {
      const a = Math.max(0, tradingDayStart(d) / 60000 - PX.pb), b = Math.min(PX.c.length, tradingDayEnd(d) / 60000 - PX.pb);
      for (let i = a; i < b; i++) if (!Number.isNaN(PX.c[i])) { out.push(d); break; }
    }
    if (PX) daysCache.set(PX, out);
  }
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  return out[out.length - 1] === today || wd === 0 || wd === 6 ? out : [...out, today];
}

// the part of a trade that leaves at its first target, by the exit
const partShare = (r: Row, e: ExitK) => {
  const u = e === "map" ? (r.play === 2 && r.a1?.on ? "" : usedOf(r)) : e;
  return u === "Guard" || u === "guard" ? 0.3 : u === "Run" || u === "Split" || u === "run" || u === "split" ? 0.5 : 0;
};
const r3 = (v: number) => Math.round(v * 1000) / 1000, r2 = (v: number) => Math.round(v * 100) / 100, minOf = (ms: number) => Math.floor(ms / 60000);
// the stop of the rest after the part at the first target (engine.ts, book)
const runnerStop = (r: Row, e: number, dir: number) => r3(r.play === 0 && !r.sch2 ? e + dir : e);

type Tr = { r: Row; s0: number; x: number; e: number; dir: number; lot: number; v: number | null; won: boolean; part: { m: number; f: number; px: number } | null; stops: [number, number][]; n0?: number; q?: boolean; nc?: boolean };

export function dayChart(p: Prod, f: Filters, day: string, data: Pick<GoldenData, "four" | "bo">, live: LiveBar[] = [], now = Date.now()): DayChartData {
  const d0 = tradingDayStart(day), d1 = tradingDayEnd(day), m0 = d0 / 60000, m1 = d1 / 60000, PX = minutePx(data.four), c$ = f.cost ? COST : 0;
  // the price of every minute: the stored 1-minute close, then the live ones after it (as the open book)
  const px = new Float64Array(m1 - m0).fill(NaN);
  if (PX) for (let m = Math.max(m0, PX.pb); m < m1 && m - PX.pb < PX.c.length; m++) px[m - m0] = PX.c[m - PX.pb];
  for (const b of live) if (b.m >= m0 && b.m < m1 && (!PX || b.m >= PX.pb + PX.c.length)) px[b.m - m0] = b.c;
  let a = 0, z = px.length - 1; while (a < px.length && Number.isNaN(px[a])) a++; while (z >= 0 && Number.isNaN(px[z])) z--;

  // the trades: open now (the open book's own row: part, first target and stop as the tiles), else closed in the day or after it
  const T: Tr[] = [], seen = new Set<Row>(), bo = new Map((data.bo ?? []).map((b) => [boKey(b), b]));
  const trail = (r: Row, x: number, last: number | null): [number, number][] => {
    // a Golden Breakout: 1.0 day range behind the best price, never back (breakout.ts); the old stop holds inside its minute
    const b = bo.get(r.tk ?? r.key); if (!b || !PX || b.e == null) return [];
    let best = b.e, sp = b.st; const out: [number, number][] = [[-Infinity, r2(sp)]];
    for (let m = minOf(b.t * 1000); m < x && m - PX.pb < PX.c.length; m++) { const i = m - PX.pb; if (Number.isNaN(PX.c[i])) continue;
      best = b.s === 1 ? Math.max(best, PX.h[i]) : Math.min(best, PX.l[i]); const s = b.s === 1 ? Math.max(sp, best - b.dr) : Math.min(sp, best + b.dr);
      if (s !== sp) { sp = s; out.push([m, r2(sp)]); } }
    if (last != null) { const m = PX.pb + PX.c.length - 1; while (out.length > 1 && out[out.length - 1][0] >= m) out.pop(); out.push([m, last]); }
    return out;
  };
  const stopsOf = (r: Row, e: number, dir: number, x: number, part: Tr["part"], now$: number | null): [number, number][] => {
    if (r.play === 4) { const t = trail(r, x, now$); if (t.length) return t; }
    const s = part && now$ != null ? r.ls ?? stopOf(r) : now$ ?? r.ls ?? stopOf(r), out: [number, number][] = s == null ? [] : [[-Infinity, s]];
    if (part && s != null) out.push([part.m, runnerStop(r, e, dir)]);
    return out;
  };
  // a trade that held a quarter, as two from the entry on: the rest (its part at the first target without the quarter) and the quarter
  const two = (r: Row, whole: number, s0: number, e: number, dir: number, x0: number, vRest: number | null, xq: number, won: boolean) => {
    const q = r.q!, w = qAt(q, e, dir, whole, c$), rest = whole - w.l, sh = partShare(r, "map"), part = sh && q.t1 < x0 ? { m: q.t1, f: rest > 1e-9 ? Math.max(0, (x0 === Infinity ? mtPart(whole, sh) : sh * whole) - w.l) / rest : 0, px: q.t1p } : null, s = stopOf(r);
    if (x0 >= m0) T.push({ r, s0, x: x0, e, dir, lot: rest, v: vRest, won, part, stops: stopsOf(r, e, dir, x0, part, null) });
    if (xq >= m0) T.push({ r, s0, x: xq, e, dir, lot: w.l, v: w.made, won, part: null, stops: s == null ? [] : [[-Infinity, s], [q.t1, e]], n0: x0, q: true });
  };
  const onMap = f.exit === "map", held = new Set<Row>(), bk = openOf(p, f, live);
  for (const b of bk.rows) if (b.q) held.add(b.r);
  // 2 Jan 2027: a part kept over 16:45 New York, on its own from that minute and that price on (one-more-day.ts); its trade itself as before
  if (onMap && p.kp?.size) for (const r of p.rows) { const K = p.kp.get(r.tk ?? r.key); if (!K || !(K.from < m1) || !(K.open || K.m >= m0) || !rowOk(r, p.tier.size > 0 ? { ...f, which: "paper" } : f)) continue;
    const whole = f.oneLot ? p.one : p.lotOf(r), dir = r.side.toLowerCase() === "buy" ? 1 : -1, lot = K.open ? keptLot(K, whole) : whole * kpPart(K, whole), now$ = bk.rows.find((b) => b.kp && b.r === r), v = (K.px - K.p0) * dir * 100 * lot; if (!(lot > 0) || (K.open && !now$)) continue;
    T.push({ r, s0: K.from, x: K.open ? Infinity : K.m, e: K.p0, dir, lot, v: K.open ? null : v, won: v > 0, part: null, stops: keptStops(K, dir, PX), q: true, nc: true }); }
  for (const b of bk.rows) {
    if (b.kp) continue;
    if (onMap && b.r.q && b.e != null) {
      const s0 = minOf(t0Of(b.r)); if (!(s0 < m1) || seen.has(b.r)) continue;
      const rest = bk.rows.some((x) => x.r === b.r && !x.q); if (!rest) continue;   // (its rest has closed: closedOf below gives both)
      seen.add(b.r); two(b.r, b.whole ?? b.lot, s0, b.e, b.dir, Infinity, null, held.has(b.r) ? Infinity : b.r.q.m, false); continue;
    } const s0 = minOf(t0Of(b.r)); if (b.e == null || !(s0 < m1)) continue; seen.add(b.r);
    const hm = minOf(Date.parse(b.hitT)), part = b.f > 0 && b.t1 != null ? { m: Number.isFinite(hm) ? hm : s0, f: b.f, px: b.t1 } : null;
    T.push({ r: b.r, s0, x: Infinity, e: b.e, dir: b.dir, lot: b.lot, v: null, won: false, part, stops: stopsOf(b.r, b.e, b.dir, Infinity, part, b.stopMin) }); }
  const add = (t: CT) => { if (t.q && t.kp) return; const s0 = minOf(t.t0), x = minOf(t.x), e = num(t.r.entry); if (seen.has(t.r) || e == null || !(s0 < m1)) return;
    if (onMap && t.r.q && t.r.map0 != null) { const lot = t.whole ?? t.lot, w = qAt(t.r.q, e, t.dir, lot, c$), xq = held.has(t.r) ? Infinity : t.r.q.m;
      seen.add(t.r); two(t.r, lot, s0, e, t.dir, minOf(rowMapExitMs(t.r)), (t.r.map0 - c$) * lot + w.rest, xq, t.won); return; }
    const t1 = t.r.xp?.t1, sh = partShare(t.r, f.exit), pm = sh && t1?.hit && t1.t && t1.px != null ? minOf(Date.parse(t1.t)) : NaN;
    const part = Number.isFinite(pm) && pm < x ? { m: pm, f: sh, px: t1!.px! } : null;
    T.push({ r: t.r, s0, x, e, dir: t.dir, lot: t.lot, v: t.v, won: t.won, part, stops: stopsOf(t.r, e, t.dir, x, part, null) }); };
  for (const t of closedOf(p, f, d0, Infinity)) add(t);
  // a quarter still held whose rest closed before this day
  if (onMap) for (const b of bk.rows) if (b.q && !seen.has(b.r) && b.e != null && minOf(t0Of(b.r)) < m1) { seen.add(b.r); two(b.r, b.whole ?? b.lot, minOf(t0Of(b.r)), b.e, b.dir, minOf(rowMapExitMs(b.r)), 0, Infinity, false); }

  // one trade at minute m at the price c: [closed, open, the lots still running, at its stop]
  const at = (t: Tr, m: number, c: number): [number, number, number, number] => {
    if (m < t.s0) return [0, 0, 0, 0];
    if (m >= t.x) return [t.v!, 0, 0, 0];
    let cl = 0, q = t.lot;
    if (t.part && m >= t.part.m) { q = t.lot * (1 - t.part.f); if (t.part.m >= m0) cl = ((t.part.px - t.e) * t.dir * 100 - c$) * t.part.f * t.lot; }
    let s: number | null = null; for (const [k, v] of t.stops) if (k <= m) s = v; else break;
    return [cl, ((c - t.e) * t.dir * 100 - (t.nc ? 0 : c$)) * q, q, s == null ? 0 : ((s - t.e) * t.dir * 100 - (t.nc ? 0 : c$)) * q];
  };
  const pts: DcPt[] = [];
  for (let i = a, c = NaN; i <= z; i++) {
    if (!Number.isNaN(px[i])) c = px[i];
    const m = m0 + i; let closed = 0, open = 0, ob = 0, buy = 0, sell = 0, n = 0, risk = 0;
    for (const t of T) { if (m < t.s0) continue; const [cl, o, q, s] = at(t, m, c); closed += cl; open += o; if (t.dir === 1) ob += o; risk += s; if (q > 0) { if (m >= (t.n0 ?? -Infinity)) n++; if (t.dir === 1) buy += q; else sell += q; } }
    pts.push({ t: m * 60000, whole: r2(closed + open), closed: r2(closed), open: r2(open), ob: r2(ob), os: r2(r2(open) - r2(ob)), buy: r2(buy), sell: r2(sell), n, risk: r2(risk) });
  }
  const last = pts.length ? minOf(pts[pts.length - 1].t) : m0, first = pts[0]?.t ?? d0;
  const hi: Pt = { v: pts[0]?.whole ?? 0, t: first }, lo: Pt = { ...hi }, risk: Pt = { v: 0, t: first }, most = { lots: 0, t: first }, drop = { v: 0, from: first, to: first };
  let top: Pt = { ...hi };
  for (const x of pts) {
    if (x.whole > hi.v) { hi.v = x.whole; hi.t = x.t; } if (x.whole < lo.v) { lo.v = x.whole; lo.t = x.t; }
    if (x.whole > top.v) top = { v: x.whole, t: x.t };
    if (x.whole - top.v < drop.v) { drop.v = r2(x.whole - top.v); drop.from = top.t; drop.to = x.t; }
    if (x.buy + x.sell > most.lots + 1e-9) { most.lots = r2(x.buy + x.sell); most.t = x.t; }
    if (x.risk < risk.v) { risk.v = x.risk; risk.t = x.t; }
  }
  // the five trades that lost most in the biggest drop: their value at its last minute less their value at the high (Results tab)
  const losers: DayChartData["losers"] = [];
  if (drop.v < 0) { const cAt = (ms: number) => { for (let i = minOf(ms) - m0; i >= a; i--) if (!Number.isNaN(px[i])) return px[i]; return NaN; }, ma = minOf(drop.from), mb = minOf(drop.to), ca = cAt(drop.from), cb = cAt(drop.to);
    for (const t of T) { const A = at(t, ma, ca), B = at(t, mb, cb), usd = B[0] + B[1] - A[0] - A[1]; if (usd < -0.5) losers.push({ r: t.r, dir: t.dir, lot: t.lot, t0: t0Of(t.r), usd, v: t.x <= last ? t.v : null }); }
    losers.sort((x, y) => x.usd - y.usd); losers.length = Math.min(5, losers.length); }
  const done = T.filter((t) => t.x >= m0 && t.x <= last && !t.q), run = T.filter((t) => t.s0 <= last && t.x > last && last >= (t.n0 ?? -Infinity));
  return { day, d0, d1, pts, running: day === tradingDayOf(now), won: done.filter((t) => t.won).length, lost: done.filter((t) => !t.won).length,
    buyN: run.filter((t) => t.dir === 1).length, sellN: run.filter((t) => t.dir === -1).length, noStop: T.filter((t) => t.s0 <= last && t.x >= m0 && !t.stops.length).length, hi, lo, drop, most, risk, losers };
}
