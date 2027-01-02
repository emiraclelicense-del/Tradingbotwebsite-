import { timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { waitText } from "../../demo-accounts/wait-text";

// 24 Dec (demo accounts, Golden Breakout note part D): what a demo account EA copies. The site decides every trade (the same rows,
// lots and exits as the Golden Dashboard); the EA (GoldenFollow_EA) asks every few seconds and holds exactly the product's open
// trades at the lots of the page's Ladder line (the account card) from the trading day `from` on. Worked out every minute outside
// the website's process (scripts/demo-feed.ts, VPS task GoldenDemoFeed) and served here as it is.
//   GET /api/demo-feed?product=grid|signals|harvest|breakout&from=YYYY-MM-DD    header x-ea-token = EA_LOG_TOKEN. Read only.
// Plain text, one line per item, fields split by "|" (a trade key's own "|" are spaces):
//   H|1|worked out ms|data read at|last price minute ms|last price|product|line|from|line trades|line profit|step now
//   O|key|b/s|lot|entry|stop|target|part at target|target hit 0/1|lot still open|entry ms|play|chart
//     stop = the stop the page counts now (an M5-close stop: its emergency stop; past the first target: the runner stop);
//     target = where `part at target` of the lot is closed, $0.09 before the page's own (29 Dec, TARGET_BEFORE) (Strike 1, Guard 0.3, Run / Split 0.5; a Rebound on its 3-zone
//     target 1 at that target; a Golden Breakout 0 = no target, its stop trails)
//   C|key|b/s|lot|entry ms|entry|exit ms|exit price|result usd   (closed in the period: the EA closes what it still holds)
//     with a quarter (28 Dec note, part 2) this is the rest of the trade alone: result and exit without the quarter
//   Q|key|b/s|quarter lot|state|stop|first target ms|leaves at the latest ms|entry ms|entry   (hold a quarter; bots before v1.14 skip it)
//     state 1 / 0 = the first target is still to come and a quarter would be kept / not kept if it were reached now (stop and times
//     empty); H = held: its stop is the entry, it stays while this line is here
//   R|key|b/s|quarter lot|first target ms|entry|exit ms|exit price|result usd   (a quarter that has closed)
//   K|key|b/s|lot kept|stop|leaves at the latest ms|distance of the stop|kept since ms|entry ms|entry   (2 Jan 2027, one more day: bots before v1.21 skip it)
//     the trade stays over 16:45 New York: its stop is this one and follows the best price since then, no target, nothing else closes it
//   L|key|b/s|lot kept|kept since ms|price then|exit ms|exit price|result of the extra time usd   (a kept part that has left)
//   KD|trading day|16:45 ms|b/s/-|dollars in front needed|distance of the stop|part of a breakout|leaves at the latest ms   (this evening; only while the card is on)
//   RM|stop line at least|% under the highest closed balance|full lots from % room|power|% kept free|small|idle   (2 Jan 2027, the Room rule of Golden Harvest or Golden Grid is on:
//     bots before v1.21 skip RM and Z). small, idle (Golden Grid): over `small` % room a lot under 0.01 is placed with 0.01, at it or under it only one trade after `idle` trading days without one; 0 = off
//   Z|key|lot before the room factor, not rounded|3% limit in lots|distance of the stop that counts|b breakout, g all others|the page's factor   (one for each O line)
//     the O line's lot is the page's own; the bot from v1.21 works out its lot and the limit with its own balance, equity and highest closed balance
//   S|key|b/s|entry ms|reason   (not placed by the line: 7% side limit, Room: limit, Room: lot under 0.01, no stop, Account stop)
//   E|end
// 28 Dec (waiting orders, GoldenFollow v1.15; only with &wait=1 and only for a product named in <folder>/wait_on.txt, no file = off): the
// orders that can wait at the broker now, before the E line (golden-demos/waiting.ts), from a list at most WAIT_OLD seconds old (demo-accounts/wait-text.ts):
//   WH|seconds since the list was worked out|last price
//   W|key|b/s|lot|level|l/s limit or stop order|stop|target|part at target|quarter lot|quarter kept 1/0|play|chart|lot before the room factor|3% limit in lots|distance of the stop
//     (the last three only while the Room rule is on, as in the Z line; bots before v1.21 skip them)
//   D|key|until ms   (the page's candles have reached the level, its row is expected until then; 31 Dec: also every level of a list too old
//                    for orders, and a row the trades text does not know yet: a filled trade is held, no order waits)
//   N|key            (the row is there: the O, C and S lines say what the page did with it, none of them = the rules skip it)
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

/** the waiting-order lines of a product, "" = off or never whole.
 *  29 Dec: "the row is there" (N) only counts beside a trades text worked out after the list and from data as new: at 10:29:08 UTC the list knew the
 *  row of Reclaim M30, the trades text of some seconds before did not, and the Grid account closed a trade the page has.
 *  31 Dec (user): a late list must never close a trade. At 19:25:10 UTC on 30 Dec the site had been slow for half a minute, the newest list was 120
 *  seconds old and nothing was sent; the Harvest account took that as "no trade of the page" and closed Reclaim M2 8 seconds before its row came.
 *  Now: a list too old for orders sends its levels as D (hold what is filled, no order waits), and an N that does not count yet is a D too */
const lastList = new Map<string, string[]>();
async function waitLines(product: string, from: string, body: string): Promise<string> {
  try {
    const on = (await readFile(`${DIR}/wait_on.txt`, "utf8")).split(/[\s,]+/); if (!on.includes(product)) return "";
    const F = (await readFile(`${DIR}/wait_${product}.txt`, "utf8").catch(() => "")).trimEnd().split("\n"), whole = F[0].startsWith("WH|") && F.at(-1) === "WE|end";
    if (whole) lastList.set(product, F);
    const L = whole ? F : lastList.get(product); if (!L) return "";   // (not readable for a moment: the last whole one)
    return waitText(L, from, body.split("\n", 1)[0], Date.now());
  } catch { return ""; }
}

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
    const w = q.get("wait") === "1" ? await waitLines(product, from, body) : "", age = `A|${Math.round((Date.now() - st.mtimeMs) / 1000)}\n`;
    return plain(age + (w && body.endsWith("E|end\n") ? `${body.slice(0, -6)}${w}E|end\n` : body));
  } catch {
    return plain(`ERR|not worked out yet for ${product} from ${from}\n`, 503);
  }
}
