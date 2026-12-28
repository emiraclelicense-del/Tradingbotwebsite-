// 23 Dec (base lot note, item 6): risk at any time. Minute by minute, the money lost if every open trade hit its stop at that
// minute - the same stop as the page's "Risk at stops" figure (the Open now card): the emergency stop of the two-close stop
// where it is on, else the emergency stop of the row, else the Rebound / Reclaim M5-close stop at entry -/+ $10, else the row
// stop. A trade is open from its entry minute to the minute of its Golden Map exit (a trade still open: to now). Its value at
// the stop: (stop - entry) x lot x 100 - $17 x lot; after a part out at the first target, that part stays banked and only the
// rest is at the stop. Lots = the lots used (Golden Grid: base lot 0.1). In dollars and in % of the $100,000 account.
import { COST, num, rowMapExitMs, usedOf, type Row } from "./engine";
import { FIX_ACCT } from "./fixed-account";
import { stopOf } from "./stop-of";
import { qAt } from "./quarter";
import { tradingDayEnd, tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";

// one trade at its stop: before and after the part out at the first target (pm = that minute, Infinity = none)
export type RiskTrade = { r: Row; s0: number; x: number; pre: number; post: number; pm: number; lot: number; f: number; q?: number };   // q = a quarter: a trade of its own from this minute on (the rest has left)
export { stopOf };
export function riskTrade(r: Row, lot: number, nowMin: number): RiskTrade | null {
  const e = num(r.entry), st = stopOf(r); if (!r.rl || e == null || st == null || !(lot > 0)) return null;
  const s0 = Math.floor(Date.parse(r.rl.t0) / 60000); if (!Number.isFinite(s0)) return null;
  const open = r.rl.pl == null, x = open ? Math.max(s0 + 1, nowMin + 1) : Math.max(s0, Math.floor(rowMapExitMs(r) / 60000));
  if (!(x > s0)) return null;
  const dir = r.side.toLowerCase() === "buy" ? 1 : -1, at = (st - e) * dir * 100;
  const t1 = r.xp?.t1, u = usedOf(r), f = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0;
  const pmRaw = f && t1?.hit && t1.t && t1.px != null ? Math.floor(Date.parse(t1.t) / 60000) : NaN;
  const pm = Number.isFinite(pmRaw) && pmRaw > s0 && pmRaw < x ? pmRaw : Infinity;
  const pre = at * lot - COST * lot, post = pm === Infinity ? pre : (t1!.px! - e) * dir * f * lot * 100 + at * (1 - f) * lot - COST * lot;
  return { r, s0, x, pre, post, pm, lot, f: pm === Infinity ? 0 : f };
}
// a trade that held a quarter past its first target as two: the rest (its part at the first target without the quarter) and the
// quarter (at the trade's stop until the first target, then at the entry), each with its share of the cost
export function riskTrades(r: Row, lot: number, nowMin: number): RiskTrade[] {
  const t = riskTrade(r, lot, nowMin), q = r.q, e = num(r.entry); if (!t || !q || e == null) return t ? [t] : [];
  const st = stopOf(r)!, dir = r.side.toLowerCase() === "buy" ? 1 : -1, l = qAt(q, e, dir, lot).l, rest = lot - l, u = usedOf(r), f0 = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0, at = (st - e) * dir * 100;
  const pm = f0 && q.t1 > t.s0 && q.t1 < t.x ? q.t1 : Infinity, b = Math.max(0, f0 * lot - l), pre = at * rest - COST * rest, x = q.why === "open" ? Math.max(q.t1 + 1, nowMin + 1) : q.m;
  const A: RiskTrade = { r, s0: t.s0, x: t.x, pre, post: pm === Infinity ? pre : (q.t1p - e) * dir * b * 100 + at * (rest - b) - COST * rest, pm, lot: rest, f: pm === Infinity || !(rest > 0) ? 0 : b / rest };
  const Q: RiskTrade = { r, s0: t.s0, x, pre: at * l - COST * l, post: -COST * l, pm: q.t1 < x ? q.t1 : Infinity, lot: l, f: 0, q: t.x };
  return [A, ...(x > t.s0 ? [Q] : [])];
}
// the value of a trade at its stop at minute m (0 when not open)
export const riskAt = (t: RiskTrade, m: number) => (m < t.s0 || m >= t.x ? 0 : m >= t.pm ? t.post : t.pre);

// lots = the lots open then (a part out at the first target has left)
export type RiskMax = { usd: number; t: string; n: number; lots: number };
export type RiskLine = { acct: number; trades: number; noStop: number; whole: RiskMax; weeks: (RiskMax & { week: string })[]; days: (RiskMax & { day: string })[] };

// the sweep: the open trades change only at entries, parts out and exits, so the sum is the same until the next change.
// the highest risk = the most negative sum (and its first minute); each trading day and week its own highest (a sum carried
// over from the day before counts from the day's start)
export function riskLine(rows: Row[], lot: (r: Row) => number, taken: (r: Row) => boolean = (r) => !!r.rl?.inR && (r.rl.pl == null || r.map != null), now = Date.now()): RiskLine {
  const nowMin = Math.floor(now / 60000), T: RiskTrade[] = [];
  let noStop = 0;
  for (const r of rows) { if (!r.rl || !taken(r)) continue; const t = riskTrades(r, lot(r), nowMin); if (t.length) T.push(...t); else if (num(r.entry) != null) noStop++; }
  const ev = new Map<number, { v: number; n: number; l: number }>();
  const at = (m: number, v: number, n: number, l: number) => { const a = ev.get(m); if (a) { a.v += v; a.n += n; a.l += l; } else ev.set(m, { v, n, l }); };
  for (const t of T) {
    at(t.s0, t.pre, t.q != null ? 0 : 1, t.lot);
    if (t.q != null && t.q < t.x) at(t.q, 0, 1, 0);
    if (t.pm !== Infinity) at(t.pm, t.post - t.pre, 0, -t.f * t.lot);
    at(t.x, -(t.pm !== Infinity ? t.post : t.pre), t.q != null && !(t.q < t.x) ? 0 : -1, -(1 - t.f) * t.lot);
  }
  const ms = [...ev.keys()].sort((a, b) => a - b), iso = (m: number) => new Date(m * 60000).toISOString();
  const z = (): RiskMax => ({ usd: 0, t: "", n: 0, lots: 0 });
  const whole = z(), byDay = new Map<string, RiskMax>(), byWeek = new Map<string, RiskMax>();
  const upd = (mp: Map<string, RiskMax>, k: string, v: number, m: number, n: number, l: number) => {
    let a = mp.get(k); if (!a) { a = z(); mp.set(k, a); }
    if (v < a.usd - 1e-9) { a.usd = v; a.t = iso(m); a.n = n; a.lots = l; }
  };
  let V = 0, N = 0, L = 0;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i], d = ev.get(m)!; V += d.v; N += d.n; L += d.l;
    if (N <= 0) continue;
    const r2 = (q: number) => Math.round(q * 100) / 100, v = r2(V), l = Math.round(L * 1000) / 1000;
    if (v < whole.usd - 1e-9) { whole.usd = v; whole.t = iso(m); whole.n = N; whole.lots = l; }
    // every trading day the sum holds through, until the next change
    const next = i + 1 < ms.length ? ms[i + 1] : m + 1;
    let day = tradingDayOf(m * 60000), from = m;
    for (let g = 0; g < 400; g++) {
      // a trade held over the weekend: Saturday / Sunday are no trading days (the sum carries into Monday's day start)
      const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
      if (wd !== 0 && wd !== 6) { upd(byDay, day, v, from, N, l); upd(byWeek, tradingWeekOf(day), v, from, N, l); }
      const end = Math.floor(tradingDayEnd(day) / 60000); if (end >= next) break;
      from = end; day = tradingDayOf(end * 60000);
      if (Math.floor(tradingDayStart(day) / 60000) !== end) break;
    }
  }
  const weeks = [...byWeek.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([week, x]) => ({ week, ...x }));
  const days = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, x]) => ({ day, ...x }));
  return { acct: FIX_ACCT, trades: T.filter((t) => t.q == null).length, noStop, whole, weeks, days };
}
