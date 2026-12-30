// Server only (30 Dec): what the site heard from the TradingView alerts, kept beyond the bridge. The bridge holds only its newest messages
// (about 2,000: some hours on a busy day), so limits told in the morning are no longer in it in the afternoon. Without this the site took
// such a chart for silent, and its limits were gone from the waiting orders. Kept in memory and in heard.json of the demo feed's folder (a
// restart of the website goes on from there). from = since when nothing was missed: older than that the site can not say an alert was silent.
import { readFileSync, renameSync, writeFileSync } from "node:fs";

export type HeardOut = { t: number; on: boolean; ev: string; pot: string; rel: string };
/** unix s: at = the last read of the bridge, from = heard without a gap since, last / gate = newest Golden Bounce message / gate alert of a chart */
export type HeardKeep = { at: number; from: number; last: Record<string, number>; gate: Record<string, number>; out: Record<string, HeardOut> };
const KEEP = 5 * 86400, G = globalThis as unknown as { __heard?: HeardKeep; __heardSaved?: number };
const FILE = `${process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed"}/heard.json`;

/** was = kept so far, seen = what the bridge holds now (from = its oldest message). Pure. After a gap (the bridge no longer reaches back to the
 *  last read) nothing older counts: a cancel may have been missed */
export function mergeHeard(was: HeardKeep | null, seen: HeardKeep): HeardKeep {
  if (!was || !(was.at >= seen.from)) return seen;
  const max = (a: Record<string, number>, b: Record<string, number>) => { const r = { ...a }; for (const [k, t] of Object.entries(b)) if (!(r[k] >= t)) r[k] = t; return r; };
  const out: Record<string, HeardOut> = {};
  for (const [k, x] of Object.entries(was.out)) if (x.t >= seen.at - KEEP) out[k] = x;
  for (const [k, x] of Object.entries(seen.out)) if (!(out[k]?.t > x.t)) out[k] = x;
  return { at: Math.max(was.at, seen.at), from: Math.min(was.from, seen.from), last: max(was.last, seen.last), gate: max(was.gate, seen.gate), out };
}

const ok = (x: unknown): x is HeardKeep => { const h = x as HeardKeep; return !!h && typeof h.at === "number" && typeof h.from === "number" && !!h.last && !!h.gate && !!h.out; };
/** the kept record with the bridge's messages of now added; written to the file at most once in 20 seconds (never fails the sync) */
export function keepHeard(seen: HeardKeep): HeardKeep {
  if (!G.__heard) try { const x: unknown = JSON.parse(readFileSync(FILE, "utf8")); if (ok(x)) G.__heard = x; } catch { /* the first time */ }
  const h = G.__heard = mergeHeard(G.__heard ?? null, seen);
  if (Math.abs(seen.at - (G.__heardSaved ?? 0)) >= 20) try { writeFileSync(`${FILE}.new`, JSON.stringify(h)); renameSync(`${FILE}.new`, FILE); G.__heardSaved = seen.at; } catch { /* no folder here */ }
  return h;
}
