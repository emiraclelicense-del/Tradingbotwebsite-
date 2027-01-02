// 30 Dec (team note): every change of a switch of Golden Grid, Golden Harvest and Golden Signals, with its minute. The list below is the
// change of 30 Dec; the changes made on the page (/api/switches, with the team's login) are kept on the server (switch-store.ts) and added.
// 31 Dec (team note): the pages, the Replay and the connector work out every trading day since 26 October 2026 with the switches as they are
// NOW: on = it counts on every day, off = on no day (the same as the figures "if on" / "if off" of the switch cards).
// The demo accounts go on as before: a change counts for the trades entered from its minute on, a trade entered before it keeps the rules
// of its own minute. Data marked asBooked (the demo feed, the Golden Breakouts' Golden Grid point, the connector's trades = booked) is
// worked out that way: the engine run gets the history of its switches as "tl" (bookedTl).
export type SwProduct = "grid" | "harvest" | "signals";
// k = "quarter" stands here for the log only: Hold a quarter has its own store (quarter-switch.ts) and counts from the next trading day.
// c = the card of the short board whose button made the change (none = the part's own button); note = what the log says about it
export type SwChange = { at: string; p: SwProduct; k: string; on: boolean; c?: string; note?: string };
// key -> [from (unix ms), on or off], the oldest first; the first entry (0) = how it was before the first change
export type SwTl = Record<string, [number, boolean][]>;

// the minute the switches of the note of 30 Dec count from (UTC)
export const SW30_LIVE = "2026-12-30T13:30:00Z";
// 31 Dec (team note): Wait for the retracement without its point 3, and on the signals of Golden Signals ("rws") and Golden Harvest too
export const RW31_LIVE = "2026-12-31T09:00:00Z";
// 31 Dec (team note): NY first hour release lets a Reclaim through in the dot Bear→Range too, as before in Bull→Range. The pages count it on
// every day since 26 October; the demo accounts (asBooked) for the trades entered from this minute on
export const NYR31_LIVE = "2026-12-31T11:30:00Z";
// 2 Jan 2027 (team note): Golden Harvest's Reclaim M5-M6 line at 0.45, its Golden Breakouts at $500 and the four lot cards with a guard: for the
// trades entered from Monday 4 January 04:00 PKT on; the lot card "Fourth day" of Golden Grid and Golden Harvest from the same minute
export const JAN4_LIVE = "2027-01-03T23:00:00Z";
// 2 Jan 2027 (team note, part B): Golden Harvest's "One more day for strong trades": a trade open at a 16:45 New York from this minute on
export const OMD_LIVE = "2027-01-03T23:00:00Z";
// 2 Jan 2027 (team note, file 2): the Room rule of Golden Harvest and its lots x 1.2
export const ROOM_LIVE = "2027-01-03T23:00:00Z";
// 2 Jan 2027 (team note, file 3): the same on the $100,000 account of Golden Grid: its four lot cards, One more day, the Room rule
export const GRID_LOT_LIVE = "2027-01-03T23:00:00Z", GRID_OMD_LIVE = "2027-01-03T23:00:00Z", GRID_ROOM_LIVE = "2027-01-03T23:00:00Z";
// 2 Jan 2027 (team note, file 5): the limit for Bounces with the size, on both accounts (never before the Room rule)
export const BSZ_LIVE = "2027-01-03T23:00:00Z";
const c30 = (p: SwProduct, on: string[], off: string[]): SwChange[] => [...on.map((k) => ({ at: SW30_LIVE, p, k, on: true })), ...off.map((k) => ({ at: SW30_LIVE, p, k, on: false }))];
export const SW_START: SwChange[] = [
  ...c30("grid", ["rw", "mt"], ["dtp", "bba", "qc", "qd", "qe"]),
  ...c30("harvest", ["rw", "mt"], ["dtp", "bba", "qc", "qd", "qe"]),
  ...c30("signals", [], ["qc", "qd", "qe"]),
  { at: RW31_LIVE, p: "signals", k: "rws", on: true },
  ...(["grid", "harvest"] as const).map((p): SwChange => ({ at: JAN4_LIVE, p, k: "day4", on: true })),
  ...["hrm45", "hbo5", "r24", "bo3", "m4l", "gx"].map((k): SwChange => ({ at: JAN4_LIVE, p: "harvest", k, on: true })),
  { at: OMD_LIVE, p: "harvest", k: "omd", on: true },
  ...["room", "size"].map((k): SwChange => ({ at: ROOM_LIVE, p: "harvest", k, on: true })),
  ...["r24", "bo3", "m4l", "gx"].map((k): SwChange => ({ at: GRID_LOT_LIVE, p: "grid", k, on: true })),
  { at: GRID_OMD_LIVE, p: "grid", k: "omd", on: true }, { at: GRID_ROOM_LIVE, p: "grid", k: "room", on: true },
  ...(["grid", "harvest"] as const).map((p): SwChange => ({ at: BSZ_LIVE, p, k: "bsz", on: true })),
];

const okChange = (x: unknown): x is SwChange => { const c = x as SwChange; return !!c && Number.isFinite(Date.parse(c.at)) && (c.p === "grid" || c.p === "harvest" || c.p === "signals") && typeof c.k === "string" && /^[a-z0-9]{1,8}$/i.test(c.k) && typeof c.on === "boolean"; };
export const readChanges = (x: unknown): SwChange[] => (Array.isArray(x) ? x.filter(okChange).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : []);
export const allChanges = (own: SwChange[] | undefined): SwChange[] => [...SW_START, ...(own ?? [])];

/** the switches of a product as they are now: `f` = the board of the code, with the changes made on the page */
export function nowSw<T extends object>(p: SwProduct, own: SwChange[] | undefined, f: T): T {
  const L = (own ?? []).filter((c) => c.p === p && c.k in f); if (!L.length) return f;
  const o = { ...f } as Record<string, unknown>; for (const c of L) o[c.k] = c.on; return o as T;
}
/** the history an engine run books its trades with: only the switches that changed and stand in `f` as they are now (one set another way
 *  for a what-if counts for every trade) */
export function bookedTl(p: SwProduct, own: SwChange[] | undefined, f: object, board: object): SwTl | null {
  const out: SwTl = {}, now = nowSw(p, own, board) as Record<string, unknown>;
  for (const c of allChanges(own)) { if (c.p !== p || c.k === "quarter") continue; const l = (out[c.k] ??= [[0, !c.on]]), t = Date.parse(c.at); if (l[l.length - 1][1] !== c.on) l.push([t, c.on]); }
  for (const k of Object.keys(out)) if ((f as Record<string, unknown>)[k] !== now[k] || out[k].length < 2) delete out[k];
  return Object.keys(out).length ? out : null;
}
export const tlAt = (l: [number, boolean][], ms: number) => { let r = l[0][1]; for (const [t, on] of l) if (t <= ms) r = on; return r; };
/** a board's switches at the entry of a trade */
export function swAt<T extends object>(f: T, tl: SwTl | null | undefined, ms: number): T {
  if (!tl) return f;
  const o = { ...f } as Record<string, unknown>; for (const [k, l] of Object.entries(tl)) o[k] = tlAt(l, ms); return o as T;
}
/** since when a switch is as it is now (null = not changed since the list began) */
export const sinceOf = (p: SwProduct, own: SwChange[] | undefined, k: string): string | null => { const L = allChanges(own).filter((c) => c.p === p && c.k === k); return L.length ? L[L.length - 1].at : null; };
/** the changes made on the page and how the trades are worked out: asBooked = each one with the switches of its own minute, else all with those of now */
export type SwData = { swl?: SwChange[]; asBooked?: boolean };
/** a product's switches: the board now (with `ov` set on top: a what-if), with asBooked also the history of the rest */
export function swOf<T extends object>(p: SwProduct, d: SwData, board: T, ov: object = {}): T & { tl: SwTl | null } {
  const f = { ...nowSw(p, d.swl, board), ...ov } as T; return { ...f, tl: d.asBooked ? bookedTl(p, d.swl, f, board) : null };
}
/** a set of switches with some set another way for every trade: their history is left out */
export function withSw<T extends { tl?: SwTl | null }>(f: T, ov: object): T {
  const tl = f.tl ? Object.fromEntries(Object.entries(f.tl).filter(([k]) => !(k in ov))) : null; return { ...f, ...ov, tl: tl && Object.keys(tl).length ? tl : null };
}
