// 30 Dec (team note, point 3): what the figures of the switches look like in the files the server program writes (scripts/switch-snap.ts)
// and in the answers of /api/switch-stats. Only types and small sums: the pages read them without the engine.
/** one side of a row: result, losing days, deepest fall with the open trades, trades */
export type Side = { usd: number; losing: number; fall: number; n: number };
/** a row of a switch: both sides; days it did something, helped and hurt; trades skipped / taken / changed by it and the winners among them;
 *  rest = the part of the difference that comes only from the account's lot step on other days */
export type StatRow = { on: Side; off: Side; days: number; helped: number; hurt: number; skipped: number; taken: number; changed: number; won: number; rest: number };
export type StatTrade = { t: number; play: number; tf: string; dir: number; what: "skipped" | "taken" | "changed"; on: number | null; off: number | null; lotOn: number; lotOff: number };
export type StatDay = { day: string; on: number; off: number; trades: StatTrade[] };
export type StatPer = { row: StatRow; days: StatDay[] };
/** key (c:card or p:part) -> its two rows and the minute they were worked out */
export type StatFile = { p: string; at: string; day: string; from: string; items: Record<string, { today: StatRow; since: StatRow; at: string }> };
/** the days and trades of one card or part */
export type StatDetail = { k: string; at: string; today: StatDay[]; since: StatDay[] };
export const detailName = (k: string) => k.replace(":", "_");
export const okKey = (k: string) => /^[cp]:[a-z0-9_]{1,24}$/i.test(k);

/** the years before 26 October 2026, from the team's file (one row a year). Page lots, not the account; never added to the two other rows */
export type PastYear = { year: string; to: string; off: number | null; on: number | null; diff: number | null; skipped: number | null; won: number | null; losingOff: number | null; losingOn: number | null; fallOff: number | null; fallOn: number | null };
export type Past = Record<string, PastYear[]>;
export const PAST_HEAD = "key,switch,year,result_off,result_on,on_minus_off,trades_not_taken,of_them_winners,losing_days_off,losing_days_on,deepest_fall_off,deepest_fall_on,on_the_board,to";
/** reads the file, or says why it can not be used. An empty field stays empty (null) */
export function readPast(text: string): { past: Past; rows: number } | { error: string } {
  const L = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()), cut = (l: string) => { const o: string[] = []; let c = "", q = false; for (let i = 0; i < l.length; i++) { const x = l[i]; if (x === '"') { if (q && l[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (x === "," && !q) { o.push(c); c = ""; } else c += x; } o.push(c); return o; };
  if (!L.length || L[0].trim() !== PAST_HEAD) return { error: "the first line is not the one of past_years_switches.csv" };
  const past: Past = {}, seen = new Set<string>();
  for (let i = 1; i < L.length; i++) {
    const c = cut(L[i]), at = `line ${i + 1}`; if (c.length !== 14) return { error: `${at}: 14 fields expected, ${c.length} found` };
    if (!/^[a-z0-9_]{1,24}$/i.test(c[0]) || !/^\d{4}$/.test(c[2])) return { error: `${at}: no key or no year` };
    const id = `${c[0]}|${c[2]}`; if (seen.has(id)) return { error: `${at}: ${c[0]} ${c[2]} stands there twice` }; seen.add(id);
    const v = c.slice(3, 12).map((x) => (x.trim() === "" ? null : Number(x))); if (v.some((x) => x != null && !Number.isFinite(x))) return { error: `${at}: a number expected` };
    if (v[0] != null && v[1] != null && v[2] != null && Math.abs(v[1] - v[0] - v[2]) > 0.02) return { error: `${at}: on minus off is not the difference` };
    (past[c[0]] ??= []).push({ year: c[2], to: c[13], off: v[0], on: v[1], diff: v[2], skipped: v[3], won: v[4], losingOff: v[5], losingOn: v[6], fallOff: v[7], fallOn: v[8] });
  }
  for (const l of Object.values(past)) l.sort((a, b) => b.year.localeCompare(a.year));
  return { past, rows: L.length - 1 };
}
// the file's names of the cards; every other key is the switch's own (s5a = "Fed day New York", not the whole card Fed)
const PAST_CARD: Record<string, string> = { rw: "retrace_wait", mt: "market_turn", releases: "releases", small_stops: "small_stops", trend_lots: "trend_lots", time_lots: "time_lots", first_targets: "first_targets" };
/** the file's rows of a card or part of Golden Grid (the file is worked out on Golden Grid; the two other products are not in it) */
export function pastOf(past: Past | null | undefined, p: string, k: string, single: boolean): PastYear[] | null {
  if (!past || p !== "grid") return null; const [w, x] = k.split(":"), name = PAST_CARD[x] ?? (w === "p" || single ? x : ""); return past[name] ?? null;
}
const add = (l: (number | null)[]) => (l.some((x) => x == null) ? null : (l as number[]).reduce((a, b) => a + b, 0));
/** all years of the file together: sums, and the deepest of the yearly falls */
export const pastSum = (l: PastYear[]) => ({ off: add(l.map((y) => y.off)), on: add(l.map((y) => y.on)), diff: add(l.map((y) => y.diff)), skipped: add(l.map((y) => y.skipped)), won: add(l.map((y) => y.won)), losingOff: add(l.map((y) => y.losingOff)), losingOn: add(l.map((y) => y.losingOn)),
  fallOff: l.some((y) => y.fallOff == null) ? null : Math.max(...l.map((y) => y.fallOff!)), fallOn: l.some((y) => y.fallOn == null) ? null : Math.max(...l.map((y) => y.fallOn!)), years: l.length, helped: l.filter((y) => (y.diff ?? 0) > 0.5).length, hurt: l.filter((y) => (y.diff ?? 0) < -0.5).length });

// what /api/switch-stats answers
export type PartOut = { k: string; label: string; what: string; now: boolean; since: string; fix?: string; tests?: string; past: PastYear[] | null };
export type CardOut = { k: string; label: string; now: boolean; since: string; tests?: string; parts: PartOut[]; past: PastYear[] | null };
/** from = the trading day a change of Hold a quarter counts from */
export type LogRow = { at: string; what: string; on: boolean; from?: string; note?: string };
export type BoardOut = { p: "grid" | "harvest" | "signals"; cards: CardOut[]; off: PartOut[]; next: { from: string; on: boolean } | null; stats: StatFile | null; pastAt: string | null; log: LogRow[]; may?: boolean };
/** days added up to weeks (Monday's date), the newest first */
export function weeksOf(days: { day: string; on: number; off: number; trades: unknown[] }[]) {
  const W = new Map<string, { day: string; on: number; off: number; n: number; days: number }>();
  for (const d of days) { const t = Date.parse(`${d.day}T12:00:00Z`), w = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10), o = W.get(w) ?? { day: w, on: 0, off: 0, n: 0, days: 0 }; o.on += d.on; o.off += d.off; o.n += d.trades.length; o.days++; W.set(w, o); }
  return [...W.values()].sort((a, b) => b.day.localeCompare(a.day));
}
