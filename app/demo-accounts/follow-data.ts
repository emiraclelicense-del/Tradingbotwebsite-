// 28 Dec (point 10b), server side: the page's lines (the demo feed's files) and the EAs' records put together (app/demo-accounts/follow.ts);
// the Demo Accounts page and the dashboard read it from /api/demo-compare, the connector calls it directly.
import { readFile } from "node:fs/promises";
import { followRuns } from "./runs";
import { FOLLOW, compare, missedWhy, parseFeed, type Compare, type FollowP, type GfRow } from "./follow";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed";
export async function loadCompare(db: { from: (t: string) => any }, only?: FollowP, run?: string): Promise<{ list: Compare[]; error: string; runs: string[] }> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  // 2 Jan 2027: one run of the accounts (a start day), the one that goes on now unless another is asked for
  const runs = await followRuns(), from = run && runs.includes(run) ? run : runs[runs.length - 1];
  const rows: GfRow[] = [];
  for (let k = 0; k < 100; k++) {
    let q = db.from("trade_entries").select("ea_key,side,timeframe,result,profit_usd,demo_info").like("demo_info", only ? `GF|${only}|%` : "GF|%");
    q = q.order("ea_key", { ascending: true }).range(k * 1000, k * 1000 + 999);
    const { data, error } = await q;
    if (error) return { list: [], error: String(error.message), runs };
    rows.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  const now = Date.now();
  const list = await Promise.all(FOLLOW.filter((a) => !only || a.p === only).map(async (a) => {
    const text = await readFile(`${DIR}/${a.p}_${from}.txt`, "utf8").catch(() => "");
    return compare(a.p, text ? parseFeed(text) : null, rows, now, from, runs);
  }));
  // the reason of every missed trade: when its row reached the site (never fails the comparison)
  const row = (k: string) => k.split(" ").slice(0, 4).join("|"), miss = list.flatMap((c) => c.trades.filter((t) => t.state === "missed")), keys = [...new Set(miss.map((t) => row(t.key)))], came = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 150) {
    const { data } = await db.from("tv_trades").select("key,created_at").in("key", keys.slice(i, i + 150));
    for (const r of (data ?? []) as { key: string; created_at: string }[]) came.set(r.key, Date.parse(r.created_at));
  }
  for (const t of miss) if (!t.note) t.note = missedWhy(t.page!.t0, came.get(row(t.key)));
  return { list, error: "", runs };
}
