// 29 Dec: the server's copy of a product's switch runs (scripts/switch-snap.ts, worked out outside the website's process every few
// minutes) for the connector's product_switches tool. That tool worked every switch out inside the website: ~50 switches of 4 seconds
// one after the other, and the pages and the demo accounts' feed had no answer for five minutes (11:10 UTC). null = no copy that fits
// these switches, or older than 20 minutes (the same limit as the page's worker).
import { readFile, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { Run } from "./compute";
import type { CardProduct } from "./list";
import { decodeSnap, type SnapFile } from "./snap-format";

const DIR = process.env.SWITCH_SNAP_DIR || "C:\\sites\\data\\swsnap", MAX_AGE = 20 * 60_000;
export type SnapRuns = { f: string; at: string; readAt: string; base: Run; flips: Map<string, Run> };
const KEPT = new Map<string, { mt: number; runs: SnapRuns }>();

export async function snapRuns(p: CardProduct, f: object, maxAge = MAX_AGE): Promise<SnapRuns | null> {
  try {
    const file = `${DIR}/${p}.json.gz`, mt = (await stat(file)).mtimeMs;
    let k = KEPT.get(p);
    if (!k || k.mt !== mt) {
      const s = JSON.parse((await promisify(gunzip)(await readFile(file))).toString("utf8")) as SnapFile;
      k = { mt, runs: { f: s.f, at: s.at, readAt: s.readAt, ...decodeSnap(s) } }; KEPT.set(p, k);
    }
    return Date.now() - Date.parse(k.runs.at) < maxAge && k.runs.f === JSON.stringify(f) ? k.runs : null;
  } catch { return null; }
}
