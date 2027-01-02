// 2 Jan 2027 (team note): the lot card "Fourth day" of Golden Grid and of the Golden Grid trades of Golden Harvest (not the signals, the tests,
// the Reclaim M5-M6 line and the Golden Breakouts). When the last three finished trading days (17:00 to 17:00 New York) all closed higher than
// they opened, the buys are the late side of the day, all three lower the sells; anything else, also a day that closed where it opened: nothing.
// A trade of the late side entered 05:00-09:59 PKT gets its lot x0.5. No trade is skipped, no stop and no exit changes. The factor goes along
// with the trade (planner.ts, fd) and the line that sizes the trades multiplies it with everything else and rounds down once; the limits and
// the guard of the lot cards read the lot with it, the one that is really placed.
import { addDay, tradingDayOf } from "../trading-day";
import { lotDown } from "./four";
import type { PTrade, STrade } from "./planner";

/** the settings: the number of days, the hours (from, up to but not including; PKT) and the factor */
export const FD_SET = { days: 3, from: 5, to: 10, x: 0.5 };
/** trading day -> open, high, low, close, number of 1-minute candles (the site's own days, app/day-ranges.ts) */
type Days = Record<string, readonly number[]> | null | undefined;
export type LateDay = { day: string; o: number; c: number };
export type Late = { side: 1 | -1 | 0; days: LateDay[] };
export function lateSide(d1: Days, day: string): Late {
  const days = Object.keys(d1 ?? {}).filter((k) => k < day).sort().slice(-FD_SET.days).map((k): LateDay => ({ day: k, o: Number(d1![k][0]), c: Number(d1![k][3]) }));
  const all = (s: 1 | -1) => days.length === FD_SET.days && days.every((x) => (x.c - x.o) * s > 0);
  return { side: all(1) ? 1 : all(-1) ? -1 : 0, days };
}
/** the trading day the card speaks of now: on a weekend the coming Monday */
export const cardDay = (ms: number) => { const d = tradingDayOf(ms), w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w === 6 ? addDay(d, 2) : w === 0 ? addDay(d, 1) : d; };
/** is this minute (unix ms) in the hours of the card */
export const inFdHours = (ms: number) => { const h = (ms / 3600000 + 5) % 24; return h >= FD_SET.from && h < FD_SET.to; };
/** a trade the card changed: the lot without it and with it, and the days it was read from */
export type FdRow = { key: string; s0: number; play: number; tf: string; dir: number; was: number; lot: number; run: boolean; day: string };
export const fdRows = (T: { key: string; s0: number; play: number; dir: number; day: string; lotS: number; fd?: number; fdWas?: number; run?: boolean }[]): FdRow[] =>
  T.filter((t) => t.fd != null && t.fd !== 1).map((t) => ({ key: t.key, s0: t.s0, play: t.play, tf: t.key.split("|")[2] ?? "", dir: t.dir, was: t.fdWas ?? t.lotS, lot: t.lotS, run: !!t.run, day: t.day })).sort((a, b) => b.s0 - a.s0);
const two = (d: string) => `${Number(d.slice(8, 10))} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(d.slice(5, 7)) - 1]}`;
export const lateWord = (s: number) => (s > 0 ? "buys" : s < 0 ? "sells" : "none");
/** the days in words: "29 Dec lower, 30 Dec lower, 31 Dec higher" */
export const lateDays = (l: Late) => l.days.map((x) => `${two(x.day)} ${x.c > x.o ? "higher" : x.c < x.o ? "lower" : "no change"}`).join(", ");
/** one line of text for a trade's log */
export const fdText = (was: number, lot: number) => `Fourth day x${FD_SET.x}: lot ${was.toFixed(2)} -> ${lot.toFixed(2)}`;
/** the trades at the page's own lots (no account line): each one without the card and with it */
export const atPageLots = (T: PTrade[]): STrade[] => T.map((t) => ({ ...t, lotS: t.fd ? Math.max(0.01, lotDown(t.lot * t.fd)) : t.lot, v: 0, capped: false, cut: false, fdWas: t.lot }));
/** the card for the connector */
export function fdJson(T: STrade[], d1: Days, on: boolean) {
  const day = cardDay(Date.now()), l = lateSide(d1, day), R = fdRows(T);
  return { switch_on: on, rule: `after ${FD_SET.days} finished trading days that all closed in one direction, a trade of that side entered ${FD_SET.from}:00-${FD_SET.to - 1}:59 PKT at x${FD_SET.x} of its lot; the limits read the lot with it`, trading_day: day, late_side: lateWord(l.side), read_from: l.days.map((x) => ({ day: x.day, open: x.o, close: x.c })),
    trades_changed: R.length, trades: R.slice(0, 200).map((r) => ({ key: r.key, entry_utc: new Date(r.s0 * 60000).toISOString(), side: r.dir === 1 ? "buy" : "sell", lot_before: Math.round(r.was * 1e4) / 1e4, lot_after: Math.round(r.lot * 1e4) / 1e4, ...(r.run ? { open: true } : {}) })) };
}
