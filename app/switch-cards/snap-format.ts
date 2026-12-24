// 24 Dec (open list A1, the switch cards at once): the switch flips of one product worked out on the server (a separate process,
// scripts/switch-snap.ts, every few minutes) and kept small - every trade once in one table, each run (the board as it is and
// each switch the other way) as ranges of that table in its own order. The page's worker reads it back and shows the cards at
// once; what-if changes are still worked out in the browser.
import type { Run } from "./compute";

type Item = Run["t"][number];
export type SnapFile = { v: 1; p: Run["p"]; at: string; readAt: string; f: string; keys: string[]; items: Item[]; base: number[]; flips: Record<string, number[]> };

// [start, length, start, length, ...] of the table indices of a run
const ranges = (ix: number[]) => {
  const out: number[] = [];
  for (let i = 0; i < ix.length; ) { let j = i + 1; while (j < ix.length && ix[j] === ix[j - 1] + 1) j++; out.push(ix[i], j - i); i = j; }
  return out;
};
export function encodeSnap(p: Run["p"], f: string, keys: string[], base: Run, flips: Map<string, Run>, readAt: string): SnapFile {
  const items: Item[] = [], at = new Map<string, number>();
  const idx = (r: Run) => (r.t as Item[]).map((x) => { const s = JSON.stringify(x); let i = at.get(s); if (i == null) { i = items.length; items.push(x); at.set(s, i); } return i; });
  const b = ranges(idx(base)), fl: Record<string, number[]> = {};
  for (const [k, r] of flips) fl[k] = ranges(idx(r));
  return { v: 1, p, at: new Date().toISOString(), readAt, f, keys, items, base: b, flips: fl };
}
export function decodeSnap(s: SnapFile): { base: Run; flips: Map<string, Run> } {
  const run = (rg: number[]) => { const t: Item[] = []; for (let i = 0; i < rg.length; i += 2) for (let j = 0; j < rg[i + 1]; j++) t.push(s.items[rg[i] + j]); return { p: s.p, t } as Run; };
  return { base: run(s.base), flips: new Map(Object.entries(s.flips).map(([k, rg]) => [k, run(rg)])) };
}
