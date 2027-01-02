// 2 Jan 2027 (team note, file 2): "Room rule" of the Golden Harvest account, in place of the 7% side limit. The closer the account comes to its
// stop, the smaller the new lots. Only on the Ladder line of the $50,000 account card and on the demo account (acct-lines.ts asks it).
//   stop line = the higher of $45,000 and 12% under the highest closed balance (without the rule 10%)
//   room      = (the lower of closed balance and equity - the stop line), in % of the highest closed balance, read just before each new trade;
//               equity = closed balance + the open trades at the last closed 1-minute price
//   factor    = 1 from 9.5% room on, else (room / 9.5) to the power of 4; every lot is multiplied by it, rounded down once
//   smallest  = under 9.5% room a lot under 0.01 is not placed, only a Golden Breakout is then placed with 0.01
//   limit     = the money at the stops of all open trades, buys and sells together, with the new one: each open lot x (distance from the entry to
//               the stop that stands x $100 + $17), at most (room - 0.5%) x the highest closed balance. A stop at the entry or better, and the part
//               still open after the first target: $17 a lot only; a part kept over 16:45 New York: nothing
//               before the first target the stop of the entry counts ($20 while the second close is waited for), also when it has gone to the
//               entry on the way (the list in the note; its three rows of 30 October and 5 November come out this way); a breakout: the stop that stands
// "All lots x 1.2" counts only while the Room rule is on.
// The demo account works out the same with its own balance, equity and highest closed balance (GoldenFollow_EA v1.21).
import { COST } from "./engine";
import { minutePx, type FourData } from "./four";
import type { PTrade, STrade } from "./planner";

/** the settings of the rule (edit here). small / idle (Golden Grid, file 3): over `small` % room a lot under 0.01 is placed with 0.01; at it or under it only the
 *  first trade after `idle` finished trading days without a new trade. Golden Harvest: 0 = off (a lot under 0.01 is not placed, a breakout is). sizeB = the size with
 *  the card "Bounce limit and size" (file 5), cap = its limit for the page lot of a Golden Grid Bounce */
export type RoomSet = { floor: number; pct: number; full: number; pow: number; keep: number; size: number; sizeB: number; cap: number; small: number; idle: number };
export const ROOM_SET: RoomSet = { floor: 45000, pct: 0.12, full: 9.5, pow: 4, keep: 0.5, size: 1.2, sizeB: 1.3, cap: 0.1, small: 0, idle: 0 };
export const ROOM_GRID: RoomSet = { floor: 85000, pct: 0.15, full: 11, pow: 4, keep: 0.5, size: 1, sizeB: 1.2, cap: 0.25, small: 6, idle: 5 };
/** the marks on a trade that is sized with the rule (harvest.ts): sz = the size on top of its lot */
export type RoomMark = { sz: number; a: "harvest" | "grid" };
export const roomSet = (m: Pick<RoomMark, "a">) => (m.a === "grid" ? ROOM_GRID : ROOM_SET);
/** what the rule read for a trade: room in % and $, the factor, the closed balance, the equity, the highest closed balance and the stop line, the
 *  lot before and after the factor (raw = before it and before the rounding, cap = the 3% limit in lots; idle = the one trade after days without one), the sum at the stops (the trades open, the new one) and its limit; why = not placed */
export type RoomSaid = { room: number; usd: number; f: number; bal: number; eq: number; hi: number; line: number; was: number; lot: number; open: number; own: number; limit: number; raw: number; cap: number; idle?: boolean; why?: "Room: lot under 0.01" | "Room: limit" };
export const roomFactor = (room: number, S = ROOM_SET) => (room <= 0 ? 0 : room >= S.full ? 1 : Math.pow(room / S.full, S.pow));
/** the word for the card (usual = Golden Grid's usual lot, 0.10 x the Ladder step) */
export const roomWord = (f: number, S: RoomSet = ROOM_SET, room = 100, usual = 0.1) => (S.small ? (room <= S.small ? `asleep: one trade in ${S.idle} days` : Math.floor(usual * f * 100 + 1e-9) < 1 ? "braked: lots of 0.01" : f < 1 ? "smaller lots" : "full lots") : f < 0.02 ? "asleep: almost only breakouts at 0.01 are placed" : f < 0.1 ? "braked" : f < 1 ? "smaller lots" : "full lots");

type Unit = { t: STrade; end: number; run: boolean; q: number; done: boolean; part: { m: number; f: number; px: number } | null; money: number; at: number; best: number };   // best = the most a breakout was in front so far
/** the account minute by minute: closed balance, highest closed balance, the open trades. Trades are added in the order they were placed */
export class RoomBook {
  private U: Unit[] = []; private px: ReturnType<typeof minutePx>; private ev: { m: number; u: Unit; part: boolean }[] = []; private known = -Infinity;
  C: number; hi: number;
  constructor(bal: number, high: number | undefined, four: FourData | null | undefined, private split: (T: STrade[]) => STrade[]) { this.C = bal; this.hi = Math.max(bal, high ?? 0); this.px = minutePx(four); }
  add(st: STrade) {
    for (const t of this.split([st])) {
      const run = !!t.run, ft = t.ft && t.ft.m >= t.s0 && (run || t.ft.m < t.x) ? t.ft : null, part = t.p ?? (ft ? { m: ft.m, f: ft.f, px: ft.px } : null);
      const u: Unit = { t, end: run ? Infinity : t.x, run, q: t.lotS, done: false, part, money: 0, at: t.s0 - 1, best: -Infinity };
      this.U.push(u); if (part) this.ev.push({ m: part.m, u, part: true }); if (!run) this.ev.push({ m: u.end, u, part: false });
    }
    this.ev.sort((a, b) => a.m - b.m);
  }
  /** everything up to and with minute m has happened */
  to(m: number) {
    if (m < this.known) return; this.known = m;
    let k = 0;
    while (k < this.ev.length && this.ev[k].m <= m) {
      const at = this.ev[k].m;
      for (; k < this.ev.length && this.ev[k].m === at; k++) { const { u, part } = this.ev[k], t = u.t; if (u.done) continue;
        if (part) { const q = u.part!.f * t.lotS, v = (u.part!.px - t.e) * t.dir * q * 100; this.C += v; u.money = v; u.q = t.lotS - q; }
        else { this.C += t.v - u.money; u.q = 0; u.done = true; } }
      if (this.C > this.hi) this.hi = this.C;
    }
    if (k) { this.ev.splice(0, k); this.U = this.U.filter((u) => !u.done); }
  }
  private close(m: number) { const X = this.px; if (!X) return NaN; let i = Math.min(m - X.pb, X.c.length - 1); while (i >= 0 && Number.isNaN(X.c[i])) i--; return i >= 0 ? X.c[i] : NaN; }
  /** the equity at the close of minute m (the trades placed by now, each after its $17 a lot) */
  equity(m: number) { const c = this.close(m); if (Number.isNaN(c)) return this.C; let v = this.C; for (const u of this.U) if (u.t.s0 <= m + 1) v += (c - u.t.e) * u.t.dir * u.q * 100 - (u.t.nc ? 0 : COST * u.t.lotS); return v; }
  /** the money at the stops that stand at minute m: every open trade, both sides */
  atStops(m: number) {
    let sum = 0; for (const u of this.U) { if (u.t.s0 > m + 1 || u.t.nc) continue; sum += u.q * (this.dist(u, m) * 100 + COST); } return sum;
  }
  private dist(u: Unit, m: number): number {
    const t = u.t; if ((u.part && u.part.m <= m) || (t.nq && t.nq <= m)) return 0;   // (past its first target: the stop at the entry or better)
    const X = this.px, d = t.rs ?? 0; if (!X || t.tr == null) return d;
    for (let k = Math.max(u.at + 1, X.pb); k <= m && k - X.pb < X.c.length; k++) { const i = k - X.pb, c = X.c[i]; if (!Number.isNaN(c)) { const g = ((t.dir === 1 ? X.h[i] : X.l[i]) - t.e) * t.dir; if (g > u.best) u.best = g; } }
    u.at = Math.max(u.at, m);
    return Math.max(0, Math.min(d, t.tr - u.best));   // (a Golden Breakout: its trailing stop)
  }
  /** the reading at minute m: room, factor, balances */
  read(m: number, S = ROOM_SET) {
    const eq = this.equity(m), low = Math.min(this.C, eq), line = Math.max(S.floor, (1 - S.pct) * this.hi), usd = low - line, room = (usd / this.hi) * 100;
    return { room, usd, f: roomFactor(room, S), bal: this.C, eq, hi: this.hi, line };
  }
}
/** the lot of a new trade: raw = all factors and the size multiplied, cap = the 3% limit in lots. null lot = not placed. idle = the finished trading days since the last new trade */
export function roomLot(raw: number, cap: number, play: number, R: ReturnType<RoomBook["read"]>, S = ROOM_SET, idle = 0): { lot: number | null; cut: boolean; idle?: boolean } {
  const dn = (x: number) => Math.floor(x * 100 + 1e-9) / 100, x = raw * R.f, cut = x > cap, l = dn(Math.min(x, cap));
  if (l >= 0.01) return { lot: l, cut };
  if (S.small && R.room <= S.small && R.room > 0 && idle >= S.idle) return { lot: 0.01, cut, idle: true };
  return { lot: R.room >= S.full || (S.small ? R.room > S.small : play === 4) ? 0.01 : null, cut };
}
/** in words, for the demo accounts' card and the log */
export const roomText = (q: RoomSaid) => `room ${q.room.toFixed(2)}% ($${Math.round(q.usd)}), factor ${q.f.toFixed(3)}, lot ${q.was.toFixed(2)} -> ${q.lot.toFixed(2)}`;
/** the trades of a line on which the rule acted, the newest first: smaller lots and trades not placed */
export type RoomRow = { key: string; s0: number; play: number; dir: number } & RoomSaid;
export const roomRows = (L: { T: STrade[]; refused: { t: PTrade; rm?: RoomSaid }[] }): RoomRow[] => [
  ...L.T.filter((t) => t.rmS && (t.rmS.f < 1 || t.rmS.idle)).map((t) => ({ key: t.key, s0: t.s0, play: t.play, dir: t.dir, ...t.rmS! })),
  ...L.refused.filter((x) => x.rm).map((x) => ({ key: x.t.key, s0: x.t.s0, play: x.t.play, dir: x.t.dir, ...x.rm! })),
].sort((a, b) => b.s0 - a.s0 || a.key.localeCompare(b.key));
