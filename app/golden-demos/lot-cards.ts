// 2 Jan 2027 (team note): four lot cards of Golden Harvest with one guard. They act only on its Golden Grid trades (not on the signals, the
// tests, the Reclaim M5-M6 line and the Golden Breakouts) and change only the lot. What a card reads at the entry (LotCards) goes along with
// the trade; the line that sizes the trades one after the other (acct-lines.ts, planner.ts) knows its balance and the lots open on that
// side, so it asks the guard there, multiplies everything and rounds once.
//   r24 "Reclaim 24-hour lot": the place of the last closed price in the 1,440 1-minute candles before the entry minute, in the trade's
//       direction: 0.5 or more x1.25, under it x0.75
//   bo3 "Three breakouts, double lot": three or more Golden Breakouts open on that side x2, in place of the x1.25 of "Two breakouts open"
//   m4l "4-hour MACD lot": with the newest turn of the 4-hour MACD, at most 24 hours old, x1.25; against it, at most 12 hours old, x0.75
//   gx  "Grid lots x 1.25 with room"
// The guard: a lot is raised only while fewer lots than the limit are open on that side; the limit comes from the closed balance at the start
// of the trading day (the one the Ladder step uses). No room: every raise is x1, the x2 becomes the x1.25 of "Two breakouts open" again. The
// x0.75 always count. The cards change only the lot: the 7% side limit reads the lot without them, as it does for the Afternoon lots, so no trade
// is left out because of them; the 3% limit for one trade cuts the lot with them.
import { openTo } from "./one-more-day";

/** the settings of the cards: the limits with the balance each one counts from, and the factors */
export const LOT_SET = { limits: [[0, 2], [60000, 3], [75000, 4]] as [number, number][], gx: 1.25, r24: { at: 0.5, up: 1.25, down: 0.75 }, bo3: { n: 3, x: 2 }, m4l: { up: 1.25, upH: 24, down: 0.75, downH: 12 } };
/** Golden Grid (2 Jan 2027, file 3): the same four cards on the Ladder line of its $100,000 account card and on its demo account, the guard with the balances of that account */
export const GRID_LIMITS: [number, number][] = [[0, 2], [120000, 3], [150000, 4]];
export const LOT_KEYS = ["r24", "bo3", "m4l", "gx"] as const;
export type LotKey = (typeof LOT_KEYS)[number];
/** what the cards read at the entry: p = the place (Reclaims only; null = no reading), n = Golden Breakouts open on that side, s / age = the side of
 *  the newest 4-hour turn (1 up, -1 down, 0 = none yet) and its age in minutes, b2 = the factor of "Two breakouts open" that is in the lot already */
export type LotCards = Partial<Record<LotKey, boolean>> & { p: number | null; n: number; s: number; age: number; b2: number; grid?: boolean };   // grid = with the limits of the Golden Grid account
/** what the guard said and what each card did: open = lots open on that side just before the trade, limit = the limit of the day */
export type LotSaid = { p: number | null; n: number; s: number; age: number; open: number; limit: number; f: Partial<Record<LotKey, number>>; all: number };

export const lotLimit = (bal: number, L = LOT_SET.limits) => { let l = L[0][1]; for (const [b, n] of L) if (bal >= b) l = n; return l; };
export function lotSaid(c: LotCards, dir: number, bal: number, open: number): LotSaid {
  const limit = lotLimit(bal, c.grid ? GRID_LIMITS : LOT_SET.limits), room = open < limit - 1e-9, up = (x: number) => (room ? x : 1), f: LotSaid["f"] = {}, S = LOT_SET;
  if (c.r24 && c.p != null) f.r24 = c.p >= S.r24.at ? up(S.r24.up) : S.r24.down;
  if (c.bo3 && c.n >= S.bo3.n) f.bo3 = room ? S.bo3.x / c.b2 : 1;
  if (c.m4l && c.s) { if (c.s === dir && c.age <= S.m4l.upH * 60) f.m4l = up(S.m4l.up); else if (c.s === -dir && c.age <= S.m4l.downH * 60) f.m4l = S.m4l.down; }
  if (c.gx) f.gx = up(S.gx);
  let all = 1; for (const k of LOT_KEYS) all *= f[k] ?? 1;
  return { p: c.p, n: c.n, s: c.s, age: c.age, open: Math.round(open * 100) / 100, limit, f, all };
}
/** the newest turn closed at or before the entry minute */
export function turnAt(mc: [number, number][] | null | undefined, m: number): { s: number; age: number } {
  let s = 0, e = 0; for (const [end, d] of mc ?? []) { if (end > m) break; s = d; e = end; } return s ? { s, age: m - e } : { s: 0, age: 0 };
}
/** the lots open on a side just before a trade entered in minute m: the trades placed before it, each at the lot it was opened with until it is
 *  fully closed (a quarter held on counts until it leaves too) */
type Held = { dir: number; s0: number; x: number; lotS: number; run?: boolean; qo?: { m: number }; kp?: { m: number; open?: boolean } };
export const heldLots = (T: Held[], dir: number, m: number) => { let v = 0; for (const o of T) if (o.dir === dir && o.s0 <= m && openTo(o) > m) v += o.lotS; return v; };
/** the trades on which a card acted, the newest first, for the Harvest page and the connector */
export type LotRow = { key: string; s0: number; play: number; tf: string; dir: number; lot: number; run: boolean } & LotSaid;
export const lotRows = (T: { key: string; s0: number; play: number; dir: number; lotS: number; run?: boolean; ls?: LotSaid }[]): LotRow[] =>
  T.filter((t) => t.ls && Object.keys(t.ls.f).length).map((t) => ({ key: t.key, s0: t.s0, play: t.play, tf: t.key.split("|")[2] ?? "", dir: t.dir, lot: t.lotS, run: !!t.run, ...t.ls! })).sort((a, b) => b.s0 - a.s0);
export const ageText = (min: number) => { const h = Math.floor(min / 60); return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`; };
const pct = (x: number) => `x${Math.round(x * 1e4) / 1e4}`;
export const LOT_NAME: Record<LotKey, string> = { r24: "Reclaim 24-hour lot", bo3: "Three breakouts, double lot", m4l: "4-hour MACD lot", gx: "Grid lots x 1.25 with room" };
/** one line of text for a trade: what each card read and did, and the guard */
export function lotText(q: LotSaid): string {
  const o: string[] = [];
  if (q.f.r24 != null) o.push(`Reclaim 24-hour lot ${pct(q.f.r24)} (place ${q.p!.toFixed(2)})`);
  if (q.f.bo3 != null) o.push(`Three breakouts ${q.f.bo3 === 1 ? "no double lot" : "x2 in all"} (${q.n} open)`);
  if (q.f.m4l != null) o.push(`4-hour MACD lot ${pct(q.f.m4l)} (turned ${q.s > 0 ? "up" : "down"} ${ageText(q.age)} before)`);
  if (q.f.gx != null) o.push(`Grid lots ${pct(q.f.gx)}`);
  return `${o.length ? `${o.join(", ")}; ` : ""}${q.open.toFixed(2)} of ${q.limit} lots open on that side: ${q.open < q.limit ? "room" : "no room"}`;
}
