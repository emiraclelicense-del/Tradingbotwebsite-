// Golden Dashboard, section G "Exits" (Kaiser 18 Dec design): how often the Golden Map chose each exit (by play) and the result of
// each choice; every exit compared; the first target (hit %, minutes to reach it); and the best and worst move while the trade was
// open (1-minute candles) with the open profit given back before the exit. The same code for the page and the connector ("exits").
import { minutePx, type FourData } from "../golden-demos/four";
import { COST } from "../golden-demos/engine";
import { EXITS, closedOf, statOf, type CT, type Filters, type Prod } from "./model";

const lead = (x: string) => { const m = /-?\d+(\.\d+)?/.exec(x ?? ""); return m ? Number(m[0]) : null; };
export const CHOICES = ["Run", "Strike", "Guard", "Rebound 3-zone target", "Run (no Golden Map choice)"];
export type Agg = { n: number; total: number; won: number };
const agg = (ts: CT[]): Agg => ({ n: ts.length, total: ts.reduce((a, t) => a + t.v, 0), won: ts.filter((t) => t.won).length });
// one trade while it was open: best / worst price move in its favour / against ($ at its lot) and what was given back before the exit
export type Move = { best: number; worst: number; giveBack: number };

export function exitsData(p: Prod, f: Filters, from: number, to: number, four: FourData | undefined) {
  const ts = closedOf(p, f, from, to, false), st = statOf(ts, null, f.cost), plays = [0, 1, 2, 3, -1];
  const of = (k: number) => (k < 0 ? ts : ts.filter((t) => t.play === k));
  // the Golden Map's choice (the exit it used), by play: only with the Golden Map exit chosen in the filters
  const used = (t: CT) => { const u = t.r.mx?.used ?? "Run (no Golden Map choice)"; return CHOICES.includes(u) ? u : u.startsWith("Run") ? "Run" : u; };
  const choices = [...new Set([...CHOICES.filter((c) => ts.some((t) => used(t) === c)), ...ts.map(used)])];
  const choice = plays.map((k) => ({ k, cells: choices.map((c) => agg(of(k).filter((t) => used(t) === c))) }));
  // every exit, the same trades (the period by entry day), by play
  const byExit = EXITS.map(([k, name]) => { const xs = closedOf(p, { ...f, exit: k }, from, to, false); return { k, name, plays: plays.map((q) => agg(q < 0 ? xs : xs.filter((t) => t.play === q))) }; });
  // the first target: hit %, minutes from the entry to the hit
  const t1 = plays.map((k) => { const xs = of(k).filter((t) => t.r.xp?.t1?.px != null), hit = xs.filter((t) => t.r.xp!.t1!.hit);
    const mins = hit.map((t) => (Date.parse(t.r.xp!.t1!.t) - t.t0) / 60000).filter((m) => Number.isFinite(m) && m >= 0);
    return { k, n: xs.length, hit: hit.length, pct: xs.length ? hit.length / xs.length : null, avgMin: mins.length ? mins.reduce((a, m) => a + m, 0) / mins.length : null }; });
  // the moves while open, from the 1-minute candles (entry minute to the exit minute)
  const px = minutePx(four), moves = new Map<CT, Move>();
  if (px) for (const t of ts) {
    const e = lead(t.r.entry); if (e == null) continue;
    const a = Math.floor(t.t0 / 60000), b = Math.floor(t.x / 60000);
    let hi = -Infinity, lo = Infinity;
    for (let m = Math.max(a, px.pb); m <= b && m - px.pb < px.c.length; m++) { const i = m - px.pb, h = px.h[i], l = px.l[i]; if (Number.isNaN(h)) continue; if (h > hi) hi = h; if (l < lo) lo = l; }
    if (!Number.isFinite(hi)) continue;
    const best = Math.max(0, (t.dir === 1 ? hi - e : e - lo) * 100 * t.lot), worst = Math.min(0, (t.dir === 1 ? lo - e : e - hi) * 100 * t.lot);
    const gross = t.v + (f.cost ? COST * t.lot : 0);
    moves.set(t, { best, worst, giveBack: Math.max(0, best - gross) });
  }
  const move = plays.map((k) => { const xs = of(k).filter((t) => moves.has(t)), n = xs.length, s = (g: (m: Move) => number) => (n ? xs.reduce((a, t) => a + g(moves.get(t)!), 0) / n : null);
    return { k, n, best: s((m) => m.best), worst: s((m) => m.worst), giveBack: s((m) => m.giveBack), kept: (() => { const b = xs.reduce((a, t) => a + moves.get(t)!.best, 0); return b > 0 ? xs.reduce((a, t) => a + t.v + (f.cost ? COST * t.lot : 0), 0) / b : null; })() }; });
  return { ts, st, plays, choices, choice, byExit, t1, move, used, mapOn: f.exit === "map" };
}
export type ExitsData = ReturnType<typeof exitsData>;
