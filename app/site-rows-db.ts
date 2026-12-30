// Server only (28 Dec, late entries): the rows the site writes itself (golden-demos/site-rows.ts; 29 Dec: Golden Rebound and Golden
// Reclaim, golden-demos/rr-rows.ts), worked out once for every new gold 1-minute
// candle (and every 15 seconds, for a zone or a gate that came in between) and kept for the trading day. Called by the sync of the
// TradingView rows (/api/tv-sync), which writes them where no row of the script is stored. SITE_ROWS=0 on the server turns it off.
// 30 Dec: also the backup of the Golden Bounce alerts (golden-demos/bounce-own.ts), only for a chart whose alert is silent, and the list of
// the silent alerts for the pages. A file bounce_own_off.txt in the demo feed's folder turns the backup off (the list goes on).
import { existsSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayRanges, goldCandles } from "./day-ranges";
import { siteRows, type SiteRow, type Touches } from "./golden-demos/site-rows";
import { quietAlerts, type AlertWatch, type Quiet } from "./golden-demos/alert-watch";
import { ownBounce, type Heard } from "./golden-demos/bounce-own";
import type { Px } from "./golden-demos/h1";
import { rrRows, type RrState } from "./golden-demos/rr-rows";
import type { WGate } from "./golden-demos/waiting";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "./trading-day";
import { zonesNow } from "./waits";

const AGAIN = 15000, LATE = 10 * 60000, DAY = 1440, SPARE = 5 * DAY;
type Full = Px & { o: Float64Array };
type State = { day: string; to: number; m1: number; ran: number; px: Full | null; built: number; bounce: Map<string, SiteRow>; own: Map<string, SiteRow>; brk: SiteRow[]; touches: Touches; rr: Map<string, SiteRow>; rrZones: Map<string, RrState>; trend: number | null; busy: Promise<SiteRow[]> | null };
type Armed = Record<string, { pot: string; rel: string }>;
const G = globalThis as unknown as { __siteRows?: State; __alertWatch?: AlertWatch & { armed: Armed }; __breakLate?: Quiet[] };
const OFF = `${process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed"}/bounce_own_off.txt`, FRESH = 5 * 60000;

/** the charts whose Golden Break alert has not reported a trade of the site (set by the sync, which reads the stored rows) */
export function noteBreaks(late: Quiet[]) { G.__breakLate = late; }
/** the silent alerts as the last run found them (null: this server has not looked in the last five minutes) */
export const alertWatch = (): AlertWatch | null => { const w = G.__alertWatch; return w && Date.now() - w.at < FRESH ? { at: w.at, own: w.own, list: [...w.list, ...(G.__breakLate ?? []).filter((x) => traded(tradingDayEnd(tradingDayOf(x.since * 1000)) / 60000) > 75)] } : null; };
// minutes with a candle since minute m (after a holiday the script speaks only once the market is open again)
function traded(m: number) { const s = G.__siteRows; if (!s?.px) return 0; let n = 0; for (let i = Math.max(0, m - s.px.pb); i < s.to - s.px.pb && n <= 75; i++) if (!Number.isNaN(s.px.c[i])) n++; return n; }
/** for the waiting orders (app/waits.ts): the Bounce limits the script has out, but for a chart whose alert is silent the zone the site says
 *  would have them now (what that alert told last may be long gone) */
export const armedNow = (script: Armed): Armed => {
  const w = G.__alertWatch; if (!w || !w.own || Date.now() - w.at > 90000) return script;
  const quiet = new Set(w.list.filter((x) => x.kind === "bounce").map((x) => x.tf));
  return quiet.size ? { ...Object.fromEntries(Object.entries(script).filter(([k]) => !quiet.has(k.split("|")[2]))), ...w.armed } : script;
};

// the candles as arrays by minute; after the first time only the last two days are written again (all of them once an hour)
function toPx(s: State, rows: { t: string; o: number; h: number; l: number; c: number }[]): number {
  const M = (t: string) => Math.floor(Date.parse(t) / 60000), last = M(rows[rows.length - 1].t), now = Date.now();
  let px = s.px;
  if (!px || now - s.built > 3600000 || last - px.pb >= px.c.length || M(rows[0].t) !== px.pb) {
    const pb = M(rows[0].t), mk = () => new Float64Array(last - pb + 1 + SPARE).fill(NaN);
    px = s.px = { pb, o: mk(), h: mk(), l: mk(), c: mk() }; s.built = now;
    for (const x of rows) { const i = M(x.t) - pb; px.o[i] = Number(x.o); px.h[i] = Number(x.h); px.l[i] = Number(x.l); px.c[i] = Number(x.c); }
  } else for (let k = rows.length - 1; k >= 0; k--) { const x = rows[k], m = M(x.t), i = m - px.pb; if (m < last - 2 * DAY) break; px.o[i] = Number(x.o); px.h[i] = Number(x.h); px.l[i] = Number(x.l); px.c[i] = Number(x.c); }
  return last;
}

/** may this row be written when nothing is stored: only when its level was reached a moment ago (never a trade of hours ago after a restart or
 *  a new version: the script's own row brings that one) */
export const siteRowNow = (r: SiteRow) => Date.now() - Date.parse(r.opened_at) < LATE;
/** the site's rows of the trading day; armed = the Bounce keys the script has limits out for or has filled, busy = the charts with a Bounce trade or limits */
export async function todaysSiteRows(db: SupabaseClient, gates: Record<string, WGate>, armed: Record<string, unknown>, busy: Set<string>, heard: Heard): Promise<SiteRow[]> {
  if (process.env.SITE_ROWS === "0") return [];
  const s = (G.__siteRows ??= { day: "", to: 0, m1: 0, ran: 0, px: null, built: 0, bounce: new Map(), own: new Map(), brk: [], touches: new Map(), rr: new Map(), rrZones: new Map(), trend: null, busy: null });
  if (s.busy) return s.busy;
  const work = async () => {
    const all = () => [...s.bounce.values(), ...s.own.values(), ...s.brk, ...s.rr.values()];
    const { data } = await db.from("m1_candles").select("t").eq("symbol", "XAUUSD").order("t", { ascending: false }).limit(1);
    const m1 = data?.[0]?.t ? Math.floor(Date.parse(String(data[0].t)) / 60000) : 0;
    if (!m1 || (m1 === s.m1 && Date.now() - s.ran < AGAIN)) return all();
    const [rows, zones] = await Promise.all([goldCandles(db), zonesNow(db, 1000)]); if (!rows.length) return all();
    const to = toPx(s, rows) + 1, day = tradingDayOf((to - 1) * 60000), fresh = s.day !== day;
    if (fresh) { s.bounce.clear(); s.own.clear(); s.brk = []; s.to = 0; s.touches.clear(); s.rr.clear(); s.rrZones.clear(); s.trend = null; }
    // the daily trend of Golden Flow V1 (from the days before: once a trading day)
    if (s.trend == null) s.trend = await dayRanges(db, true).then((x) => x.days[day]?.t ?? null, () => null);
    // the first time of a trading day (or after a restart) the Golden Break rows of the last five days too (one already stored goes on;
    // one of a day that closed early ends with the first candle of the next one). A Bounce only when its level was reached in the last minutes
    const start = Math.floor(tradingDayStart(day) / 60000), fromK = fresh ? start - 5 * DAY : start, from = s.to ? Math.max(s.to - 2, start) : Math.max(to - 5, start);
    const px: Px = { pb: s.px!.pb, o: s.px!.o.subarray(0, to - s.px!.pb), h: s.px!.h.subarray(0, to - s.px!.pb), l: s.px!.l.subarray(0, to - s.px!.pb), c: s.px!.c.subarray(0, to - s.px!.pb) };
    const got = siteRows(px, [...zones.values()], gates, armed, (k) => s.bounce.has(k), from, to, undefined, fromK, busy, s.touches);
    for (const r of got) if (r.key.startsWith("BGXI|")) s.bounce.set(r.key, r);
    s.brk = got.filter((r) => r.key.startsWith("GBRK|"));
    for (const r of rrRows(px, [...zones.values()], from, to, () => s.trend, s.rrZones)) if (!s.rr.has(r.key)) s.rr.set(r.key, r);
    // the backup and the silent alerts (never fails the other rows)
    try {
      const x = ownBounce(px, [...zones.values()], gates, heard, start, to, Date.now() / 1000), own = !existsSync(OFF);
      if (own) for (const r of x.rows) if (!s.own.has(r.key) && !s.bounce.has(r.key)) s.own.set(r.key, r);
      G.__alertWatch = { at: Date.now(), own, armed: x.armed, list: quietAlerts(px, [...zones.values()], { ...Object.fromEntries(Object.entries(heard.gate ?? {}).map(([k, t]) => [k, { t }])), ...gates }, x.silent, to) };
    } catch (e) { console.error("bounce backup:", e instanceof Error ? e.message : e); }
    s.day = day; s.to = to; s.m1 = m1; s.ran = Date.now();
    return all();
  };
  s.busy = work().finally(() => { s.busy = null; });
  return s.busy;
}
