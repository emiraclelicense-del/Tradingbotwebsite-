// Golden Dashboard, section K "Top combinations" (18 Dec design): groups of 2 and of 3 of four things (play, chart, dot, part of
// the day), only groups with at least 100 trades on at least 10 days; the luck test by day at ONE lot (each day: the group's trades
// against the average of the other trades of the same trading day; the score = the average day difference / its standard error, so
// each day counts once), the bar sqrt(2 ln N) for N groups scored; the two lists by the score (a group inside a listed group folded
// under it unless it passes against that parent); the plain rankings. Dollars at the lot used. The same code for the page and the
// connector ("combinations"). A line found here is a lead to test, never a rule.
import { tradingWeekOf } from "../trading-day";
import { DOTS, PARTS, SHORT, closedOf, partOf, type CT, type Filters, type Prod } from "./model";
import { tfName } from "./ui-text";

export const MIN_TRADES = 100, MIN_DAYS = 10;
type Dim = "play" | "chart" | "dot" | "part";
const DIMS: Dim[] = ["play", "chart", "dot", "part"];
const valOf: Record<Dim, (t: CT) => string> = {
  play: (t) => SHORT[t.play], chart: (t) => tfName(t.tf), dot: (t) => (DOTS.includes(t.r.h1s?.dot ?? "") ? t.r.h1s!.dot : ""),
  part: (t) => PARTS.find((p) => p[0] === partOf(t.t0))![1],
};
const subsets = (k: number): Dim[][] => { const out: Dim[][] = []; const go = (i: number, cur: Dim[]) => { if (cur.length === k) { out.push(cur); return; } for (let j = i; j < DIMS.length; j++) go(j + 1, [...cur, DIMS[j]]); }; go(0, []); return out; };

export type Combo = { id: string; dims: Dim[]; vals: string[]; label: string; ts: CT[]; n: number; days: number; won: number; total: number; per: number; pf: number | null;
  weeks: number; losingWeeks: number; vsRest: number; score: number | null; past: boolean; halves: [number | null, number | null]; both: boolean; clock: boolean;
  recent: number | null; before: number | null; change: number | null; kids: Combo[]; foldScore: number | null };

// one-lot result of a trade (after cost if the cost is on, as the figures)
let ONE_AT = 1;   // the product's flat lot (Golden Grid 0.1), set by combosData
const one = (t: CT) => (t.lot > 0 ? (t.v / t.lot) * ONE_AT : 0);
// the luck test by day: the group's average a trade (1 lot) against the average of the other trades of the same day (in `base`)
function byDay(g: CT[], base: Map<string, [number, number]>) {
  const m = new Map<string, [number, number]>();
  for (const t of g) { const x = m.get(t.day) ?? [0, 0]; x[0] += one(t); x[1]++; m.set(t.day, x); }
  const diffs: [string, number][] = [];
  for (const [d, [s, n]] of m) { const b = base.get(d); if (!b) continue; const on = b[1] - n; if (on <= 0) continue; diffs.push([d, s / n - (b[0] - s) / on]); }
  return diffs;
}
const tStat = (xs: number[]) => { const n = xs.length; if (n < 2) return null; const mu = xs.reduce((a, x) => a + x, 0) / n, sd = Math.sqrt(xs.reduce((a, x) => a + (x - mu) ** 2, 0) / (n - 1)); return sd > 0 ? mu / (sd / Math.sqrt(n)) : null; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
const daySums = (ts: CT[]) => { const m = new Map<string, [number, number]>(); for (const t of ts) { const x = m.get(t.day) ?? [0, 0]; x[0] += one(t); x[1]++; m.set(t.day, x); } return m; };

export function combosData(p: Prod, f: Filters, from: number, to: number) {
  ONE_AT = p.one; const ts = closedOf(p, f, from, to, false), base = daySums(ts);
  const allDays = [...base.keys()].sort(), mid = allDays[Math.floor(allDays.length / 2)] ?? "";
  const weeks = [...new Set(allDays.map(tradingWeekOf))].sort(), recentW = new Set(weeks.slice(-2)), beforeW = new Set(weeks.slice(-8, -2));
  const groups: Combo[] = [];
  for (const k of [2, 3]) for (const dims of subsets(k)) {
    const m = new Map<string, CT[]>();
    for (const t of ts) { const vals = dims.map((d) => valOf[d](t)); if (vals.some((v) => !v)) continue; const id = vals.join(" · "); const a = m.get(id); if (a) a.push(t); else m.set(id, [t]); }
    for (const [id, g] of m) {
      const days = new Set(g.map((t) => t.day)).size;
      if (g.length < MIN_TRADES || days < MIN_DAYS) continue;
      const won = g.filter((t) => t.won).length, total = g.reduce((a, t) => a + t.v, 0), w$ = g.filter((t) => t.v > 0).reduce((a, t) => a + t.v, 0), l$ = -g.filter((t) => t.v < 0).reduce((a, t) => a + t.v, 0);
      const wk = new Map<string, number>(); for (const t of g) { const w = tradingWeekOf(t.day); wk.set(w, (wk.get(w) ?? 0) + t.v); }
      const diffs = byDay(g, base), dv = diffs.map((x) => x[1]);
      const h1 = mean(diffs.filter((x) => x[0] < mid).map((x) => x[1])), h2 = mean(diffs.filter((x) => x[0] >= mid).map((x) => x[1]));
      const rec = g.filter((t) => recentW.has(tradingWeekOf(t.day))), bef = g.filter((t) => beforeW.has(tradingWeekOf(t.day)));
      const recent = rec.length ? rec.reduce((a, t) => a + t.v, 0) / rec.length : null, before = bef.length ? bef.reduce((a, t) => a + t.v, 0) / bef.length : null;
      groups.push({ id: `${dims.join("+")}:${id}`, dims, vals: id.split(" · "), label: id, ts: g, n: g.length, days, won, total, per: total / g.length, pf: l$ > 0 ? w$ / l$ : null,
        weeks: wk.size, losingWeeks: [...wk.values()].filter((v) => v < 0).length, vsRest: mean(dv) ?? 0, score: tStat(dv), past: false, halves: [h1, h2],
        both: h1 != null && h2 != null && Math.sign(h1) === Math.sign(h2) && h1 !== 0, clock: dims.includes("dot") || dims.includes("part"),
        recent, before, change: recent != null && before != null ? recent - before : null, kids: [], foldScore: null });
    }
  }
  const N = groups.length, bar = N > 1 ? Math.sqrt(2 * Math.log(N)) : null;
  for (const g of groups) g.past = bar != null && g.score != null && Math.abs(g.score) >= bar;
  // the two lists by the score; a group of 3 inside a listed group of 2 (the same values) is folded under it, unless it passes
  // against that parent (its days against the parent's other trades of the same days)
  const inside = (c: Combo, p: Combo) => c.dims.length > p.dims.length && p.dims.every((d, i) => c.vals[c.dims.indexOf(d)] === p.vals[i]);
  const list = (xs: Combo[]) => { const out: Combo[] = [];
    for (const g of xs) { const parent = out.find((p) => inside(g, p));
      if (parent) { g.foldScore = tStat(byDay(g.ts, daySums(parent.ts)).map((x) => x[1])); if (!(bar != null && g.foldScore != null && Math.abs(g.foldScore) >= bar)) { parent.kids.push(g); continue; } }
      out.push(g); if (out.length >= 15) break; }
    return out; };
  const scored = groups.filter((g) => g.score != null);
  const strong = list([...scored].filter((g) => g.score! > 0).sort((a, b) => b.score! - a.score!));
  const weak = list([...scored].filter((g) => g.score! < 0).sort((a, b) => a.score! - b.score!));
  const nPast = groups.filter((g) => g.past).length, nWeeks = weeks.length;
  const plain = nPast ? `${nPast} of ${N} groups ${nPast === 1 ? "is" : "are"} past the bar on ${nWeeks} week${nWeeks === 1 ? "" : "s"}: leads to test, not rules.` : `Nothing is proven on ${nWeeks} week${nWeeks === 1 ? "" : "s"}: no group of the ${N} is past the bar.`;
  const top = (k: (c: Combo) => number, n = 20, xs = groups) => [...xs].sort((a, b) => k(b) - k(a)).slice(0, n);
  const ranks = {
    byTotal: top((c) => c.total), byPer: top((c) => c.per), byPf: top((c) => c.pf ?? (c.total > 0 ? 1e9 : -1)),
    steadiest: [...groups.filter((c) => c.weeks >= 4)].sort((a, b) => a.losingWeeks - b.losingWeeks || b.total - a.total).slice(0, 20),
    bottom: top((c) => -c.total), improved: top((c) => c.change ?? -Infinity, 10, groups.filter((c) => c.change != null)), fell: top((c) => -(c.change ?? Infinity), 10, groups.filter((c) => c.change != null)),
  };
  return { ts, N, bar, groups, strong, weak, plain, nPast, weeks: nWeeks, ranks, recentWeeks: [...recentW], beforeWeeks: [...beforeW] };
}
export type CombosData = ReturnType<typeof combosData>;
