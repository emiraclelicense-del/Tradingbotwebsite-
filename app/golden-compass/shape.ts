// Golden Compass (31 Dec, team note): what the server program (scripts/compass-snap.ts) writes and the page reads. Only types and small
// helpers, no engine: the page loads this file.
export type CP = "grid" | "signals" | "harvest" | "breakout";
export const CPS: CP[] = ["grid", "signals", "harvest", "breakout"];
export const CP_NAME: Record<CP, string> = { grid: "Golden Grid", signals: "Golden Signals", harvest: "Golden Harvest", breakout: "Golden Breakout" };
export const FIRST = "2026-10-26";
/** the plays and the charts of the rows; the rows hold their places in these lists */
export const PLAYS = ["Bounce", "Break", "Rebound", "Reclaim", "Day", "New York", "4-hour", "Breakout"];
export const CHARTS = ["M1", "M2", "M3", "M4", "M5", "M6", "M10", "M12", "M15", "M20", "M30", "H1", "H2", "H3", "H4", "Breakout"];
export const PARTS = ["Grid", "Top", "Core", "Wide", "Test", "Breakout"];
/** one zone: entry (UTC minute), play, 1 buy / -1 sell, chart (a breakout: its points), 0 not traded by the script / 1 taken / 2 refused by a
 *  rule, dollars at its lot after cost (null = no result), lot, the skip reason's place in `reasons` (-1 = none), part (-1 = none),
 *  1 = real exit of a skipped zone (point 8) */
export type ZRow = [number, number, number, number, number, number | null, number, number, number, number?];
/** the zones of a strategy, a list for each trading day */
export type Zones = { p: CP; reasons: string[]; days: Record<string, ZRow[]> };
/** what was really traded on a day (each trade with the switches of its own minute): trades, won, lost, dollars */
export type Booked = Record<string, [number, number, number, number]>;
/** the account on the way in a period (its name, period.ts keyOf): under the best closed balance and its minute, from the highest to the lowest point and its minute */
export type Falls = Record<string, [number | null, number, number | null, number]>;
/** the switch figures of a period: dollars, deepest fall and worst day with it on / off, trades it skipped, took, changed */
export type SwRow = [number, number, number, number, number, number, number, number, number];
export type SwItem = { k: string; name: string; now: boolean; lots?: boolean; tests?: string };
export type SwFile = { p: CP; at: string; items: SwItem[]; per: Record<string, Record<string, SwRow>> };
export type SwChangeRow = { at: string; what: string; on: boolean };
/** a line of the total check: title, why, what next */
export type Line3 = [string, string, string];
export type CheckOut = { must: Line3[]; maybe: Line3[]; watch: Line3[]; good: Line3[]; n: number; looked: number; found: number; luck: number; switches: number | null };
export type KeptCheck = { day: string; at: string; out: CheckOut };
export type RuleName = { name: string; line: string; reasons: string[] };
export type Finding = { day: string; headline: string; text: string; by: string };
export type TestCard = { id: string; order: number; title: string; state: string; what: string; blocks: { name: string; v: number }[]; ten: number | null; unit: "money" | "points"; verdict: string; note: string; switch: string; rule: string; decided: "" | "on" | "off" };
/** the page's first answer: all but the zones of the closed days */
export type Head = { at: string; closedAt: string; today: string; days: string[]; gaps: string[]; price: [number, number] | null;
  booked: Record<CP, Booked>; falls: Record<CP, Falls>; now: Record<CP, { reasons: string[]; days: Record<string, ZRow[]> }>; marks: Record<CP, string> };

const r2 = (v: number) => Math.round(v * 100) / 100;
export type Sum = { n: number; won: number; lost: number; none: number; never: number; usd: number; win: number; loss: number };
export const blank = (): Sum => ({ n: 0, won: 0, lost: 0, none: 0, never: 0, usd: 0, win: 0, loss: 0 });
/** adds a zone to a sum: won = above 0, lost = every other one with a result; without a result it counts only as a zone */
export function addTo(g: Sum, usd: number | null, never: boolean) {
  g.n++; if (usd == null) { g.none++; if (never) g.never++; return; }
  g.usd += usd; if (usd > 0) { g.won++; g.win += usd; } else { g.lost++; g.loss += usd; }
}
export const cents = r2;
