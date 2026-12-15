// Statistics page (/statistics) and the MCP tool "statistics": for each Golden strategy (Bounce, Break, Rebound, Reclaim) every
// chart's result, its three best charts, and the best strategy + chart pairs of all four. Built on the Golden Gate Updated rows
// (computeGolden: days on the trading day, charts, session, side), which trades, which exit and before / after the $17 cost.

import { ALL_TFS, COST, tfLabel, type Row, computeGolden } from "../golden-demos/engine";

export type Exit = "run" | "strike" | "split" | "guard" | "sel";
export const EXITS: [Exit, string][] = [["run", "Golden Run"], ["strike", "Golden Strike"], ["split", "Golden Split"], ["guard", "Golden Guard (M1-M6)"], ["sel", "Selected exit"]];
export type Which = "rules" | "traded" | "paper";
export const WHICH: [Which, string][] = [["rules", "Taken with the rules"], ["traded", "As traded (no rules)"], ["paper", "Every result (paper too)"]];
export const SHORT = ["Bounce", "Break", "Rebound", "Reclaim"];
export type Cell = { play: number; tf: string; n: number; wins: number; total: number };

export const valueOf = (r: Row, exit: Exit): number | null => {
  const x = r.rl;
  if (!x) return null;
  return exit === "run" ? x.pl : exit === "strike" ? x.sk : exit === "split" ? x.sp : exit === "guard" ? x.gd : r.sel ?? null;
};

// every chart of every strategy (charts in M1 .. H4 order)
export function statsOf(g: ReturnType<typeof computeGolden>, which: Which, exit: Exit, cost: boolean) {
  const cells: Cell[][] = [];
  for (let p = 0; p < 4; p++) {
    const m = new Map<string, Cell>();
    for (const r of g.scriptRows(p)) {
      const x = r.rl;
      if (!x || x.pl == null) continue;
      if (which === "rules" ? !x.inR : which === "traded" ? !x.raw : false) continue;
      const v0 = valueOf(r, exit);
      if (v0 == null) continue;
      const v = cost ? v0 - COST : v0;
      const c = m.get(r.tf) ?? { play: p, tf: r.tf, n: 0, wins: 0, total: 0 };
      c.n++; c.total += v; if (v > 0) c.wins++;
      m.set(r.tf, c);
    }
    cells.push([...ALL_TFS, ...[...m.keys()].filter((t) => !ALL_TFS.includes(t))].filter((t) => m.has(t)).map((t) => m.get(t)!));
  }
  const rank = (xs: Cell[]) => [...xs].sort((a, b) => b.total - a.total);
  return { cells, top3: cells.map((xs) => rank(xs).slice(0, 3)), ranked: rank(cells.flat()) };
}

export const pairName = (c: Cell) => `${SHORT[c.play]} ${tfLabel(c.tf)}`;
export const basisOf = (which: Which, exit: Exit, cost: boolean) =>
  `${WHICH.find(([k]) => k === which)![1]} · ${EXITS.find(([k]) => k === exit)![1]} · 1 lot${cost ? " · after the $17 cost" : " · before cost"}`;
