// 30 Dec (user): the balance of each product's demo account line at the start of every trading day since the accounts began (28 December),
// from the demo feed's own files (every closed trade of the line): the dashboard's one-day views start from it, so their 7% side limit, Ladder
// step and account stop are those of the demo accounts. Before, "Today" started again at $50,000 / $100,000, and the page left out a trade the
// demo account had taken. 2 Jan 2027: after a fresh start of the accounts its days start from the new balances (one file a start, runs.ts). A file that is not there or is being written: no balance, the day starts at the account as before.
import { readFile } from "node:fs/promises";
import { FOLLOW, FOLLOW_FROM } from "./demo-accounts/follow";
import { followRuns } from "./demo-accounts/runs";
import { addDay, tradingDayOf, tradingDayStart } from "./trading-day";
import type { DayStarts } from "./golden-demos/engine";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed";
const ACCT = { grid: 100000, signals: 50000, harvest: 50000, breakout: 50000 };

/** b = the closed balance at the start of the day, h = the highest closed balance before it (text = one feed file) */
export function startsOf(text: string, acct: number, now: number, from = FOLLOW_FROM): Record<string, { b: number; h: number }> | null {
  if (!text.endsWith("E|end\n")) return null;
  const ev: [number, number][] = [], out: Record<string, { b: number; h: number }> = {};
  for (const l of text.split("\n")) {
    const f = l.split("|"); if (f[0] !== "C" && f[0] !== "R") continue;   // C = a closed trade, R = its quarter
    const x = Number(f[6]), v = Number(f[8]); if (!(x > 0) || !Number.isFinite(v)) return null; ev.push([x, v]);
  }
  ev.sort((a, b) => a[0] - b[0]);
  let b = acct, h = acct, i = 0;
  for (let d = from, last = tradingDayOf(now), n = 0; d <= last && n < 4000; d = addDay(d, 1), n++) {
    for (const t = tradingDayStart(d); i < ev.length && ev[i][0] < t; i++) { b += ev[i][1]; if (b > h) h = b; }
    out[d] = { b: Math.round(b * 100) / 100, h: Math.round(h * 100) / 100 };
  }
  return out;
}
export async function dayStarts(now = Date.now()): Promise<DayStarts> {
  const out: DayStarts = {}, runs = await followRuns();
  await Promise.all(FOLLOW.map(async ({ p }) => {
    for (const [k, from] of runs.entries()) {
      const t = await readFile(`${DIR}/${p}_${from}.txt`, "utf8").catch(() => ""), s = t ? startsOf(t, ACCT[p], now, from) : null, z = runs[k + 1]; if (!s) continue;
      for (const d of Object.keys(s)) if (!z || d < z) (out[p] ??= {})[d] = s[d];
    }
  }));
  return out;
}
