// 28 Dec note, parts 2 and 3: HOLD A QUARTER. At the first target of a taken Bounce, Break or Reclaim a quarter of the lot is not
// closed: its stop is the entry from the next minute, and it leaves by its clock (6 hours / the day's end / the day's end on a
// running day). The position of the switch (quarter-switch.ts) is worked out by the engine with quarterRun over the page's taken
// trades, the open ones too; the paper card and the connector work out every form on the closed trades.
import { keptPart, kpMoney } from "./one-more-day";
import { minutePx, type FourData } from "./four";
import type { PTrade, STrade } from "./planner";
import { boRows } from "../golden-breakout/breakout";
import type { GoldenData } from "./engine";
import { GOLD_CLOSED } from "./quarter-switch";
import { addDay, nyWall, tradingDayEnd, tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";

const COST = 17;
export type QForm = { k: string; label: string; clock: "6h" | "day" | "run"; g: boolean; h: boolean; noBo?: boolean };
export const Q_FORMS: QForm[] = [
  { k: "6h", label: "6 hours, day in plus and Day guard", clock: "6h", g: true, h: true },
  { k: "6h_g", label: "6 hours, day in plus, no Day guard", clock: "6h", g: true, h: false },
  { k: "6h_clock", label: "6 hours, the clock alone", clock: "6h", g: false, h: false },
  { k: "day", label: "Day's end", clock: "day", g: false, h: false },
  { k: "run", label: "Running day", clock: "run", g: false, h: false }];
// Golden Harvest: its page also trades the Golden Breakouts; the same form with the day in plus and the Day guard read without them
export const Q_NO_BO: QForm = { k: "6h_nobo", label: "6 hours, day in plus and Day guard, both read without Golden Breakout", clock: "6h", g: true, h: true, noBo: true };

// the quarter of a lot: to the nearest 0.01, at least 0.01, never more than the part banked at the first target
export const qLotOf = (lot: number, bk: number) => Math.min(Math.max(0.01, Math.round(lot * 25 + 1e-7) / 100), Math.round(lot * bk * 1e6) / 1e6);
// 30 Dec (user): the lots of an OPEN trade as MT5 holds them. The accounts close whole 0.01 lots only: the part at the first target is
// rounded down (0.13 half = 0.06, 0.07 stays), and a part under 0.01 is not closed. The results of closed trades keep the exact share
export const mtPart = (lot: number, f: number) => (f >= 1 ? lot : Math.min(lot, Math.floor(lot * f * 100 + 1e-6) / 100));
export type QOut = { m: number; px: number; why: "entry" | "time" | "guard" | "not running" | "open" };
export type Quarter = QOut & { key: string; s0: number; play: number; dir: number; e: number; t1m: number; t1p: number; bk: number; lot: number; q: number; add: number; day: string; marks?: boolean[] };

// the first target of the Golden Map on the page's candles, for a trade whose script ended before it but whose Golden Map exit ran
// on (its row still says "not reached"): the first minute from the entry to the exit that touches it (the entry minute on its
// close; the exit minute only when the trade made the target there). Its banked part is set at that minute too
export function withT1(T: STrade[], four: FourData | null | undefined): STrade[] {
  const P = minutePx(four); if (!P) return T;
  return T.map((t) => {
    if (t.play === 2 || t.play === 4 || t.t1p == null || t.t1m != null) return t;
    const d = (t.t1p - t.e) * t.dir, made = t.bk === 1 && t.v1 >= d * 100 - COST - 1; if (!(d > 0)) return t;
    for (let m = t.s0; m <= t.x; m++) {
      const i = m - P.pb; if (i < 0 || i >= P.c.length || Number.isNaN(P.c[i]) || (m === t.x && !made)) continue;
      const v = m === t.s0 ? P.c[i] : t.dir === 1 ? P.h[i] : P.l[i];
      if ((v - t.t1p) * t.dir >= -0.0051) return { ...t, t1m: m, ...(t.bk! < 1 && m > t.s0 && m < t.x ? { p: { m, f: t.bk!, px: t.t1p } } : {}) };
    }
    return made ? { ...t, t1m: t.x } : t;
  });
}
const canKeep = (t: PTrade) => t.play !== 2 && t.play !== 4 && t.t1m != null && t.t1p != null && t.bk != null && t.t1m <= t.x && t.t1m >= t.s0;
type PX = NonNullable<ReturnType<typeof minutePx>>;
// the last close before minute m
const lastPx = (P: PX, m: number) => { for (let i = Math.min(m - 1 - P.pb, P.c.length - 1); i >= 0; i--) if (!Number.isNaN(P.c[i])) return P.c[i]; return NaN; };
// the last minute of the quarter by its clock (it leaves at the last price before it)
export function qEnd(t1m: number, clock: QForm["clock"]): number | null {
  const day = tradingDayOf(t1m * 60000);
  if (clock !== "6h") { const end = tradingDayEnd(day) / 60000; return t1m >= end - 20 ? null : end - 15; }
  let last = addDay(tradingWeekOf(day), 4);   // 16:55 New York of the week's Friday, or of the day before a day without trading
  for (let d = day; d < last; d = addDay(d, 1)) if (GOLD_CLOSED.has(addDay(d, 1))) { last = d; break; }
  return Math.min(t1m + 360, nyWall(last, 16 + 55 / 60) / 60000);
}
// the way out by the clock and the stop at the entry (from the minute after the first target's minute). The candles of the page
// hold no open price: a minute that lies wholly beyond the entry (a gap) is filled at its price nearest to the entry
function clockOut(P: PX, t: PTrade, end: number): QOut {
  for (let m = t.t1m! + 1; m < end && m - P.pb < P.c.length; m++) {
    const i = m - P.pb; if (i < 0 || Number.isNaN(P.c[i])) continue;
    if (t.dir === 1 ? P.l[i] <= t.e : P.h[i] >= t.e) return { m, px: t.dir === 1 ? Math.min(t.e, P.h[i]) : Math.max(t.e, P.l[i]), why: "entry" };
  }
  // still held now: at the last price, on the minute after it
  const last = P.pb + P.c.length; if (end > last && end > Date.now() / 60000) return { m: Math.max(last, t.t1m! + 1), px: lastPx(P, end), why: "open" };
  return { m: end, px: lastPx(P, end), why: "time" };
}

// the four signs of a running day at the close of the first target's minute
type D1 = Record<string, [number, number, number, number]> | undefined;
export type BoOpen = { t: number; x: number | null; s: number };
// the taken Golden Breakouts (the server's list of taken Golden Grid trades gives their point)
export const boOpens = (data: GoldenData) => (data.bo?.length ? boRows(data.bo, data.gb ?? data.gt ?? [], data.bk ?? null) : []).filter((b) => b.taken).map((b) => ({ t: b.t, x: b.x, s: b.s }));
const dayFirst = new WeakMap<PX, Map<string, { o: number; from: number; h: number; l: number }>>();
function dayStat(P: PX, day: string) {
  let mp = dayFirst.get(P); if (!mp) { mp = new Map(); dayFirst.set(P, mp); }
  const c = mp.get(day); if (c) return c;
  const a = tradingDayStart(day) / 60000 - P.pb, b = tradingDayEnd(day) / 60000 - P.pb; let o = NaN, h = -Infinity, l = Infinity;
  for (let i = Math.max(0, a); i < b && i < P.c.length; i++) { if (Number.isNaN(P.c[i])) continue; if (Number.isNaN(o)) o = P.c[i]; if (P.h[i] > h) h = P.h[i]; if (P.l[i] < l) l = P.l[i]; }
  const r = { o, from: a, h, l }; mp.set(day, r); return r;
}
export function runMarks(P: PX, t: PTrade, d1: D1, four: FourData | null | undefined, bo: BoOpen[]) {
  const day = tradingDayOf(t.t1m! * 60000), c = lastPx(P, t.t1m! + 1), ks = Object.keys(d1 ?? {}).filter((k) => k < day).sort(), l20 = ks.slice(-20), y = ks.length ? d1![ks[ks.length - 1]] : null;
  const range = l20.length ? l20.reduce((a, k) => a + d1![k][1] - d1![k][2], 0) / l20.length : NaN;
  const D = dayStat(P, day), first = four?.days?.[day]?.o ?? D.o; let h = -Infinity, l = Infinity;
  for (let i = Math.max(0, D.from); i <= t.t1m! - P.pb; i++) if (!Number.isNaN(P.c[i])) { if (P.h[i] > h) h = P.h[i]; if (P.l[i] < l) l = P.l[i]; }
  return { marks: [y != null && (t.dir === 1 ? c > y[1] : c < y[2]), (c - first) * t.dir >= 0.4 * range, bo.some((b) => b.s === t.dir && b.t / 60 <= t.t1m! && (b.x == null || b.x / 60 > t.t1m!)), h - l >= range], y, first, range, c };
}

// tops = the highest day result of every trading day worked out; now = the newest day: its Day guard has fired (off), and whether a
// quarter would be kept if a first target were reached in the next minute (keep)
export type QNow = { day: string; off: boolean; plus: boolean; keep: boolean };
export type QRun = { tops?: Record<string, number>; now?: QNow; form: QForm; Q: Quarter[]; notKept: { plus: number; guard: number }; guards: { day: string; m: number; px: number; top: number; topM: number; usual: number; now: number; n: number; lots: number }[] };
// the quarters of a page's closed trades at the lots used. elig = the trades that can keep one (Golden Harvest: only its Golden
// Grid part); the day in plus and the Day guard read every trade of the page
// formAt = the form of the trading day of the first target (null = none kept), in place of the same form for every day; tops = the
// tops of the closed trading days, when they are known already (the demo feed holds only the rows of the last days).
// A trade still open (run) has no result yet: it counts with its open profit until the last price.
export function quarterRun(T0: STrade[], four: FourData | null | undefined, d1: D1, bo: BoOpen[], form: QForm, elig: (t: PTrade) => boolean = () => true, opt: { formAt?: (day: string) => QForm | null; tops?: Record<string, number> } = {}): QRun | null {
  const P = minutePx(four), T1 = form.noBo ? T0.filter((t) => t.play !== 4) : T0; if (!P || !T1.length) return null;
  const T = T1.some((t) => t.run) ? T1.map((t) => (t.run ? { ...t, x: Infinity } : t)) : T1;
  const formOn = (m: number) => (opt.formAt ? opt.formAt(tradingDayOf(m * 60000)) : form);
  const out: QRun = { form, Q: [], notKept: { plus: 0, guard: 0 }, guards: [] };
  const C = T.filter((t) => canKeep(t) && elig(t)).sort((a, b) => a.t1m! - b.t1m! || a.s0 - b.s0);
  const mk = (t: STrade, o: QOut, marks?: boolean[]): Quarter => { const q = qLotOf(t.lotS, t.bk!); return { ...o, key: t.key, s0: t.s0, play: t.play, dir: t.dir, e: t.e, t1m: t.t1m!, t1p: t.t1p!, bk: t.bk!, lot: t.lotS, q, add: 100 * q * (o.px - t.t1p!) * t.dir, day: tradingDayOf(o.m * 60000), ...(marks ? { marks } : {}) }; };
  const plan = (t: STrade, form: QForm): Quarter | null => {
    const end = qEnd(t.t1m!, form.clock); if (end == null) return null;
    if (form.clock === "run") { const { marks, c } = runMarks(P, t, d1, four, bo); if (marks.filter(Boolean).length < 2) return mk(t, { m: t.t1m!, px: c, why: "not running" }, marks); return mk(t, clockOut(P, t, end), marks); }
    return mk(t, clockOut(P, t, end));
  };
  // the day in plus: results after cost, whole trades, closed earlier in the same trading day
  const byX = [...T].sort((a, b) => a.x - b.x);
  const inPlus = (m: number) => { const a = tradingDayStart(tradingDayOf(m * 60000)) / 60000; let s = 0; for (const t of byX) { if (t.x >= m) break; if (t.x >= a) s += t.v; } return s >= 0; };
  if (!opt.formAt && !form.h) { for (const t of C) { if (form.g && !inPlus(t.t1m!)) { out.notKept.plus++; continue; } const q = plan(t, form); if (q) out.Q.push(q); } return out; }

  // with the Day guard: minute by minute, the page's trades and its quarters together
  const at = <X,>(xs: X[], k: (x: X) => number) => { const m = new Map<number, X[]>(); for (const x of xs) { const a = m.get(k(x)); if (a) a.push(x); else m.set(k(x), [x]); } return m; };
  const add = at(T, (t) => t.s0), rem = at(T, (t) => t.x), part = at(T.filter((t) => t.p), (t) => t.p!.m), tgt = at(C, (t) => t.t1m!);
  let m0 = Infinity, m1 = -Infinity; const mEnd = P.pb + P.c.length; for (const t of T) { if (t.s0 < m0) m0 = t.s0; const x = t.run ? mEnd : t.x; if (x > m1) m1 = x; }
  if (opt.formAt) m1 = Math.max(m1, mEnd) - 360;   // to the minute now
  m0 = tradingDayStart(tradingDayOf(m0 * 60000)) / 60000;
  // K = closed money, A x price - B = the open profit
  let K = 0, A = 0, B = 0, px = lastPx(P, m0 + 1), dEnd = -Infinity, day = "", base = 0, top = 0, topM = 0, usual = NaN, off = false, traded = false; const tops: number[] = [], topBy: Record<string, number> = {}, known = opt.tops ? { ...opt.tops } : null, lastKnown = known ? Object.keys(known).sort().at(-1) ?? "" : "";
  let open: Quarter[] = [];
  const pos = (t: { dir: number; e: number }, l: number) => { A += t.dir * l * 100; B += t.dir * l * 100 * t.e; };
  const closeQ = (q: Quarter) => { K += (q.px - q.e) * q.dir * q.q * 100; pos(q, -q.q); };
  for (let m = m0; m <= m1 + 360; m++) {
    if (m * 60000 >= dEnd) {
      if (day && traded) { tops.push(top); topBy[day] = top; if (known && day > lastKnown) known[day] = top; }
      day = tradingDayOf(m * 60000); dEnd = tradingDayEnd(day); base = K + A * px - B; top = 0; topM = m; off = false; traded = false;
      const l = known ? Object.keys(known).filter((d) => d < day).sort().slice(-20).map((d) => known[d]) : tops.slice(-20); usual = l.length >= 5 ? l.reduce((a, b) => a + b, 0) / l.length : NaN;
    }
    for (const t of add.get(m) ?? []) if (t.x > t.s0) { pos(t, t.lotS); K -= COST * t.lotS; }
    for (const t of part.get(m) ?? []) { const l = t.p!.f * t.lotS; K += (t.p!.px - t.e) * t.dir * l * 100; pos(t, -l); }
    for (const t of rem.get(m) ?? []) { const pt = t.p ? (t.p.px - t.e) * t.dir * t.p.f * t.lotS * 100 : 0; if (t.x > t.s0) { K += t.v + COST * t.lotS - pt; pos(t, -(t.p ? 1 - t.p.f : 1) * t.lotS); } else K += t.v; }
    if (open.length) open = open.filter((q) => { if (q.m > m) return true; closeQ(q); out.Q.push(q); return false; });
    const F = formOn(m);
    for (const t of tgt.get(m) ?? []) {
      if (!F) continue;
      if (off) { out.notKept.guard++; continue; }
      if (F.g && !inPlus(m)) { out.notKept.plus++; continue; }
      const q = plan(t, F); if (!q) continue;
      // taken back from the part banked at the first target
      K -= (q.t1p - q.e) * q.dir * q.q * 100; pos(q, q.q); open.push(q);
    }
    const i = m - P.pb, c = i >= 0 && i < P.c.length ? P.c[i] : NaN; if (Number.isNaN(c)) continue;
    px = c; traded = true;
    const v = K + A * c - B - base; if (v > top) { top = v; topM = m; }
    if (F?.h && !off && Number.isFinite(usual) && top > 0 && top >= 2 * usual && v <= (2 / 3) * top) {
      off = true; const L = open; open = [];
      out.guards.push({ day, m, px: c, top, topM, usual, now: v, n: L.length, lots: L.reduce((a, q) => a + q.q, 0) });
      for (const q of L) { const g = { ...q, m, px: c, why: "guard" as const, add: 100 * q.q * (c - q.t1p) * q.dir, day }; closeQ(g); out.Q.push(g); }
    }
  }
  for (const q of open) out.Q.push(q);
  if (opt.formAt) {
    const F = formOn(mEnd), nowDay = tradingDayOf(mEnd * 60000), o = off && day === nowDay, plus = inPlus(mEnd);
    out.now = { day: nowDay, off: o, plus, keep: !!F && !o && (!F.g || plus) && qEnd(mEnd, F.clock) != null }; out.tops = topBy;
  }
  return out;
}

// ---- the quarter on a row of the page (engine.ts, Row.q): m / px = the minute and price it leaves at (why "open": still held, px =
// the last price), t1 / t1p = the first target, bk = the part banked there
export type QTag = { m: number; px: number; t1: number; t1p: number; bk: number; why: QOut["why"]; day: string };
export const qTagOf = (q: Quarter): QTag => ({ m: q.m, px: q.px, t1: q.t1m, t1p: q.t1p, bk: q.bk, why: q.why, day: q.day });
// the quarter's money at a trade's lot. The $17 a lot are charged once; the quarter carries the share of its own lot:
//   l = its lot, rest = what the rest of the trade's result changes by (the quarter's part of the first target and its cost taken out),
//   made = the quarter's own result from the entry, after its cost (null while it is held)
export function qAt(q: Pick<QTag, "px" | "t1p" | "bk" | "why">, e: number, dir: number, lot: number, cost = COST) {
  const l = qLotOf(lot, q.bk);
  return { l, rest: cost * l - 100 * l * (q.t1p - e) * dir, made: q.why === "open" ? null : 100 * l * (q.px - e) * dir - cost * l };
}
// what the quarter changes in a trade's booked result (nothing of its own while it is held)
export const qAdd = (q: QTag, e: number, dir: number, lot: number, cost = COST) => { const x = qAt(q, e, dir, lot, cost); return x.rest + (x.made ?? 0); };

// the quarters set on the plan's trades, for an account line at its own lots (which quarters, and when they leave, follow the page)
export function withQ(P: PTrade[], r: QRun | null): PTrade[] {
  if (!r) return P;
  const m = new Map(r.Q.map((q) => [q.key + "|" + q.s0, q]));
  return P.map((t) => { const q = m.get(t.key + "|" + t.s0); return q ? { ...t, t1p: q.t1p, bk: q.bk, qo: { m: q.m, px: q.px, t1: q.t1m } } : t; });
}
// at a lot: what the quarter made from the entry after its cost (its money on the day it closes) and what it changes in the trade's
// result (open = still held: nothing of its own booked yet)
export function qMoney(t: PTrade, lot: number): { made: number; add: number } {
  if (!t.qo || t.t1p == null || t.bk == null) return { made: 0, add: 0 };
  const x = qAt({ px: t.qo.px, t1p: t.t1p, bk: t.bk, why: t.qo.open ? "open" : "time" }, t.e, t.dir, lot); return { made: x.made ?? 0, add: x.rest + (x.made ?? 0) };
}
// a trade's result by trading day: its own on the day of its entry, its quarter's on the day the quarter closes
export function dayMoney(t: STrade): [string, number][] {
  // 2 Jan 2027: what the extra time of a kept trade made counts on the day it left (one-more-day.ts)
  if (t.kp) { const k = kpMoney(t, t.lotS), o = dayMoney({ ...t, kp: undefined, v: t.v - k }); return k ? [...o, [tradingDayOf(t.kp.m * 60000), k]] : o; }
  const q = t.qo ? qMoney(t, t.lotS).made : 0, d = t.qo ? tradingDayOf(t.qo.m * 60000) : t.day;
  return !q || d === t.day ? [[t.day, t.v]] : [[t.day, t.v - q], [d, q]];
}
// a trade with a quarter as two, for the equity curve: the rest (closed as now) and the quarter (v = the whole result, quarter included)
// (the two parts carry no quarter any more, so a list can go through here twice)
export function splitQ(T: STrade[]): STrade[] {
  if (!T.some((t) => t.qo || t.kp)) return T;
  const out: STrade[] = [];
  for (const t0 of T) {
    let t = t0; if (t.kp) { out.push(keptPart(t)); t = { ...t, kp: undefined, v: t.v - kpMoney(t, t.lotS) }; }
    if (!t.qo || t.t1p == null || t.bk == null || t.qo.m <= t.qo.t1) { out.push(t.qo ? { ...t, qo: undefined } : t); continue; }
    const q = qLotOf(t.lotS, t.bk), l = t.lotS - q, made = qMoney(t, t.lotS).made, R: STrade = { ...t, qo: undefined, lotS: l, v: t.v - made };
    if (t.p) R.p = { ...t.p, f: l > 1e-9 ? (t.p.f * t.lotS - q) / l : 0 };
    out.push(R, { ...t, qo: undefined, p: undefined, ft: undefined, nq: t.qo.t1, lotS: q, x: t.qo.m, v: made });
  }
  return out;
}
// with and without: the total, losing days, worst day, and the weeks (by the week of the entry); a quarter's money is on the day it closes
export type QSum = { k: string; label: string; n: number; add: number; total: number; losing: number; worst: { day: string; usd: number } | null; weeks: { week: string; n: number; add: number }[]; days: Map<string, number>; stopped: number; entry: number };
export function quarterSum(T: STrade[], r: QRun | null): QSum {
  const days = new Map<string, number>(), wk = new Map<string, { n: number; add: number }>(), put = (d: string, v: number) => days.set(d, (days.get(d) ?? 0) + v);
  let total = 0; for (const t of T) { put(t.day, t.v); total += t.v; const w = tradingWeekOf(t.day); if (!wk.has(w)) wk.set(w, { n: 0, add: 0 }); }
  let add = 0; const stay = r ? r.Q.filter((q) => q.why !== "not running") : [];
  for (const q of r?.Q ?? []) {
    const bank = 100 * q.q * (q.t1p - q.e) * q.dir - COST * q.q; add += q.add; put(tradingDayOf(q.s0 * 60000), -bank); put(q.day, bank + q.add);
    const w = wk.get(tradingWeekOf(tradingDayOf(q.s0 * 60000)))!; w.add += q.add; if (q.why !== "not running") w.n++;
  }
  const lo = [...days].sort((a, b) => a[1] - b[1])[0];
  return { k: r?.form.k ?? "off", label: r?.form.label ?? "Off (no quarter)", n: stay.length, add, total: total + add, losing: [...days.values()].filter((v) => v < 0).length, worst: lo && lo[1] < 0 ? { day: lo[0], usd: lo[1] } : null,
    weeks: [...wk].sort((a, b) => a[0].localeCompare(b[0])).map(([week, w]) => ({ week, ...w })), days, stopped: stay.filter((q) => q.why === "guard").length, entry: stay.filter((q) => q.why === "entry").length };
}

// one page: every form with and without, at the page's lots and on the Ladder line (total, losing days, worst day, and the deepest
// fall from the highest equity to the lowest after it, open trades marked every minute)
export type QLine = { total: number; losing: number; worst: { day: string; usd: number } | null; fall: { usd: number; t: string; from: string } };
export type QCard = { k: string; sum: QSum; run: QRun | null; line: QLine | null };
export type QIn = { P: PTrade[]; T: STrade[]; line: (P: PTrade[]) => { profit: number; losingDays: number; worstDay: { day: string; usd: number } | null; eq: { peak: { usd: number; t: string; from: string } } } | null; elig?: (t: PTrade) => boolean };
// one form (null = off, as today)
export function quarterCard(x: QIn, four: FourData | null | undefined, d1: D1, bo: BoOpen[], form: QForm | null): QCard {
  const r = form ? quarterRun(withT1(x.T, four), four, d1, bo, form, x.elig) : null, a = !form || r ? x.line(withQ(x.P, r)) : null;
  return { k: form?.k ?? "off", sum: quarterSum(x.T, r), run: r, line: a && { total: a.profit, losing: a.losingDays, worst: a.worstDay, fall: a.eq.peak } };
}
export const Q_FROM = "2026-10-26";
export const qInPeriod = <X extends { s0: number }>(T: X[]) => { const a = tradingDayStart(Q_FROM) / 60000; return T.filter((t) => t.s0 >= a); };
// the connector's answer: every form with and without, by week and by trading day; entry = the quarters of the trades entered in that hour or minute (UTC)
export function quarterJson(x: QIn, four: FourData | null | undefined, d1: D1, bo: BoOpen[], forms: QForm[], entry = "", sw = "off") {
  const m2 = (v: number) => Math.round(v * 100) / 100, iso = (m: number) => new Date(m * 60000).toISOString(), wd = (w: { day: string; usd: number } | null) => (w ? { day: w.day, usd: m2(w.usd) } : null);
  const C = [quarterCard(x, four, d1, bo, null), ...forms.map((f) => quarterCard(x, four, d1, bo, f))], days = [...new Set(C.flatMap((c) => [...c.sum.days.keys()]))].sort();
  return { note: "28 Dec note, parts 2 and 3: hold a quarter, every form worked out beside the page without a quarter. Closed trades since 26 Oct at the page's lots, after cost; a quarter's money is on the trading day it closes, the weeks are the weeks of the entry; a quarter still held is at the last price. The minute candles hold no open price: a gap over the entry is filled at that minute's price nearest to the entry. Not in it: what a quarter would change in the Side stop",
    switch: sw, forms: C.map((c) => ({ form: c.k, label: c.sum.label, quarters: c.sum.n, adds: m2(c.sum.add), total: m2(c.sum.total), losing_days: c.sum.losing, worst_day: wd(c.sum.worst), left_at_the_entry: c.sum.entry, closed_by_day_guard: c.sum.stopped,
      ...(c.run ? { not_kept_day_not_in_plus: c.run.notKept.plus, not_kept_after_day_guard: c.run.notKept.guard } : {}),
      ladder: c.line ? { total: m2(c.line.total), losing_days: c.line.losing, worst_day: wd(c.line.worst), deepest_fall_with_open_trades: { usd: m2(c.line.fall.usd), from_utc: c.line.fall.from, utc: c.line.fall.t } } : null,
      adds_by_week: c.run ? c.sum.weeks.map((w) => ({ week_of: w.week, quarters: w.n, adds: m2(w.add) })) : null,
      day_guard: c.run?.guards.map((g) => ({ day: g.day, utc: iso(g.m), price: g.px, top: m2(g.top), top_utc: iso(g.topM), usual_top: m2(g.usual), day_result: m2(g.now), quarters: g.n, lots: m2(g.lots) })) ?? null })),
    by_day: days.map((d) => ({ trading_day: d, ...Object.fromEntries(C.map((c) => [c.k, m2(c.sum.days.get(d) ?? 0)])) })),
    ...(entry ? { quarters_of_entry: C.flatMap((c) => (c.run?.Q ?? []).filter((q) => iso(q.s0).startsWith(entry)).map((q) => ({ form: c.k, key: q.key, play: ["Bounce", "Break", "Rebound", "Reclaim"][q.play], entry_utc: iso(q.s0), side: q.dir === 1 ? "buy" : "sell", entry: q.e, lot: q.lot, quarter_lot: q.q, first_target: q.t1p, target_utc: iso(q.t1m), out_utc: iso(q.m), out_price: q.px, out_by: q.why, adds: m2(q.add), adds_one_lot: m2(25 * (q.px - q.t1p) * q.dir), ...(q.marks ? { running_signs: q.marks } : {}) }))) } : {}) };
}
