// Golden Dashboard, section H "Zones" (Kaiser 18 Dec design), from the zones log: zones marked per chart and per day, reached %, and
// traded / skipped / missed / never reached / no script data by play and by chart (the connector's zones tool, the same function);
// the skipped and missed zones: the best move in the 4 hours after and how many would have reached the first target.
import { reasonOf, type Row } from "../golden-demos/engine";
import type { FourData } from "../golden-demos/four";
import { tradingDayOf } from "../trading-day";
import { ZONE_STATUS, zonesReport, type ZoneRow } from "../api/mcp/zones";

export const ZPLAYS = ["Bounce", "Break", "Rebound", "Reclaim"];
export function zonesData(zones: ZoneRow[], rows: Row[], four: FourData | undefined) {
  const rep = zonesReport(zones, rows, four, reasonOf, { plays: [0, 1, 2, 3] });
  const tfs = [...new Set(zones.map((z) => z.tf))].sort((a, b) => Number(a) - Number(b));
  const dayOf = (z: ZoneRow) => tradingDayOf(Date.parse(z.marked_at ?? new Date(z.zid).toISOString()));
  const days = [...new Set(zones.map(dayOf))].sort();
  const perChart = tfs.map((tf) => { const zs = zones.filter((z) => z.tf === tf); return { tf, n: zs.length, reached: zs.filter((z) => z.touched_at).length, perDay: days.length ? zs.length / days.length : 0 }; });
  const perDay = days.map((d) => ({ d, n: zones.filter((z) => dayOf(z) === d).length }));
  // the skipped and missed zones of each play: best move in the 4 hours after, and against the first target (a row's own target;
  // a zone without a row has no target to compare: counted apart)
  const byKey = new Map(rows.map((r) => [r.tk ?? r.key, r]));
  const after = ZPLAYS.map((name, p) => ({ p, name, skipped: { n: 0, moved: 0, sum: 0, withT: 0, hitT: 0 }, missed: { n: 0, moved: 0, sum: 0, withT: 0, hitT: 0 } }));
  for (const it of rep.items) {
    if (!it.ps.some(([, o]) => o.status === "SKIPPED" || o.status === "MISSED")) continue;
    for (const [p, o] of rep.full(it.z)) {
      if (o.status !== "SKIPPED" && o.status !== "MISSED") continue;
      const g = o.status === "SKIPPED" ? after[p].skipped : after[p].missed; g.n++;
      if (o.best_move_4h_usd != null) { g.moved++; g.sum += o.best_move_4h_usd; }
      const r = o.row_key ? byKey.get(o.row_key) : undefined, t1 = r?.xp?.t1?.px ?? null;
      if (t1 != null && o.entry != null && o.best_move_4h_usd != null) { g.withT++; if (o.best_move_4h_usd >= Math.abs(t1 - o.entry)) g.hitT++; }
    }
  }
  return { n: zones.length, reached: zones.filter((z) => z.touched_at).length, tfs, days, perChart, perDay, counts: rep.counts, byChart: rep.byChart, after, statuses: ZONE_STATUS, pricesTo: rep.pricesTo };
}
export type ZonesData = ReturnType<typeof zonesData>;

// the zones marked in [from, to) (YYYY-MM-DD, UTC; "" = open), read with a client that may read zone_log (the server's)
const ZCOLS = "key,symbol,tf,zid,dir,top,bottom,sl,marked_at,touched_at,out_at,mitigated_at,updated_at,touch_n,touches";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadZoneRows(db: { from: (t: string) => any }, from: string, to: string): Promise<ZoneRow[] | null> {
  const rows: ZoneRow[] = [];
  for (let i = 0; i < 80; i++) {
    let q = db.from("zone_log").select(ZCOLS).eq("symbol", "XAUUSD");
    if (from) q = q.gte("marked_at", `${from}T00:00:00Z`);
    if (to) q = q.lt("marked_at", `${to}T00:00:00Z`);
    const { data, error } = await q.order("zid").range(i * 1000, i * 1000 + 999);
    if (error) return null;
    rows.push(...((data ?? []) as ZoneRow[]).map((z) => ({ ...z, zid: Number(z.zid), dir: Number(z.dir), top: Number(z.top), bottom: Number(z.bottom), sl: z.sl == null ? null : Number(z.sl) })));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
