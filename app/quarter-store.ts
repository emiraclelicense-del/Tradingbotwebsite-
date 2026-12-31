// 28 Dec note, part 2: what the server keeps for "Hold a quarter", in two files beside the two site folders (C:\sites\data on the
// server). Server only.
//  - quarter-switch.json: the positions of the switch and from which trading day each one counts (quarter-switch.ts; no file = the
//    start as asked: Golden Grid, 6 hours with "day in plus" and "Day guard", from 30 December). Written by /api/quarter-switch
//  - quarter-tops.json: the highest day result of every closed trading day of the Golden Grid page (the Day guard's usual top), written
//    by each whole read of the rows, for the demo accounts' light copy, which holds only the rows of the last days
//  - swsnap\quarter-tops-now.json (31 Dec): the same with the switches of now on every day, for the pages' copies with only the last days;
//    written by the switch cards' program (scripts/switch-snap.ts), which works that run out anyway, outside the website's process
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Q_START, readQSw, type QSw } from "./golden-demos/quarter-switch";

const DIR = process.env.QUARTER_DIR || join(process.cwd(), "..", "data");
const SW = join(DIR, "quarter-switch.json"), TOPS = join(DIR, "quarter-tops.json"), TOPS_NOW = join(process.env.SWITCH_SNAP_DIR || join(DIR, "swsnap"), "quarter-tops-now.json");
const put = (file: string, x: unknown) => { writeFileSync(file + ".tmp", JSON.stringify(x)); renameSync(file + ".tmp", file); };

export function quarterSw(): QSw {
  try { return existsSync(SW) ? readQSw(JSON.parse(readFileSync(SW, "utf8"))) : Q_START; } catch { return Q_START; }
}
export const canStoreSw = () => existsSync(dirname(SW));
export const storeSw = (x: QSw) => put(SW, x);

export function quarterTops(now = false): Record<string, number> | undefined {
  try { const x = JSON.parse(readFileSync(now ? TOPS_NOW : TOPS, "utf8")) as Record<string, number>; return x && typeof x === "object" && Object.keys(x).length ? x : undefined; } catch { return undefined; }
}
let last = "";
export function storeTops(x: Record<string, number> | undefined) {
  if (!x || !Object.keys(x).length || !(process.env.NODE_ENV === "production" || process.env.QUARTER_DIR) || !existsSync(DIR)) return;
  const s = JSON.stringify(x); if (s === last) return;
  try { put(TOPS, x); last = s; } catch { /* tried again at the next read */ }
}
