// Golden Judge 5, what the strip, the chart and the section show at this moment: worked out from the newest reading of the quarter, the
// box redrawn after a break and the live price. A reading itself is never changed here, and every number comes from the numbers file.
import { marketOpen, tradingDayEnd, tradingDayOf, tradingDayStart } from "../trading-day";
import type { Word } from "./types";
import type { Came, Five, Hour4, Key, Kind5, News5, Row5, Shown5 } from "./types5";
import { WORDS, pkt } from "./view";

export const NAMES: Record<Key, string> = { "1h": "60 minutes", "2h": "2 hours", "4h": "4 hours", end: "End of the day" };
/** the word as it is shown: a bearish or bullish word without strength is no side */
export const said = (w: Word, k: number) => (WORDS[w].dir ? (k === 0 ? "No side" : `${k === 3 ? "Strong: " : "Leaning "}${WORDS[w].name.toLowerCase()}`) : WORDS[w].name);
export const tone = (h: Pick<Hour4, "word" | "strength"> | undefined) => (!h ? "no" : WORDS[h.word].dir && h.strength === 0 ? "rg" : WORDS[h.word].tone);
const pktHour = (t: number) => (Math.floor(t / 3600) + 5) % 24;
/** the part of the day (PKT) of an hour, as the numbers file names it, e.g. "06-14" */
export const partOf = (S: Shown5, t: number) => Object.keys(S.record.right_day_end.strong).find((k) => { const [a, b] = k.split("-").map(Number), h = pktHour(t); return h >= a && h < b; }) ?? "";
export const partName = (k: string) => k.split("-").map((x) => `${x}:00`).join(" to ");
/** how often such a word was right at the end of the trading day, at this part of the day (none for a word without a side) */
export const rightOf = (S: Shown5, h: Hour4 | undefined) => (h && WORDS[h.word].dir && h.strength ? S.record.right_day_end[h.strength === 3 ? "strong" : "leaning"][partOf(S, h.t)] ?? null : null);
/** the chance in 100 that gold touches a price before a box ends: dollars to it, and the half of that box as it stands */
export function reach(S: Shown5, distance: number, half: number) {
  const X = S.reach.distance, Y = S.reach.chance, d = Math.max(distance, 0) / half; if (d <= X[0]) return Y[0];
  for (let i = 1; i < X.length; i++) if (d <= X[i]) return Y[i - 1] + ((Y[i] - Y[i - 1]) * (d - X[i - 1])) / (X[i] - X[i - 1]); return Y[Y.length - 1];
}
export const chance = (v: number) => (v < 1 ? "under 1" : v > 99 ? "99" : `${Math.round(v)}`);

export type At = { x: Row5; b: Row5; redrawn: Row5 | null };   // the reading, the boxes that stand (redrawn or its own), the break
export const atOf = (rows: Row5[], t?: number): At | null => { const Q = rows.filter((r) => r.type === "quarter"), x = t == null ? Q[Q.length - 1] : Q.find((r) => r.t === t); if (!x) return null; const r = rows.find((y) => y.type === "break" && y.quarter === x.t) ?? null; return { x, b: r ?? x, redrawn: r }; };
/** the boxes stand now; late = a reading that should be there is missing */
export function freshOf(j: Five, ms: number, open: boolean): { fresh: boolean; late: boolean; since: number } {
  const x = atOf(j.rows)?.x; if (!x) return { fresh: false, late: open, since: 0 };
  const s = ms / 1000, next = x.t + 900, first = tradingDayStart(tradingDayOf(ms)) / 1000 + 4500, due = Math.max(next, x.t < first - 900 ? first : 0), late = open && s > due + (due % 3600 ? 90 : 180);
  return { fresh: !late && s < next + 200 && (x.until_end ?? 0) > s, late, since: x.t };
}
/** the next quarter of an hour at which a reading comes */
export const nextQuarter = (ms: number) => { let t = Math.floor(ms / 900000) * 900 + 900; for (let i = 0; i < 400 && !(marketOpen(t * 1000) && marketOpen(t * 1000 - 900000)); i++) t += 900; return t; };
export const span = (s: number) => { const m = Math.max(0, Math.ceil(s / 60)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`; };
export const dayPkt = (s: number) => new Date(s * 1000 + 18000000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const when = (s: number, ms: number) => (dayPkt(s) === dayPkt(ms / 1000) ? pkt(s) : `${dayPkt(s)}, ${pkt(s)}`);

// ---- 5.1 (31 Dec): the 60-minute box with two parts
/** the whole box round a 60-minute box: as it was stored; an hour of before 5.1 = its box times "whole" of the numbers file */
export function wholeOf(S: Pick<Shown5, "whole">, x: Row5): { low: number; high: number; half: number } | null {
  if (x.low_1h == null || x.high_1h == null) return null; const h = (x.high_1h - x.low_1h) / 2, m = (x.high_1h + x.low_1h) / 2;
  return x.low_1h_whole != null && x.high_1h_whole != null ? { low: x.low_1h_whole, high: x.high_1h_whole, half: (x.high_1h_whole - x.low_1h_whole) / 2 } : { low: m - h * S.whole, high: m + h * S.whole, half: h * S.whole };
}
/** the two sizes as the chart writes them: the dark part / the whole box */
export const sizesOf = (S: Pick<Shown5, "whole">, x: Row5): [string, string] => [`±${Math.round(x.half_1h ?? (x.high_1h! - x.low_1h!) / 2)}`, `±${Math.round(wholeOf(S, x)?.half ?? 0)}`];
/** the hour is over and gold closed outside the whole box: the thick red frame */
export function outside(S: Pick<Shown5, "whole">, x: Row5, c: Came | undefined): boolean { const w = wholeOf(S, x), z = c?.close_1h; return !!w && typeof z === "number" && (z < w.low || z > w.high); }
/** why the 60-minute box of a reading was made wider or narrower, e.g. "Fed minutes 00:00" */
export const whyOf = (x: Row5): string => (x.repair_why ?? "").split(", ").filter(Boolean).map((w) => (w === "06:00" ? "06:00 box" : x.repair_at && w === "Fed minutes" ? `${w} ${pkt(x.repair_at)}` : x.repair_at && w === "smaller release" ? `${x.repair_title ?? w} ${pkt(x.repair_at)}` : w)).join(", ");
/** the boxes of the full hours, each from its reading on to the end of its hour, the running hour too */
export const hourBoxes = (rows: Row5[]): Row5[] => rows.filter((y) => y.type === "quarter" && y.t % 3600 === 0 && y.low_1h != null && (y.until_1h ?? 0) > y.t);
// 31 Dec (team note): an hour box ends exactly where the next one begins, and where two touch there is one line. The outlines of the hour boxes
// (in the order of time, x and y in pixels): each box has its top, its foot and its left side; its right side only where the next box, when it
// begins there, does not draw it already
export type HourBox = { x0: number; x1: number; y0: number; y1: number; c: string };
export function outline(B: HourBox[]): HourBox[] {
  const L: HourBox[] = [], side = (x: number, y0: number, y1: number, c: string) => { if (y1 > y0) L.push({ x0: x, x1: x, y0, y1, c }); };
  B.forEach((b, i) => { const n = B[i + 1], { x0, x1, y0, y1, c } = b; L.push({ x0, x1, y0, y1: y0, c }, { x0, x1, y0: y1, y1, c }); side(x0, y0, y1, c);
    if (n && n.x0 === x1) { side(x1, y0, Math.min(y1, n.y0), c); side(x1, Math.max(y0, n.y1), y1, c); } else side(x1, y0, y1, c); });
  return L;
}

// ---- news
export const kindOf = (S: Shown5, title: string): Kind5 | null => { const t = title.toLowerCase(); return Object.values(S.surprise).find((k) => k.has.some((z) => t.includes(z)) && !k.not.some((z) => t.includes(z))) ?? null; };
const figure = (s: string) => { const m = /^\s*([<>]?)\s*(-?[\d,]*\.?\d+)\s*([KMBT%]?)/i.exec(s.replace(/\u2212/g, "-")); if (!m) return null; const v = Number(m[2].replace(/,/g, "")); return Number.isFinite(v) ? v * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[3].toUpperCase()] ?? 1) : null; };
/** the figure against what was expected; of jobless figures a lower one is the stronger one */
export function surpriseOf(n: News5): "" | "stronger" | "weaker" | "as expected" {
  const a = figure(n.actual), f = figure(n.forecast); if (a == null || f == null) return ""; if (Math.abs(a - f) < 1e-9) return "as expected";
  return a > f !== /unemployment|jobless|claims/i.test(n.title) ? "stronger" : "weaker";
}
export const dayStart = (day: string) => tradingDayStart(day) / 1000;
export const dayEnd = (day: string) => tradingDayEnd(day) / 1000;
