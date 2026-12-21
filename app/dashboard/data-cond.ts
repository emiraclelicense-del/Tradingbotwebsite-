// Golden Dashboard, section E "Market conditions" (Kaiser 18 Dec design): the nine dots as a 3 x 3 map, the market's size before
// the day, tide, H1 ADX band, the day's run, H1 structure and the hours since its turn, aligned charts, zone size, the zone's touch
// count (zones log) and the H1 ATR band. The same code for the page and the connector's golden_dashboard section "conditions".
import { alignedAt, atrAt } from "../golden-demos/four";
import type { GoldenData } from "../golden-demos/engine";
import { closedOf, statOf, type CT, type Filters, type Prod } from "./model";
import type { Group } from "./data-time";

// the first number of a text (the row's stop can be "3645.906 · M5 close at $10: 3654.41")
const lead = (x: string) => { const m = /-?\d+(\.\d+)?/.exec(x ?? ""); return m ? Number(m[0]) : null; };
export const FROMS = ["Bull", "Bear", "Range"] as const;
// a dot: steady ("Bull") or changed in the 6 H1 candles before ("Bull→Bear" = came from Bull, Bear now)
export const dotParts = (dot: string): [string, string] | null => { if (!dot) return null; const [a, b] = dot.split("→"); return b ? [a, b] : [a, a]; };
export type DotBox = { from: string; now: string; dot: string; ts: CT[]; n: number; days: number; total: number; perTrade: number };

// zones log rows needed here: chart, zone id, the touch times
export type ZoneTouch = { tf: string; zid: number; touches: string | null };
const band = (v: number | null, cuts: number[], names: string[]) => { if (v == null || !Number.isFinite(v)) return "unknown"; let i = 0; while (i < cuts.length && v >= cuts[i]) i++; return names[i]; };
const ofKeys = (names: string[], labels?: string[]): [string, string][] => [...names.map((k, i) => [k, labels?.[i] ?? k] as [string, string]), ["unknown", "not known"]];
const groups = (ts: CT[], keys: [string, string][], of: (t: CT) => string): Group[] => keys.map(([k, label]) => ({ k, label, ts: ts.filter((t) => of(t) === k) }));
const terciles = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length < 3 ? null : [s[Math.floor(s.length / 3)], s[Math.floor((2 * s.length) / 3)]]; };

export function conditionsData(p: Prod, f: Filters, from: number, to: number, data: Pick<GoldenData, "four" | "d1">, zones: ZoneTouch[] | null) {
  const ts = closedOf(p, f, from, to, false), st = statOf(ts, null, f.cost), four = data.four;
  // ---- the nine dots, 3 x 3: rows = where the market came from, columns = where it is now ----
  const avg = st.n ? st.total / st.n : 0;
  const boxes: DotBox[] = FROMS.flatMap((a) => FROMS.map((b) => { const dot = a === b ? a : `${a}→${b}`, xs = ts.filter((t) => (t.r.h1s?.dot ?? "") === dot), total = xs.reduce((s, t) => s + t.v, 0);
    return { from: a, now: b, dot, ts: xs, n: xs.length, days: new Set(xs.map((t) => t.day)).size, total, perTrade: xs.length ? total / xs.length : 0 }; }));
  const noDot = ts.filter((t) => !t.r.h1s?.dot);

  // ---- the market's size before the day: the average daily range of the 5 trading days before, as % of the close before ----
  const d1 = data.d1 ?? {}, dk = Object.keys(d1).sort(), size = new Map<string, number>();
  for (let i = 5; i < dk.length; i++) { const prev = dk.slice(i - 5, i), c0 = d1[dk[i - 1]][3]; if (c0 > 0) size.set(dk[i], (prev.reduce((s, d) => s + (d1[d][1] - d1[d][2]), 0) / 5 / c0) * 100); }
  const sCut = terciles([...size.values()]);
  const sizeName = (pct: number | undefined) => (pct == null || !sCut ? "unknown" : pct < sCut[0] ? "quiet" : pct < sCut[1] ? "normal" : "wide");
  const marketSize = groups(ts, ofKeys(["quiet", "normal", "wide"], sCut ? [`Quiet (under ${sCut[0].toFixed(2)} %)`, `Normal (${sCut[0].toFixed(2)}-${sCut[1].toFixed(2)} %)`, `Wide (${sCut[1].toFixed(2)} % and more)`] : undefined), (t) => sizeName(size.get(t.day)));

  // ---- tide, ADX, the day's run, H1 structure, aligned charts ----
  const tide = groups(ts, ofKeys(["0", "1", "2", "3", "4"], ["Tide 0", "Tide 1", "Tide 2", "Tide 3", "Tide 4"]), (t) => (t.r.f4?.tide ? String(t.r.f4.tide.n) : "unknown"));
  const adx = groups(ts, ofKeys(["a", "b", "c", "d"], ["Under 20", "20-25", "25-30", "30 and more"]), (t) => band(t.r.h1s?.adx ?? null, [20, 25, 30], ["a", "b", "c", "d"]));
  const run = groups(ts, ofKeys(["a", "b", "c", "d", "e"], ["Under -2 ATR", "-2 to -1 ATR", "-1 to 1 ATR", "1 to 2 ATR", "2 ATR and more"]),
    (t) => { const r = t.r.f4?.tide?.run; return band(r == null ? null : r * t.dir, [-2, -1, 1, 2], ["a", "b", "c", "d", "e"]); });
  const struct = groups(ts, ofKeys(["with", "against"], ["H1 structure with the trade", "H1 structure against the trade"]), (t) => { const s = t.r.h1s?.st ?? 0; return !s ? "unknown" : s === t.dir ? "with" : "against"; });
  const turn = groups(ts, ofKeys(["a", "b", "c", "d"], ["0-1 h since the H1 turn", "2-3 h", "4-7 h", "8 h and more"]),
    (t) => { const tt = Date.parse(t.r.h1s?.turnT ?? ""); return band(Number.isFinite(tt) ? (t.t0 - tt) / 3600000 : null, [2, 4, 8], ["a", "b", "c", "d"]); });
  const alignedN = (t: CT) => (four ? alignedAt(four, t.t0, t.r.side).n : null);
  const aligned = groups(ts, ofKeys(Array.from({ length: 11 }, (_, i) => String(i)), Array.from({ length: 11 }, (_, i) => `${i} of 10 charts`)), (t) => { const n = alignedN(t); return n == null ? "unknown" : String(n); });

  // ---- the zone: size (entry to stop, $) and the touch count of the zone at the entry (zones log) ----
  const zsize = groups(ts, ofKeys(["a", "b", "c", "d", "e"], ["Under $5", "$5-10", "$10-15", "$15-25", "$25 and more"]),
    (t) => { const e = lead(t.r.entry), s = lead(t.r.stop); return band(e != null && s != null ? Math.abs(e - s) : null, [5, 10, 15, 25], ["a", "b", "c", "d", "e"]); });
  const zmap = new Map<string, string[]>();
  for (const z of zones ?? []) if (z.touches) zmap.set(`${z.tf}|${z.zid}`, z.touches.split(",").filter(Boolean));
  const touch = groups(ts, ofKeys(["1", "2", "3"], ["1st touch", "2nd touch", "3rd touch and more"]), (t) => {
    const tl = zmap.get(`${t.tf}|${Number(t.r.zid)}`); if (!tl) return "unknown";
    const n = tl.filter((x) => Date.parse(x) <= t.t0 + 60000).length; return n <= 0 ? "unknown" : n >= 3 ? "3" : String(n); });

  // ---- H1 ATR band: quiet / normal / wild by thirds of the H1 ATRs of the 60 days before the entry ----
  const atrKeys = four ? Object.keys(four.atr).map(Number).sort((a, b) => a - b) : [], cutsOf = new Map<string, number[] | null>();
  const atrBand = (t: CT) => {
    if (!four) return "unknown"; const a = atrAt(four, Math.floor(t.t0 / 1000)); if (a == null) return "unknown";
    let c = cutsOf.get(t.day);
    if (c === undefined) { const hi = Date.parse(`${t.day}T00:00:00Z`) / 1000, lo = hi - 60 * 86400; c = terciles(atrKeys.filter((k) => k >= lo && k < hi).map((k) => four.atr[String(k)])); cutsOf.set(t.day, c); }
    return !c ? "unknown" : a < c[0] ? "quiet" : a < c[1] ? "normal" : "wild"; };
  const atr = groups(ts, ofKeys(["quiet", "normal", "wild"], ["Quiet (lowest third)", "Normal (middle third)", "Wild (highest third)"]), atrBand);

  return { ts, st, avg, boxes, noDot, marketSize, tide, adx, run, struct, turn, aligned, zsize, touch, atr, zonesRead: zones != null };
}
export type CondData = ReturnType<typeof conditionsData>;

// the zones log (chart, zone id, touch times) for the touch count; null when it cannot be read
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadZoneTouches(db: { from: (t: string) => any }): Promise<ZoneTouch[] | null> {
  const out: ZoneTouch[] = [];
  for (let k = 0; k < 30; k++) {
    const { data, error } = await db.from("zone_log").select("tf,zid,touches").eq("symbol", "XAUUSD").not("touches", "is", null).order("zid").range(k * 1000, k * 1000 + 999);
    if (error) return out.length ? out : null;
    if (!data) break;
    out.push(...(data as ZoneTouch[]));
    if (data.length < 1000) break;
  }
  return out;
}
