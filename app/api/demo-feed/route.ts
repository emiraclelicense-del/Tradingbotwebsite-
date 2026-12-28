import { timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

// 24 Dec (demo accounts, Golden Breakout note part D): what a demo account EA copies. The site decides every trade (the same rows,
// lots and exits as the Golden Dashboard); the EA (GoldenFollow_EA) asks every few seconds and holds exactly the product's open
// trades at the lots of the page's Ladder line (the account card) from the trading day `from` on. Worked out every minute outside
// the website's process (scripts/demo-feed.ts, VPS task GoldenDemoFeed) and served here as it is.
//   GET /api/demo-feed?product=grid|signals|harvest|breakout&from=YYYY-MM-DD    header x-ea-token = EA_LOG_TOKEN. Read only.
// Plain text, one line per item, fields split by "|" (a trade key's own "|" are spaces):
//   H|1|worked out ms|data read at|last price minute ms|last price|product|line|from|line trades|line profit|step now
//   O|key|b/s|lot|entry|stop|target|part at target|target hit 0/1|lot still open|entry ms|play|chart
//     stop = the stop the page counts now (an M5-close stop: its emergency stop; past the first target: the runner stop);
//     target = where `part at target` of the lot is closed (Strike 1, Guard 0.3, Run / Split 0.5; a Rebound on its 3-zone
//     target 1 at that target; a Golden Breakout 0 = no target, its stop trails)
//   C|key|b/s|lot|entry ms|entry|exit ms|exit price|result usd   (closed in the period: the EA closes what it still holds)
//     with a quarter (28 Dec note, part 2) this is the rest of the trade alone: result and exit without the quarter
//   Q|key|b/s|quarter lot|state|stop|first target ms|leaves at the latest ms|entry ms|entry   (hold a quarter; bots before v1.14 skip it)
//     state 1 / 0 = the first target is still to come and a quarter would be kept / not kept if it were reached now (stop and times
//     empty); H = held: its stop is the entry, it stays while this line is here
//   R|key|b/s|quarter lot|first target ms|entry|exit ms|exit price|result usd   (a quarter that has closed)
//   S|key|b/s|entry ms|reason   (not placed by the line: 7% side limit, no stop, Account stop)
//   E|end
// The age line: A|seconds since it was worked out (the EA opens nothing new on an old answer).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed";
const PRODS = ["grid", "signals", "harvest", "breakout"];

function tokenOk(given: string | null, expected: string) {
  if (!given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
const plain = (t: string, status = 200) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export async function GET(request: Request) {
  const token = process.env.EA_LOG_TOKEN;
  if (!token) return plain("ERR|EA_LOG_TOKEN not set on the server\n", 500);
  if (!tokenOk(request.headers.get("x-ea-token"), token)) return plain("ERR|bad token\n", 401);
  const q = new URL(request.url).searchParams, product = q.get("product") ?? "", from = q.get("from") ?? "";
  if (!PRODS.includes(product)) return plain("ERR|product = grid, signals, harvest or breakout\n", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return plain("ERR|from = the trading day the account started, YYYY-MM-DD\n", 400);
  const file = `${DIR}/${product}_${from}.txt`;
  try {
    const [body, st] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    return plain(`A|${Math.round((Date.now() - st.mtimeMs) / 1000)}\n${body}`);
  } catch {
    return plain(`ERR|not worked out yet for ${product} from ${from}\n`, 503);
  }
}
