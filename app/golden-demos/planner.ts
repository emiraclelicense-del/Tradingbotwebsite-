// Kaiser 17 Dec: the account planner ("Plan your account") for Golden Gate (Golden Grid), Golden Signals and Golden Harvest.
// Each strategy gives a list of closed trades (entry / exit minute, entry price, side, its own lot, the Golden Map result of one
// lot after the $17 cost). A size m multiplies the lots; the equity is followed minute by minute for the three drawdowns.
import { COST, num, rowMapExitMs, type Row } from "./engine";
import { lotDown, minutePx, type FourData } from "./four";
import { tradingDayOf, tradingDayStart, tradingWeekOf } from "../trading-day";

// the settings (Kaiser: "settings, so they can be changed later")
export const PLAN = {
  from: "2026-10-26",          // the whole record the size is worked out on
  minAccount: 10000,           // account at least
  minLot: 0.1,                 // Golden Gate / Golden Signals: lot a trade (average lot x m) at least
  harvestBase: 0.05,           // Golden Harvest: its own lot plan (m >= 1)
  capX: 3,                     // compounding: no trade above 3 x its starting lot
  riskPct: 3,                  // Golden Harvest: 3 % of the balance at most at the stop of a trade (a lot cut)
  pcts: [5, 10, 15, 20],       // the "Compare sizes" rows
};

export type PTrade = { key: string; play: number; s0: number; x: number; e: number; dir: number; lot: number; v1: number; stopD: number | null; day: string; p?: { m: number; f: number; px: number } };
const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };

// a closed trade of a row at its lot: Golden Map exit (time and one-lot result after cost), a part out at the first target when
// its Golden Map exit is Run / Split (half) or Guard (30 %), the stop distance (M5-close stops of Rebound / Reclaim at $10)
export function ptOf(r: Row, lot: number, v1 = r.map == null ? null : r.map - COST): PTrade | null {
  const e = num(r.entry); if (!r.rl || r.rl.pl == null || v1 == null || e == null) return null;
  const s0 = Math.floor(Date.parse(r.rl.t0) / 60000); if (!Number.isFinite(s0)) return null;
  const x = Math.max(s0, Math.floor(rowMapExitMs(r) / 60000)), dir = r.side.toLowerCase() === "buy" ? 1 : -1;
  const t1 = r.xp?.t1, u = r.mx?.used ?? "Run", f = u === "Guard" ? 0.3 : u === "Run" || u === "Split" ? 0.5 : 0, pm = t1?.hit && t1.t && t1.px != null ? Math.floor(Date.parse(t1.t) / 60000) : NaN;
  const m5 = (r.play === 2 || r.play === 3) && (r.exit === "M5 close 100p stop" || r.exitSub.includes("Stop: 100p on M5 close (M1-M6)")), st = leadNum(r.stop);
  return { key: r.tk ?? r.key, play: r.play, s0, x, e, dir, lot, v1, stopD: r.es ?? (m5 ? 10 : st == null ? null : Math.abs(st - e)), day: tradingDayOf(s0 * 60000),
    ...(f && pm > s0 && pm < x ? { p: { m: pm, f, px: t1!.px! } } : {}) };
}

// the trades at a size: lot = m x factor x own lot (factor = the compounding factor of the trade's day / week, capped at capX x the
// starting lot); harvest: rounded down to 0.01 and cut to the 3 % risk of the balance; a trade at 0 lots is not placed
export type Comp = "none" | "daily" | "weekly";
export type STrade = PTrade & { lotS: number; v: number; capped: boolean; cut: boolean };
export function sizeTrades(T: PTrade[], m: number, account: number, comp: Comp = "none", harvest = false, capX = PLAN.capX) {
  const ts = [...T].sort((a, b) => a.s0 - b.s0), out: STrade[] = [];
  const keyOf = (t: PTrade) => (comp === "weekly" ? tradingWeekOf(t.day) : t.day);
  const startOf = (k: string) => Math.floor(tradingDayStart(k) / 60000);
  let i = 0, capped = 0, cut = 0, skipped = 0;
  while (i < ts.length) {
    const k = keyOf(ts[i]), s = startOf(k);
    // the balance at the start of the day / week: the account + every trade closed before it
    let bal = account; for (const o of out) if (o.x < s) bal += o.v;
    const fct = comp === "none" ? 1 : Math.max(0, bal / account);
    for (; i < ts.length && keyOf(ts[i]) === k; i++) {
      const t = ts[i], base = m * t.lot; let l = base * fct, cp = false, ct = false;
      if (comp !== "none" && l > capX * base) { l = capX * base; cp = true; }
      if (harvest) {
        if (t.stopD != null && t.stopD > 0) { const mx = (PLAN.riskPct / 100) * (comp === "none" ? account : bal) / (t.stopD * 100); if (l > mx) { l = mx; ct = true; } }
        l = lotDown(l);
        if (l <= 0) { skipped++; continue; }
      }
      if (cp) capped++; if (ct) cut++;
      out.push({ ...t, lotS: l, v: t.v1 * l, capped: cp, cut: ct });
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
// acct (optional): the account stop check (Kaiser 17 Dec part 2): near10 = the closest the equity (worst price inside the minute)
// came to 90 % of the highest closed balance (below 0 = touched); lowest = the lowest equity (account + its fall)
// stop (optional, Kaiser 18 Dec reply item 5): the account stop on equity (worst price inside the minute) at the higher of the floor
// and (1 - pct) x the highest closed balance; hit = the first minute it is reached (the figures here do not stop there)
export function equityOf(T: STrade[], four: FourData | null | undefined, acct = 0, stop?: { floor: number; pct: number }) {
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
  const sub = (t: STrade, q: number, cost: number) => { if (t.dir === 1) aB -= q * 100; else aS -= q * 100; B -= t.e * t.dir * q * 100 + cost; lots -= q; };
  let dEnd = -Infinity, dCur = "";
  const lowAt = (v: number) => { const x = out.dayLow.get(dCur); if (x == null || v < x) out.dayLow.set(dCur, v); };
  for (let m = m0; m <= m1; m++) {
    if (m * 60000 >= dEnd) { dCur = tradingDayOf(m * 60000); dEnd = tradingDayStart(dCur) + 86400000; }
    const pt = part.get(m); if (pt) for (const t of pt) { const q = t.p!.f * t.lotS; C += (t.p!.px - t.e) * t.dir * q * 100; sub(t, q, 0); }
    const r = rem.get(m); if (r) for (const t of r) {
      C += t.v - (t.p ? (t.p.px - t.e) * t.dir * t.p.f * t.lotS * 100 : 0);
      if (t.x > t.s0) sub(t, t.p ? (1 - t.p.f) * t.lotS : t.lotS, COST * t.lotS);
    }
    if (C > cHi) { cHi = C; cHiT = m; }
    if (C - cHi < out.closed.usd) out.closed = { usd: C - cHi, t: iso(m), from: iso(cHiT), hi: cHi };
    const a = add.get(m); if (a) for (const t of a) if (t.x > t.s0) { if (t.dir === 1) aB += t.lotS * 100; else aS += t.lotS * 100; B += t.e * t.dir * t.lotS * 100 + COST * t.lotS; lots += t.lotS; }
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
      if (stop) { const line = Math.max(stop.floor, (1 - stop.pct) * (acct + cHi)), gap = acct + Ew - line;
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
  const day = new Map<string, number>(); for (const t of T) day.set(t.day, (day.get(t.day) ?? 0) + t.v);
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
// trade at 0.1 (x the zone-size lot); signal and test trades that are not Golden Grid trades are added; no trade twice. Kaiser 22 Dec
// item 16: Core 0.2 only 05:00-08:59 PKT, else (and Wide) the base 0.05 x1.3 aligned
export const HV_LOTS = { gate: 0.05, top: 0.5, core: 0.2, wide: 0.1, test: 0.1 };
// Kaiser 22 Dec item 16: a signal's Harvest lot - Top keeps its lot; Core (not Top) 0.2 only when entered 05:00-08:59 PKT (00:00-03:59
// UTC), else the base 0.05 (x1.3 when aligned); Wide (not Core) the base 0.05 (x1.3 when aligned); rounded down to 0.01
export function hvSigLot(r: Row, tier: "Top" | "Core" | "Wide") {
  if (tier === "Top") return HV_LOTS.top;
  const um = Math.floor(Date.parse(r.rl?.t0 ?? "") / 60000) % 1440;
  if (tier === "Core" && um >= 0 && um < 240) return HV_LOTS.core;
  return Math.floor(HV_LOTS.gate * (r.f4?.aligned ? 1.3 : 1) * 100 + 1e-9) / 100;
}
// Kaiser 22 Dec item 15: a test trade's Harvest lot - the Reclaim M5-M6 list 0.2, the other tests 0.1 x the zone-size lot
export const hvTestLot = (test: string | undefined, zl: number) => (test === "Reclaim M5-M6" ? 0.2 : HV_LOTS.test * zl);
// gateMul = the Golden Grid trade's lot factor (default: the Reclaim zone-size lot); the Harvest page passes its lot switches
// old (Kaiser 22 Dec item 18, the with / without figures): oldSig = the signal lots before item 16 (Core 0.2, Wide 0.1); oldTest = the
// Reclaim M5-M6 list at the old test lot (0.1 x the zone-size lot) instead of 0.2 (item 15)
export function harvestTrades(gate: Row[], sigs: { r: Row; tier: "Top" | "Core" | "Wide"; v1: number | null }[], tests: { r: Row; v1: number | null; test?: string }[], gateMul?: (r: Row) => number, old: { oldSig?: boolean; oldTest?: boolean } = {}) {
  const zl = (r: Row) => (r.play === 3 ? r.zl?.lot ?? r.rl?.k?.lot ?? 1 : 1), m = new Map<string, PTrade>();
  for (const r of gate) if (r.rl?.inR) { const t = ptOf(r, HV_LOTS.gate * (gateMul ? gateMul(r) : zl(r))); if (t) m.set(t.key, t); }
  for (const s of sigs) { const t = ptOf(s.r, old.oldSig ? (s.tier === "Top" ? HV_LOTS.top : s.tier === "Core" ? HV_LOTS.core : HV_LOTS.wide) : hvSigLot(s.r, s.tier), s.v1); if (t) m.set(t.key, t); }
  for (const s of tests) { const t = ptOf(s.r, old.oldTest ? HV_LOTS.test * zl(s.r) : hvTestLot(s.test, zl(s.r)), s.v1); if (t) m.set(t.key, t); }
  return [...m.values()];
}

// Kaiser 18 Dec (D4): the equity drawdowns of the Golden Grid results themselves - the trades taken with the rules that have a
// Golden Map result, at the lot used (lot_final), after the $17 cost; open trades marked each minute (close and worst price
// inside the minute), the part out at the first target as in the planner
export function gridEquity(rows: Row[], lot: (r: Row) => number, four: FourData | null | undefined) {
  const T: PTrade[] = [];
  for (const r of rows) if (r.rl?.inR && r.rl.pl != null && r.map != null) { const t = ptOf(r, lot(r)); if (t) T.push(t); }
  const S = sizeTrades(T, 1, 0, "none").T, out = equityOf(S, four);
  // Kaiser 18 Dec reply, item 2a: most lots open at once counts the trades still open too (from their entry to now, at their full
  // lot used, as the Open now card); the closed trades as in the equity (their part out at the first target leaves at that minute)
  const ev = new Map<number, number>(), at = (m: number, d: number) => ev.set(m, (ev.get(m) ?? 0) + d);
  for (const t of S) if (t.x > t.s0) { at(t.s0, t.lotS); if (t.p) { at(t.p.m, -t.p.f * t.lotS); at(t.x, -(1 - t.p.f) * t.lotS); } else at(t.x, -t.lotS); }
  for (const r of rows) if (r.rl?.inR && r.rl.pl == null) { const s0 = Math.floor(Date.parse(r.rl.t0) / 60000); if (Number.isFinite(s0)) at(s0, lot(r)); }
  let n = 0, best = 0, bestT = 0;
  for (const m of [...ev.keys()].sort((a, b) => a - b)) { n += ev.get(m)!; if (n > best + 1e-9) { best = n; bestT = m; } }
  if (best > 0) { out.mostLots = Math.round(best * 100) / 100; out.mostLotsT = new Date(bestT * 60000).toISOString(); }
  return out;
}

// Kaiser 18 Dec reply, item 5: the Golden Grid demo account, $100,000, WEEKLY COMPOUNDING. At every trading-week start (Sunday 17:00
// New York) the multiplier = (lot per $100,000 / the Golden Grid average lot) x closed balance / 100,000 (balance = the account +
// every trade closed before the week start), kept for the week (compounding off: the balance stays the account); each trade's lot =
// its Golden Grid lot used x the multiplier, rounded down to 0.01, at least 0.01, at most the lot cap (0 = no cap). Account stop on
// equity (worst price inside the minute): the $85,000 floor and 15 % below the highest closed balance; reached = close the open
// trades, no new ones, alert, only Kaiser restarts (here: the first minute it would be reached; the figures do not stop there).
export const GRID_ACCT = { acct: 100000, perLot: 0.2, avgLot: 1.58, floor: 85000, stopPct: 0.15, cap: 0 };
export function gridAccount(rows: Row[], lot: (r: Row) => number, four: FourData | null | undefined, o: { perLot?: number; comp?: boolean; cap?: number } = {}) {
  const A = GRID_ACCT.acct, K = (o.perLot ?? GRID_ACCT.perLot) / GRID_ACCT.avgLot, comp = o.comp !== false, cap = o.cap ?? GRID_ACCT.cap;
  const P: PTrade[] = [];
  for (const r of rows) if (r.rl?.inR && r.rl.pl != null && r.map != null) { const t = ptOf(r, lot(r)); if (t) P.push(t); }
  P.sort((a, b) => a.s0 - b.s0);
  const T: STrade[] = [], weeks: { week: string; start: number; mult: number; n: number; lots: number; usd: number; worst: number; worstDay: string }[] = [];
  let capped = 0;
  for (let i = 0; i < P.length; ) {
    const wk = tradingWeekOf(P[i].day), s = Math.floor(tradingDayStart(wk) / 60000);
    let bal = A; if (comp) for (const t of T) if (t.x < s) bal += t.v;
    const mult = K * bal / A, w = { week: wk, start: bal, mult, n: 0, lots: 0, usd: 0, worst: 0, worstDay: "" }, dm = new Map<string, number>();
    for (; i < P.length && tradingWeekOf(P[i].day) === wk; i++) {
      const t = P[i]; let l = Math.max(0.01, lotDown(t.lot * mult)), cp = false;
      if (cap > 0 && l > cap) { l = cap; cp = true; capped++; }
      T.push({ ...t, lotS: l, v: t.v1 * l, capped: cp, cut: false });
      w.n++; w.lots += l; w.usd += t.v1 * l; dm.set(t.day, (dm.get(t.day) ?? 0) + t.v1 * l);
    }
    const wd = [...dm].sort((a, b) => a[1] - b[1])[0]; if (wd) { w.worst = wd[1]; w.worstDay = wd[0]; }
    weeks.push(w);
  }
  const day = new Map<string, number>(); for (const t of T) day.set(t.day, (day.get(t.day) ?? 0) + t.v);
  const wd = [...day].sort((a, b) => a[1] - b[1])[0];
  const profit = T.reduce((a, t) => a + t.v, 0), lots = T.reduce((a, t) => a + t.lotS, 0);
  const eq = equityOf(T, four, A, { floor: GRID_ACCT.floor, pct: GRID_ACCT.stopPct });
  return { acct: A, k: K, comp, cap, capped, n: T.length, lots, profit, end: A + profit, weeks, worstDay: wd ? { day: wd[0], usd: wd[1] } : null, losingDays: [...day.values()].filter((v) => v < 0).length, days: day.size, eq };
}
