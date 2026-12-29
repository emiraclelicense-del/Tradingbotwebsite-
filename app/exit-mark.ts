// 29 Dec (a trade closed in the demo account stood open on the page for some minutes): an exit the page works out from the 1-minute
// candles (an M5 close, a touch, the runner) changes no TradingView row, so the rows' mark (tv-mark.ts) stayed the same and an open
// page kept its older copy until the next row. The demo accounts' feed (scripts/demo-feed.ts) works the exits out with every candle: this
// reads its files and gives the candle minute a page's copy must reach to show the newest exit or first target (0 = nothing new seen).
import { readdirSync, readFileSync, statSync } from "node:fs";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed", FILE = /^(grid|signals|harvest|breakout)_\d{4}-\d{2}-\d{2}\.txt$/;
type Seen = { at: number; min: number; files: Record<string, { mt: number; sig: string }> };
const g = globalThis as { __exitMark?: Seen };

/** what candles alone can change in a feed text: the closed trades and the open ones past their first target; and its newest candle's minute */
export function exitSig(text: string): { sig: string; min: number } {
  const k: string[] = []; let min = 0;
  for (const l of text.split("\n")) {
    const f = l.split("|");
    if (f[0] === "H") min = Math.floor(Number(f[4]) / 60000) || 0;
    else if (f[0] === "C") k.push(`C${f[1]}`);
    else if (f[0] === "O" && f[8] === "1") k.push(`T${f[1]}`);
  }
  return { sig: k.sort().join(";"), min };
}

export function exitMin(): number {
  const s = (g.__exitMark ??= { at: 0, min: 0, files: {} }), now = Date.now();
  if (now - s.at < 3000) return s.min;   // one look every 3 seconds for all pages together
  s.at = now;
  try {
    for (const n of readdirSync(DIR)) {
      if (!FILE.test(n)) continue;
      const mt = statSync(`${DIR}/${n}`).mtimeMs, was = s.files[n];
      if (now - mt > 300_000 || was?.mt === mt) continue;   // an old start day's file, or not written since
      const text = readFileSync(`${DIR}/${n}`, "utf8"); if (!text.endsWith("E|end\n")) continue;
      const x = exitSig(text);
      if (was && was.sig !== x.sig && x.min > s.min) s.min = x.min;
      s.files[n] = { mt, sig: x.sig };
    }
  } catch { /* no feed on this server (Vercel, a local run): as before */ }
  return s.min;
}
