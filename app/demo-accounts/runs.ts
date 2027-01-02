// 2 Jan 2027 (team note, fresh start of the demo accounts), server side: the trading days on which the demo accounts started, the oldest first.
// C:\sites\data\demofeed\runs.txt (comma list) is written when an account start is made; without it there is the one start of 28 December 2026.
// The last one is the run that goes on now; the older ones stay readable.
import { readFile } from "node:fs/promises";
import { FOLLOW_FROM } from "./follow";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed";
export const readRuns = (x: string): string[] => { const l = [...new Set([FOLLOW_FROM, ...x.split(",").map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d > FOLLOW_FROM)])].sort(); return l; };
export const followRuns = async (): Promise<string[]> => readRuns(await readFile(`${DIR}/runs.txt`, "utf8").catch(() => ""));
