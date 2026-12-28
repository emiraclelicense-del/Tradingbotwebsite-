// 28 Dec note: from the day parts 1 (Move-day targets 28 and 12) and 2 (hold a quarter) are on, the page without them stays on paper:
// the same rows, period and switches with part 2 off, with part 1 off (25 and 9), and with both off - whole engine runs, so what a
// part changes in the skips (Side stop) is in it. Used by the page (parts.worker.ts, off the main thread) and the connector.
import { computeGolden, type GoldenData, type GoldenFilters } from "./engine";
import { qzOf } from "./quarter-switch";

export type PartsRow = { k: "page" | "no2" | "no1" | "none"; label: string; total: number; n: number; losing: number; low: { day: string; usd: number } | null; weeks: [string, number][]; days: [string, number][]; trades: [string, number][] };
export const PARTS_FROM = "2026-10-26";
const LABEL = { page: "The page as it runs", no2: "Without part 2 (no quarter)", no1: "Without part 1 (25 and 9)", none: "Without parts 1 and 2" };
// the runs that differ from the page with these settings (a part that is off now has no line of its own)
export function partsKeys(data: GoldenData, f: Pick<GoldenFilters, "md" | "mdU" | "mdS">): PartsRow["k"][] {
  const p1 = !!f.md && f.mdU === 28 && f.mdS === 12, p2 = !!qzOf(data);
  return ["page", ...(p2 ? ["no2" as const] : []), ...(p1 ? ["no1" as const] : []), ...(p1 && p2 ? ["none" as const] : [])];
}
export function partsRow(data: GoldenData, f: GoldenFilters, k: PartsRow["k"]): PartsRow {
  const g = computeGolden(data, { ...f, lp: null, qz: k === "page" || k === "no1" ? qzOf(data) : null, ...(k === "no1" || k === "none" ? { mdU: 25, mdS: 9 } : {}) }), s = g.stDD, two = (v: number) => Math.round(v * 100) / 100;
  return { k, label: LABEL[k], total: s.profit, n: s.n, losing: s.losingDays, low: s.lowDay, weeks: [...g.ddWeeks].map(([w, x]) => [w, x.profit] as [string, number]).sort((a, b) => a[0].localeCompare(b[0])), days: [...s.byDay].sort((a, b) => a[0].localeCompare(b[0])),
    trades: g.shown.filter((r) => r.rl?.inR && r.map != null).map((r) => [r.tk ?? r.key, two((r.map! - 17) * g.lotOf(r))]) };
}
// how many trades a line changes against the page (another result, or only on one side)
export function partsChanged(a: PartsRow, b: PartsRow) {
  const m = new Map(a.trades); let n = 0;
  for (const [k, v] of b.trades) { const w = m.get(k); if (w == null || Math.abs(w - v) >= 0.01) n++; m.delete(k); }
  return n + m.size;
}
