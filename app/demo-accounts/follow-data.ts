// 28 Dec (point 10b), server side: the page's lines (the demo feed's files) and the EAs' records put together (app/demo-accounts/follow.ts);
// the Demo Accounts page and the dashboard read it from /api/demo-compare, the connector calls it directly.
import { readFile } from "node:fs/promises";
import { FOLLOW, FOLLOW_FROM, compare, parseFeed, type Compare, type FollowP, type GfRow } from "./follow";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed";
export async function loadCompare(db: { from: (t: string) => any }, only?: FollowP): Promise<{ list: Compare[]; error: string }> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const rows: GfRow[] = [];
  for (let k = 0; k < 100; k++) {
    let q = db.from("trade_entries").select("ea_key,side,timeframe,result,profit_usd,demo_info").like("demo_info", only ? `GF|${only}|%` : "GF|%");
    q = q.order("ea_key", { ascending: true }).range(k * 1000, k * 1000 + 999);
    const { data, error } = await q;
    if (error) return { list: [], error: String(error.message) };
    rows.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  const now = Date.now();
  const list = await Promise.all(FOLLOW.filter((a) => !only || a.p === only).map(async (a) => {
    const text = await readFile(`${DIR}/${a.p}_${FOLLOW_FROM}.txt`, "utf8").catch(() => "");
    return compare(a.p, text ? parseFeed(text) : null, rows, now);
  }));
  return { list, error: "" };
}
