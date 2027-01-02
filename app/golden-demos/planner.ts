// 17 Dec: the account planner ("Plan your account") for Golden Gate (Golden Grid), Golden Signals and Golden Harvest.
// Each strategy gives a list of closed trades (entry / exit minute, entry price, side, its own lot, the Golden Map result of one
// lot after the $17 cost). A size m multiplies the lots; the equity is followed minute by minute for the three drawdowns.
import { COST, num, rowMapExitMs, usedOf, type Row } from "./engine";
import { lotDown, minutePx, type FourData } from "./four";
import { kpMoney, openTo, type Kept } from "./one-more-day";
import { heldLots, lotSaid, type LotCards, type LotSaid } from "./lot-cards";
import { dayMoney, qMoney, splitQ } from "./quarter";
import type { RoomMark, RoomSaid } from "./room";
import { stopOf } from "./stop-of";
import { tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";

// the settings ("settings, so they can be changed later")
export const PLAN = {
  from: "2026-10-26",          // the whole record the size is worked out on
  minAccount: 10000,           // account at least
  minLot: 0.1,                 // Golden Gate / Golden Signals: lot a trade (average lot x m) at least
  harvestBase: 0.05,           // Golden Harvest: its own lot plan (m >= 1)
  capX: 3,                     // compounding: no trade above 3 x its starting lot
  riskPct: 3,                  // Golden Harvest: 3 % of the balance at most at the stop of a trade (a lot cut)
  pcts: [5, 10, 15, 20],       // the "Compare sizes" rows
};

// rs = the distance from entry to the stop the Open now card's Risk at stops uses (stop-of.ts; null = no stop), t1m = the minute
// the first target was reached (the account cards' 7% limit counts an open trade until then)
export type PTrade = { key: string; play: number; s0: number; x: number; e: number; dir: number; lot: number; v1: number; stopD: number | null; day: string; p?: { m: number; f: number; px: number };
  rs?: number | null; t1m?: number;
  run?: boolean;   // still open now (x = the minute now): counts in the side limit of every later trade (28 Dec)
  // 28 Dec note, part 2: the first target's price and the part banked there (Strike 1, Guard 0.3, else half), for the quarter
  t1p?: number; bk?: number;
  // the quarter held on (paper, quarter.ts): the minute and the price it leaves at, t1 = the first target's minute
  qo?: { m: number; px: number; t1: number; open?: boolean };
  // 28 Dec setup: the plan lot the 7% side limit reads when it differs from lot (Golden Grid: without the Afternoon lots)
  lc?: number;
  // 2 Jan 2027: what the four lot cards of Golden Harvest read at the entry (lot-cards.ts); their factors are not in lot / lc, and the 7% side limit does not read them
  lk?: LotCards;
  // 2 Jan 2027: the factor of the lot card "Fourth day" (fourth-day.ts), not in lot / lc; the limits read the lot with it
  fd?: number;
  // 2 Jan 2027: the extra time of a trade kept over 16:45 New York (one-more-day.ts); nc = such a part as a trade of its own: no second cost
  kp?: Kept; nc?: boolean;
  // 2 Jan 2027, for the Room rule (room.ts): rm = the trade is sized with it; ft = the part out at its first target, also of an open trade; tr = a Golden
  // Breakout's trailing distance; nq = a quarter held from that minute on (its stop at the entry)
  // bc (file 5) = the most the page lot of a Bounce may be on the Ladder line; lad = these marks count on the Ladder line only (Golden Grid), qo0 = the
  // quarter's own way out when a kept trade took it over
  rm?: RoomMark; bc?: number; lad?: boolean; qo0?: PTrade["qo"]; ft?: { m: number; f: number; px: number }; tr?: number; nq?: number };
const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };

// a closed trade of a row at its lot: Golden Map exit (time and one-lot result after cost), a part out at the first target when
// its Golden Map exit is Run / Split (half) or Guard (30 %), the stop distance (M5-close stops of Rebound / Reclaim at $10)
// (v1 = without the quarter: map0 of a row that keeps one; the quarter itself goes along as qo)
export function ptOf(r: Row, lot: number, v1 = r.map == null ? null : (r.map0 ?? r.map) - COST): PTrade | null {
  const e = num(r.entry); if (!r.rl || r.rl.pl == null || v1 == null || e == null) return null;
  const s0 = Math.floor(Date.parse(r.rl.t0) / 60000); if (!Number.isFinite(s0)) return null;
  const x = Math.max(s0, Math.floor(rowMapExitMs(r) / 60000)), dir = r.side.toLowerCase() === "buy" ? 1 : -1;
  const t1 = r.xp?.t1, u = r.mx?.used ?? "Run", f = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0, pm = t1?.hit && t1.t && t1.px != null ? Math.floor(Date.parse(t1.t) / 60000) : NaN;
  const m5 = (r.play === 2 || r.play === 3) && (r.exit === "M5 close 100p stop" || r.exitSub.includes("Stop: 100p on M5 close (M1-M6)")), st = leadNum(r.stop);
  const u2 = usedOf(r), f2 = u2 === "Guard" ? 0.3 : u2 === "Run" || u2 === "Split" ? 0.5 : u2 === "Strike" ? 1 : 0;
  const so = stopOf(r), t1m = t1?.hit && t1.t ? Math.floor(Date.parse(t1.t) / 60000) : NaN;
  return { key: r.tk ?? r.key, play: r.play, s0, x, e, dir, lot, v1, stopD: r.es ?? (m5 ? 10 : st == null ? null : Math.abs(st - e)), day: tradingDayOf(s0 * 60000),
    ...(f2 && pm >= s0 && pm < x ? { ft: { m: pm, f: f2, px: t1!.px! } } : {}),
    ...(f && pm > s0 && pm < x ? { p: { m: pm, f, px: t1!.px! } } : {}), rs: so == null ? null : Math.abs(so - e), ...(Number.isFinite(t1m) ? { t1m } : {}),
    ...(t1?.px != null ? { t1p: t1.px, bk: u === "Strike" ? 1 : u === "Guard" ? 0.3 : 0.5 } : {}),
    ...(r.q ? { t1p: r.q.t1p, bk: r.q.bk, qo: { m: r.q.m, px: r.q.px, t1: r.q.t1, ...(r.q.why === "open" ? { open: true } : {}) } } : {}) };
}

// the trades at a size: lot = m x factor x own lot (factor = the compounding factor of the trade's day / week, capped at capX x the
// starting lot); harvest: rounded down to 0.01 and cut to the 3 % risk of the balance; a trade at 0 lots is not placed
export type Comp = "none" | "daily" | "weekly";
export type STrade = PTrade & { lotS: number; v: number; capped: boolean; cut: boolean; lotC?: number; ls?: LotSaid; fdWas?: number; rmS?: RoomSaid };   // fdWas = the lot without the Fourth day
export function sizeTrades(T: PTrade[], m: number, account: number, comp: Comp = "none", harvest = false, capX = PLAN.capX) {
  const ts = [...T].sort((a, b) => a.s0 - b.s0), out: STrade[] = [];
  const keyOf = (t: PTrade) => (comp === "weekly" ? tradingWeekOf(t.day) : t.day);
  const startOf = (k: string) => Math.floor(tradingDayStart(k) / 60000);
  let i = 0, capped = 0, cut = 0, skipped = 0, held: STrade[] = [];   // held = the trades still open (the guard of Golden Harvest's lot cards)
  while (i < ts.length) {
    const k = keyOf(ts[i]), s = startOf(k);
    // the balance at the start of the day / week: the account + every trade closed before it
    let bal = account; for (const o of out) if (o.x < s) bal += o.v;
    const fct = comp === "none" ? 1 : Math.max(0, bal / account);
    for (; i < ts.length && keyOf(ts[i]) === k; i++) {
      const t = ts[i]; held = held.filter((o) => openTo(o) > t.s0);
      const ls = t.lk ? lotSaid(t.lk, t.dir, bal, heldLots(held, t.dir, t.s0)) : undefined, base = m * t.lot * (ls?.all ?? 1) * (t.fd ?? 1); let l = base * fct, cp = false, ct = false;
      if (comp !== "none" && l > capX * base) { l = capX * base; cp = true; }
      if (harvest) {
        if (t.stopD != null && t.stopD > 0) { const mx = (PLAN.riskPct / 100) * (comp === "none" ? account : bal) / (t.stopD * 100); if (l > mx) { l = mx; ct = true; } }
        l = lotDown(l);
        if (l <= 0) { skipped++; continue; }
      }
      if (cp) capped++; if (ct) cut++;
      const st: STrade = { ...t, lotS: l, v: t.v1 * l + (t.qo ? qMoney(t, l).add : 0) + kpMoney(t, l), capped: cp, cut: ct, ...(ls ? { ls } : {}), ...(t.fd != null && t.fd !== 1 ? { fdWas: harvest ? Math.max(l, lotDown(Math.min(l / t.fd, t.stopD != null && t.stopD > 0 ? (PLAN.riskPct / 100) * (comp === "none" ? account : bal) / (t.stopD * 100) : Infinity))) : l / t.fd } : {}) }; out.push(st); held.push(st);
    }
  }
  return { T: out, capped, cut, skipped };
}

// the equity minute by minute: closed balance + the open trades at each 1-minute close (and at the worst price inside the minute:
// low for a buy, high for a sell). A trade is open from its entry minute to the minute before its exit; open value
// (price - entry) x lot x 100 - $17 x lot; its part out at the first target goes to the closed balance at that minute.
// closed = the closed balance's fall from its high; below = the deepest equity under the highest closed balance so far; peak =
// equity's fall from its own high (open profit counted at the high). hi = the high it fell from (for the % of the balance then).
export type EqDD = { usd: number; t: string; from: string; hi: number };
// acct (optional): the account stop check (17 Dec part 2): near10 = the closest the equity (worst price inside the minute)
// came to 90 % of the highest closed balance (below 0 = touched); lowest = the lowest equity (account + its fall)
// stop (optional, 18 Dec reply item 5): the account stop on equity (worst price inside the minute) at the higher of the floor
// and (1 - pct) x the highest closed balance; hit = the first minute it is reached (the figures here do not stop there)
// a trade that keeps a quarter counts as two: the rest and the quarter (quarter.ts)
export function equityOf(T0: STrade[], four: FourData | null | undefined, acct = 0, stop?: { floor: number; pct: number; hi?: number; at?: [number, number][] }) {   // at (2 Jan 2027, Room rule): the pct from a minute on, [minute, pct]
  const T = splitQ(T0);
  const PX = minutePx(four), z = (): EqDD => ({ usd: 0, t: "", from: "", hi: 0 });
  const out = { closed: z(), below: z(), belowIn: z(), peak: z(), peakIn: z(), mostLots: 0, mostLotsT: "", lowest: 0, lowestT: "", near10: { usd: Infinity, t: "", hi: 0 }, cHi: 0, priced: !!PX,
    // the deepest fall below the highest closed balance in % of that balance (acct + closed high), at the close and inside the minute
    belowPct: { pct: 0, usd: 0, t: "", hi: 0 }, belowInPct: { pct: 0, usd: 0, t: "", hi: 0 },
    stopNear: { usd: Infinity, t: "", line: 0 }, stopHit: "",
    // Golden Dashboard: the lowest equity of each trading day (closed + open marked at the minute low; the closed balance without a price)
    dayLow: new Map<string, number>() };
  if (!T.length) return out;
  const add = new Map<number, STrade[]>(), rem = new Map<number, STrade[]>(), part = new Map<number, STrade[]>();
  const put = (mp: Map<number, STrade[]>, k: number, t: STrade) => { const a = mp.get(k); if (a) a.push(t); else mp.set(k, [t]); };
  let m0 = Infinity, m1 = -Infinity;
  for (const t of T) { put(add, t.s0, t); put(rem, t.x, t); if (t.p) put(part, t.p.m, t); if (t.s0 < m0) m0 = t.s0; if (t.x > m1) m1 = t.x; }
  let C = 0, cHi = 0, cHiT = m0, eHi = 0, eHiT = m0, aB = 0, aS = 0, B = 0, lots = 0, low = 0;
  const iso = (m: number) => new Date(m * 60000).toISOString();
  const cst = (t: STrade) => (t.nc ? 0 : COST * t.lotS);
  const sub = (t: STrade, q: number, cost: number) => { if (t.dir === 1) aB -= q * 100; else aS -= q * 100; B -= t.e * t.dir * q * 100 + cost; lots -= q; };
  let dEnd = -Infinity, dCur = "", sk = 0, sp = stop?.pct ?? 0;
  const lowAt = (v: number) => { const x = out.dayLow.get(dCur); if (x == null || v < x) out.dayLow.set(dCur, v); };
  for (let m = m0; m <= m1; m++) {
    if (m * 60000 >= dEnd) { dCur = tradingDayOf(m * 60000); dEnd = tradingDayStart(dCur) + 86400000; }
    const pt = part.get(m); if (pt) for (const t of pt) { const q = t.p!.f * t.lotS; C += (t.p!.px - t.e) * t.dir * q * 100; sub(t, q, 0); }
    const r = rem.get(m); if (r) for (const t of r) {
      C += t.v - (t.p ? (t.p.px - t.e) * t.dir * t.p.f * t.lotS * 100 : 0);
      if (t.x > t.s0) sub(t, t.p ? (1 - t.p.f) * t.lotS : t.lotS, cst(t));
    }
    if (C > cHi) { cHi = C; cHiT = m; }
    if (C - cHi < out.closed.usd) out.closed = { usd: C - cHi, t: iso(m), from: iso(cHiT), hi: cHi };
    const a = add.get(m); if (a) for (const t of a) if (t.x > t.s0) { if (t.dir === 1) aB += t.lotS * 100; else aS += t.lotS * 100; B += t.e * t.dir * t.lotS * 100 + cst(t); lots += t.lotS; }
    if (lots > out.mostLots + 1e-9) { out.mostLots = lots; out.mostLotsT = iso(m); }
    const i = PX ? m - PX.pb : -1, c = PX && i >= 0 && i < PX.c.length ? PX.c[i] : NaN;
    if (Number.isNaN(c)) { if (C > eHi) { eHi = C; eHiT = m; } lowAt(C); continue; }
    const E = (aB - aS) * c - B + C, Ew = aB * PX!.l[i] - aS * PX!.h[i] - B + C;
    lowAt(Ew);
    if (E > eHi) { eHi = E; eHiT = m; }
    if (E - cHi < out.below.usd) out.below = { usd: E - cHi, t: iso(m), from: iso(cHiT), hi: cHi };
    if (Ew - cHi < out.belowIn.usd) out.belowIn = { usd: Ew - cHi, t: iso(m), from: iso(cHiT), hi: cHi };
    if (E - eHi < out.peak.usd) out.peak = { usd: E - eHi, t: iso(m), from: iso(eHiT), hi: eHi };
    if (Ew - eHi < out.peakIn.usd) out.peakIn = { usd: Ew - eHi, t: iso(m), from: iso(eHiT), hi: eHi };
    if (Ew < low) { low = Ew; out.lowestT = iso(m); }
    const n10 = acct + Ew - 0.9 * (acct + cHi); if (n10 < out.near10.usd) out.near10 = { usd: n10, t: iso(m), hi: acct + cHi };
    if (acct > 0) {
      const p = (E - cHi) / (acct + cHi), pIn = (Ew - cHi) / (acct + cHi);
      if (p < out.belowPct.pct) out.belowPct = { pct: p, usd: E - cHi, t: iso(m), hi: acct + cHi };
      if (pIn < out.belowInPct.pct) out.belowInPct = { pct: pIn, usd: Ew - cHi, t: iso(m), hi: acct + cHi };
      if (stop) { if (stop.at) for (; sk < stop.at.length && stop.at[sk][0] <= m; sk++) sp = stop.at[sk][1];
        const line = Math.max(stop.floor, (1 - sp) * Math.max(acct + cHi, stop.hi ?? 0)), gap = acct + Ew - line;
        if (gap < out.stopNear.usd) out.stopNear = { usd: gap, t: iso(m), line };
        if (gap <= 0 && !out.stopHit) out.stopHit = iso(m); }
    }
  }
  out.lowest = low; out.cHi = cHi;
  return out;
}

// the figures of sized trades: profit, lots, the days (by entry, trading day), and the equity drawdowns
export function planStats(S: ReturnType<typeof sizeTrades>, four: FourData | null | undefined, account: number) {
  const T = S.T, profit = T.reduce((a, t) => a + t.v, 0), lots = T.reduce((a, t) => a + t.lotS, 0);
  const day = new Map<string, number>(); for (const t of T) for (const [d, v] of dayMoney(t)) day.set(d, (day.get(d) ?? 0) + v);
  const ds = [...day.entries()].sort((a, b) => a[1] - b[1]);
  // the balance at the start of the worst day (for its % with compounding)
  const wd = ds.length && ds[0][1] < 0 ? { day: ds[0][0], usd: ds[0][1] } : null;
  const wdBal = wd ? account + T.filter((t) => t.x < Math.floor(tradingDayStart(wd.day) / 60000)).reduce((a, t) => a + t.v, 0) : account;
  const eq = equityOf(T, four, account);
  return { n: T.length, profit, lots, avgLot: T.length ? lots / T.length : 0, fees: lots * COST, worstDay: wd, worstDayBal: wdBal, losingDays: ds.filter((x) => x[1] < 0).length, days: ds.length, eq,
    end: account + profit, capped: S.capped, cut: S.cut, skipped: S.skipped };
}
export type Basis = "peak" | "below" | "closed";
export const BASIS_LABEL: Record<Basis, string> = { peak: "Equity peak to low", below: "Below best balance", closed: "Closed" };
export const ddOf = (st: ReturnType<typeof planStats>, b: Basis) => st.eq[b];

// Golden Harvest's own lot plan (the Harvest demo): every Golden Grid trade at the base lot 0.05 (a Reclaim x its zone-size lot,
// min(3, 5.42 / stop distance)); a trade that is also a signal once at its signal lot (Top 0.5 / Core 0.2 / Wide 0.1) and a test
// trade at 0.1 (x the zone-size lot); signal and test trades that are not Golden Grid trades are added; no trade twice. 22 Dec
// item 16: Core 0.2 only 05:00-08:59 PKT, else (and Wide) the base 0.05 x1.3 aligned
export const HV_LOTS = { gate: 0.05, top: 0.5, core: 0.2, wide: 0.1, test: 0.1 };
// 22 Dec item 16: a signal's Harvest lot - Top keeps its lot; Core (not Top) 0.2 only when entered 05:00-08:59 PKT (00:00-03:59
// UTC), else the base 0.05 (x1.3 when aligned); Wide (not Core) the base 0.05 (x1.3 when aligned); rounded down to 0.01
// raw (24 Dec new Harvest lot plan, item 5): not rounded here - the factors are multiplied and rounded down once (sizeTrades)
export function hvSigLot(r: Row, tier: "Top" | "Core" | "Wide", raw = false) {
  if (tier === "Top") return HV_LOTS.top;
  const um = Math.floor(Date.parse(r.rl?.t0 ?? "") / 60000) % 1440;
  if (tier === "Core" && um >= 0 && um < 240) return HV_LOTS.core;
  const l = HV_LOTS.gate * (r.f4?.aligned ? 1.3 : 1);
  return raw ? l : Math.floor(l * 100 + 1e-9) / 100;
}
// 22 Dec item 15: a test trade's Harvest lot - the Reclaim M5-M6 list 0.2, the other tests 0.1 x the zone-size lot
export const hvTestLot = (test: string | undefined, zl: number) => (test === "Reclaim M5-M6" ? 0.2 : HV_LOTS.test * zl);
// gateMul = the Golden Grid trade's lot factor (default: the Reclaim zone-size lot); the Harvest page passes its lot switches
// old (22 Dec item 18, the with / without figures): oldSig = the signal lots before item 16 (Core 0.2, Wide 0.1); oldTest = the
// Reclaim M5-M6 list at the old test lot (0.1 x the zone-size lot) instead of 0.2 (item 15)
export function harvestTrades(gate: Row[], sigs: { r: Row; tier: "Top" | "Core" | "Wide"; v1: number | null }[], tests: { r: Row; v1: number | null; test?: string }[], gateMul?: (r: Row) => number, old: { oldSig?: boolean; oldTest?: boolean } = {}) {
  const zl = (r: Row) => (r.play === 3 ? r.zl?.lot ?? r.rl?.k?.lot ?? 1 : 1), m = new Map<string, PTrade>();
  for (const r of gate) if (r.rl?.inR) { const t = ptOf(r, HV_LOTS.gate * (gateMul ? gateMul(r) : zl(r))); if (t) m.set(t.key, t); }
  for (const s of sigs) { const t = ptOf(s.r, old.oldSig ? (s.tier === "Top" ? HV_LOTS.top : s.tier === "Core" ? HV_LOTS.core : HV_LOTS.wide) : hvSigLot(s.r, s.tier), s.v1); if (t) m.set(t.key, t); }
  for (const s of tests) { const t = ptOf(s.r, old.oldTest ? HV_LOTS.test * zl(s.r) : hvTestLot(s.test, zl(s.r)), s.v1); if (t) m.set(t.key, t); }
  return [...m.values()];
}

// 18 Dec (D4): the equity drawdowns of the Golden Grid results themselves - the trades taken with the rules that have a
// Golden Map result, at the lot used (lot_final), after the $17 cost; open trades marked each minute (close and worst price
// inside the minute), the part out at the first target as in the planner
export function gridEquity(rows: Row[], lot: (r: Row) => number, four: FourData | null | undefined) {
  const T: PTrade[] = [];
  for (const r of rows) if (r.rl?.inR && r.rl.pl != null && r.map != null) { const t = ptOf(r, lot(r)); if (t) T.push(t); }
  const S = sizeTrades(T, 1, 0, "none").T, out = equityOf(S, four);
  // 18 Dec reply, item 2a: most lots open at once counts the trades still open too (from their entry to now, at their full
  // lot used, as the Open now card); the closed trades as in the equity (their part out at the first target leaves at that minute)
  const ev = new Map<number, number>(), at = (m: number, d: number) => ev.set(m, (ev.get(m) ?? 0) + d);
  for (const t of splitQ(S)) if (t.x > t.s0) { at(t.s0, t.lotS); if (t.p) { at(t.p.m, -t.p.f * t.lotS); at(t.x, -(1 - t.p.f) * t.lotS); } else at(t.x, -t.lotS); }
  for (const r of rows) if (r.rl?.inR && r.rl.pl == null) { const s0 = Math.floor(Date.parse(r.rl.t0) / 60000); if (Number.isFinite(s0)) at(s0, lot(r)); }
  let n = 0, best = 0, bestT = 0;
  for (const m of [...ev.keys()].sort((a, b) => a - b)) { n += ev.get(m)!; if (n > best + 1e-9) { best = n; bestT = m; } }
  if (best > 0) { out.mostLots = Math.round(best * 100) / 100; out.mostLotsT = new Date(bestT * 60000).toISOString(); }
  return out;
}
