// 2 Jan 2027 (team note, part B): "One more day for strong trades" of Golden Harvest (Golden Grid part, signals, tests and Golden Breakouts).
// Every trade open at 16:45 New York is closed then; with this card one stays until the next trading day when all three are true:
//   - it stands in profit by at least 0.75 of a usual day (the price at 16:45 against its entry; usual day = the average high - low of the last
//     20 closed trading days, the one Golden Breakout uses for its trail),
//   - it goes with the daily trend: the close of the last finished trading day (the day before the one that is just ending) above the average of
//     the last 20 daily closes for a buy, below it for a sell,
//   - the next session opens the same evening: never on a Friday, never before a holiday or an early close.
// What stays: the part still open (a Golden Breakout: half of its lot, the other half is closed at 16:45). Its stop is at once 0.5 of a usual day
// behind the price of 16:45 and follows the best price since then, minute by minute, never back (inside a minute the old stop is checked
// first); at the latest it leaves at 16:45 of the next trading day, and it is not kept a second time. Its other exits no longer act.
// In the account (acct-lines.ts, planner.ts): the trade's own result up to 16:45 as before; what the extra time adds (PTrade.kp) is booked on
// the day it leaves. It counts as open lots for the guard of the lot cards until then, and with no risk in the limits. The broker's interest
// for the night is not in the page's figures (the demo account pays it).
import { addDay } from "../trading-day";
import { dayCutMs, EARLY_CLOSE } from "../early-close";
import { minutePx, type FourData } from "./four";
import { mtPart, qLotOf } from "./quarter";
import type { PTrade, STrade } from "./planner";

/** the settings: the profit a trade needs and the distance of its stop (parts of a usual day), the days of the average close, what stays of a breakout */
export const OMD_SET = { profit: 0.75, trail: 0.5, days: 20, boPart: 0.5 };
/** holidays and early closes known ahead (US): the evening before them nothing is kept. Edit here */
const SHUT = new Set(["2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-11-26", "2027-12-24", "2027-12-31"]);
/** the extra time of a trade: from = the minute of 16:45 and the price then, m / px = when and where it left, part = the part of its lot that stayed,
 *  dr = the usual day, stop / best = now; open = still held (m = the minute now, px = the last price) */
export type Kept = { from: number; p0: number; m: number; px: number; part: number; dr: number; stop: number; best: number; why: "stop" | "time" | "open"; open?: boolean; qb?: number };
// (qb, Golden Grid: a quarter still held at 16:45 is taken over: it stays too, beside `part`; qb = the part banked at the first target, which its size follows)
/** the part of a lot that stayed */
export const kpPart = (k: Pick<Kept, "part" | "qb">, lot: number) => k.part + (k.qb && lot > 0 ? qLotOf(lot, k.qb) / lot : 0);
type D1 = Record<string, readonly number[]> | null | undefined;
export type KeepDay = { day: string; cut: number; dr: number; close: number; avg: number; trend: 1 | -1 | 0; opens: boolean };
/** what the card reads at 16:45 of a trading day; null = not enough finished days */
export function keepDay(d1: D1, day: string): KeepDay | null {
  const K = Object.keys(d1 ?? {}).filter((k) => k < day).sort().slice(-OMD_SET.days); if (K.length < OMD_SET.days) return null;
  const dr = K.reduce((a, k) => a + Number(d1![k][1]) - Number(d1![k][2]), 0) / K.length, close = Number(d1![K[K.length - 1]][3]), avg = K.reduce((a, k) => a + Number(d1![k][3]), 0) / K.length;
  const nd = addDay(day, 1), wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return { day, cut: Math.floor(dayCutMs(day) / 60000), dr, close, avg, trend: close > avg ? 1 : close < avg ? -1 : 0, opens: wd >= 1 && wd <= 4 && !EARLY_CLOSE[day] && !EARLY_CLOSE[nd] && !SHUT.has(day) && !SHUT.has(nd) };
}
/** the trades with their extra time set. on = is the card on at this moment (unix ms) */
export function keepRun(P: PTrade[], four: FourData | null | undefined, d1: D1, on: (ms: number) => boolean): PTrade[] {
  const X = minutePx(four); if (!X) return P;
  const days = new Map<string, KeepDay | null>(), N = X.c.length, last = (i: number) => { let k = Math.min(i, N - 1); while (k >= 0 && Number.isNaN(X.c[k])) k--; return k >= 0 ? X.c[k] : NaN; };
  const ways = new Map<string, Omit<Kept, "part" | "qb">>();   // one way out for every trade of a side and evening
  return P.map((t) => {
    let D = days.get(t.day); if (D === undefined) { D = keepDay(d1, t.day); days.set(t.day, D); }
    // (a quarter still held at that minute: it is taken over, its own clock and its stop at the entry no longer act)
    const qh = !!t.qo && !!D && t.qo.t1 < D.cut && (t.qo.m > D.cut || !!t.qo.open);
    if (!D || t.s0 >= D.cut || (t.x < D.cut && !qh) || !D.opens || D.trend !== t.dir || D.cut - X.pb > N || !on(D.cut * 60000)) return t;
    const p0 = last(D.cut - 1 - X.pb); if (!((p0 - t.e) * t.dir >= OMD_SET.profit * D.dr - 1e-9)) return t;
    const k = `${t.day}|${t.dir}`; let w = ways.get(k);
    if (!w) {
      const gap = OMD_SET.trail * D.dr, end = Math.floor(dayCutMs(addDay(t.day, 1)) / 60000), s = t.dir; let best = p0, stop = p0 - s * gap, out: Omit<Kept, "part" | "qb"> | null = null, i = D.cut - X.pb;
      for (; i < N && i + X.pb < end; i++) { const h = X.h[i], l = X.l[i]; if (Number.isNaN(h)) continue;
        const bad = s === 1 ? l : h, good = s === 1 ? h : l;
        if ((bad - stop) * s <= 0) { out = { from: D.cut, p0, m: i + X.pb, px: (good - stop) * s < 0 ? good : stop, dr: D.dr, stop, best, why: "stop" }; break; }   // (a minute wholly beyond the stop: at the side of it nearest to the stop)
        if ((good - best) * s > 0) { best = good; stop = best - s * gap; } }
      w = out ?? (end - X.pb <= N ? { from: D.cut, p0, m: end, px: last(end - 1 - X.pb), dr: D.dr, stop, best, why: "time" } : { from: D.cut, p0, m: N + X.pb, px: last(N - 1), dr: D.dr, stop, best, why: "open", open: true });
      ways.set(k, w);
    }
    // (an open trade past its first target has no part of its own yet: ft)
    const f0 = t.p ? t.p.f : t.run && t.ft && t.ft.m < D.cut ? t.ft.f : 0;
    return { ...t, ...(qh ? { qo: { m: D.cut, px: p0, t1: t.qo!.t1 }, qo0: t.qo } : {}), kp: { ...w, part: t.play === 4 ? OMD_SET.boPart : t.x < D.cut ? 0 : 1 - f0, ...(qh ? { qb: t.bk! } : {}) } };
  });
}
/** what the extra time made at a lot (nothing booked yet while it is held) */
export const kpMoney = (t: PTrade, lot: number) => (t.kp && !t.kp.open ? (t.kp.px - t.kp.p0) * t.dir * 100 * lot * kpPart(t.kp, lot) : 0);
/** the last minute a trade still has lots open */
export const openTo = (t: { x: number; run?: boolean; qo?: { m: number }; kp?: { m: number; open?: boolean } }) => (t.run || t.kp?.open ? Infinity : Math.max(t.x, t.qo?.m ?? 0, t.kp?.m ?? 0));
/** the lots that stay as MT5 holds them: the part that leaves is rounded down to whole 0.01 */
export const keptLot = (k: Kept, lot: number) => Math.round((lot - mtPart(lot, 1 - k.part) + (k.qb ? qLotOf(lot, k.qb) : 0)) * 1e6) / 1e6;
/** a kept part with the live minutes newer than the page's candles: its best price and stop now; null = they have taken it to its stop */
export function keptNow(k: Kept, dir: number, live: { m: number; h: number; l: number }[]): Kept | null {
  let { best, stop } = k; const gap = OMD_SET.trail * k.dr;
  for (const b of live) { if (b.m < k.m) continue; if (((dir === 1 ? b.l : b.h) - stop) * dir <= 0) return null; const g = dir === 1 ? b.h : b.l; if ((g - best) * dir > 0) { best = g; stop = best - dir * gap; } }
  return stop === k.stop ? k : { ...k, best, stop };
}
/** the stop of a kept part minute by minute, as [minute, stop] from the one that counts first */
export function keptStops(k: Kept, dir: number, X: ReturnType<typeof minutePx>): [number, number][] {
  const gap = OMD_SET.trail * k.dr, out: [number, number][] = [[-Infinity, k.p0 - dir * gap]]; let best = k.p0;
  if (X) for (let m = k.from; m < k.m && m - X.pb < X.c.length; m++) { const i = m - X.pb; if (Number.isNaN(X.c[i])) continue; const g = dir === 1 ? X.h[i] : X.l[i]; if ((g - best) * dir > 0) { best = g; out.push([m + 1, best - dir * gap]); } }
  return out;
}
/** the kept part as a trade of its own for the equity curve: from 16:45 at that price, without a second cost */
export const keptPart = (t: STrade): STrade => ({ ...t, kp: undefined, qo: undefined, p: undefined, s0: t.kp!.from, e: t.kp!.p0, x: t.kp!.m, lotS: t.lotS * kpPart(t.kp!, t.lotS), v: kpMoney(t, t.lotS), nc: true, ft: undefined, tr: undefined, run: !!t.kp!.open });
/** the kept trades of a line for the pages and the connector, the newest first */
export type OmdRow = { key: string; s0: number; play: number; dir: number; whole: number; lot: number; e: number; p0: number; from: number; stop: number; m: number; px: number; why: Kept["why"]; open: boolean; extra: number | null; dr: number };
export const omdRows = (T: STrade[]): OmdRow[] => T.filter((t) => t.kp).map((t) => { const k = t.kp!; return { key: t.key, s0: t.s0, play: t.play, dir: t.dir, whole: t.lotS, lot: keptLot(k, t.lotS), e: t.e, p0: k.p0, from: k.from, stop: k.stop, m: k.m, px: k.px, why: k.why, open: !!k.open, extra: k.open ? null : kpMoney(t, t.lotS), dr: k.dr }; })
  .sort((a, b) => b.s0 - a.s0 || a.key.localeCompare(b.key));
export const omdWhy = (r: { why: Kept["why"] }) => (r.why === "stop" ? "its stop" : r.why === "time" ? "16:45 New York of the next day" : "still open");
/** the connector's part: the card, this evening's reading and the kept trades */
export function omdJson(T: STrade[], d1: D1, on: boolean, day: string) {
  const K = keepDay(d1, day), L = omdRows(T), r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n, iso = (m: number) => new Date(m * 60000).toISOString().slice(0, 16) + "Z";
  const ev = new Map<string, { n: number; usd: number }>(); for (const t of L) { const k = iso(t.from).slice(0, 10), o = ev.get(k) ?? { n: 0, usd: 0 }; o.n++; o.usd += t.extra ?? 0; ev.set(k, o); }
  return { on, settings: { profit_of_a_usual_day: OMD_SET.profit, stop_of_a_usual_day: OMD_SET.trail, average_days: OMD_SET.days, part_of_a_breakout: OMD_SET.boPart },
    rule: "a trade open at 16:45 New York stays until the next trading day when it is that far in front, goes with the daily trend (last finished close against the average of its days) and the next session opens the same evening; the result of the extra time is booked on the day it leaves, without the broker's interest for the night",
    this_evening: K ? { trading_day: day, usual_day: r(K.dr), last_finished_close: r(K.close), average_close: r(K.avg), side_kept: !K.opens || !K.trend ? "none" : K.trend > 0 ? "buy" : "sell", dollars_in_front_needed: r(OMD_SET.profit * K.dr), next_session_same_evening: K.opens } : null,
    kept: L.length, still_open: L.filter((t) => t.open).length, extra_usd: r(L.reduce((a, t) => a + (t.extra ?? 0), 0)), by_evening: Object.fromEntries([...ev].sort().map(([k, o]) => [k, { trades: o.n, extra_usd: r(o.usd) }])),
    trades: L.slice(0, 200).map((t) => ({ key: t.key, entry_utc: iso(t.s0), side: t.dir === 1 ? "buy" : "sell", lot: r(t.whole), lot_kept: r(t.lot), entry: r(t.e), price_16_45: r(t.p0), stop: r(t.stop), left_utc: t.open ? null : iso(t.m), left_at: t.open ? null : r(t.px), why: omdWhy(t), extra_usd: t.extra == null ? null : r(t.extra) })) };
}
