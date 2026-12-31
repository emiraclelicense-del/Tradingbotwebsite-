// The Golden Replay data (22 Dec, items 8 and 9), shared by GET /api/replay and the connector's replay tool: the data of the Golden Replay page, in the shapes of the team's replay page.
//   ?part=days                 the trading days from 26 Oct: [day, start minute, end minute, taken, result (lot used, after cost),
//                              wins, losses, skipped]; minutes = unix minutes, the day from 18:00 to 16:58 New York
//   ?part=candles&week=Monday  the gold 1-minute candles of that trading week: [unix minute, open, high, low, close, tick volume]
//   ?part=trades&week=Monday   the Golden Grid rows (taken and skipped) of that trading week: a header row, then one array a row
//   &sw=key:0,key:1            (days / trades) the Golden Grid with these switches turned off (0) or on (1), for "with / without"
// The rows are the Golden Grid page's (its switches as the page opens, the Golden Map exit, the lot used); worked out on the
// server's kept copy of the Golden data and kept a minute.
import { gunzipSync } from "zlib";
import { COST, GRID_SW, gridSw, PLAYS, addKm, computeGolden, num, reasonOf, rowMapExitMs, tfLabel, type GoldenData, type Row } from "../../golden-demos/engine";
import { goldenSnap, swNow } from "../../golden-snapshot";
import { switchMark } from "../../switch-store";
import { tradingDayOf, tradingDayStart } from "../../trading-day";
import { weekCandles } from "./candles";
import { qAt } from "../../golden-demos/quarter";
import { qzOf } from "../../golden-demos/quarter-switch";

const FROM = "2026-10-26";
export const HEAD = ["id", "day", "play", "chart", "side", "entryMin", "entry", "stop", "target", "targetMin", "exitMin", "exit", "exitUsed", "result1lot", "lot", "run", "strike", "guard", "taken", "skip", "dot", "h1adx", "h4adx", "tide", "dayRun", "m5stop", "how", "switch"];
export type Built = { mark: string; at: number; readAt: string; days: (string | number)[][]; byWeek: Map<string, (string | number | null)[][]>; t1Open: Set<string> };
const kept = ((globalThis as { __replayRows?: Map<string, Built> }).__replayRows ??= new Map());
const BOOL_SW = Object.entries(GRID_SW).filter(([, v]) => typeof v === "boolean").map(([k]) => k);

const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };
export const mondayOf = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const rN = (n: number) => (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v * n) / n);
const r2 = rN(1000), c2 = rN(100), d1 = rN(10);   // prices / results 3 places; target and exit 2 places, ADX and tide run 1 place (as the team's files)
const minOf = (iso?: string) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? Math.floor(t / 60000) : null; };

export function parseSw(q: string | null): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const p of (q ?? "").split(",")) { const [k, v] = p.split(":"); if (BOOL_SW.includes(k) && (v === "0" || v === "1")) out[k] = v === "1"; }
  return out;
}

// the builds running now (one per switch set: a "days" and a "trades" call at the same moment share it)
const running = ((globalThis as { __replayRun?: Map<string, Promise<Built>> }).__replayRun ??= new Map());
// Speed (user 23 Dec): a kept copy up to 3 minutes old is answered as it is; one up to 15 minutes old is answered at once while the new one
// is worked out behind it (the engine takes about 3 s and holds the server meanwhile); older or none = wait for the new one
// asBooked (31 Dec, the connector's trades = booked): each trade with the switches of its own minute; else all with those of now. A copy kept
// from before a switch was turned is not used any more
export async function build(sw: Record<string, boolean>, asBooked = false): Promise<Built> {
  const key = `${asBooked ? "booked" : ""}${JSON.stringify(sw)}`, y = kept.get(key), x = y?.mark === switchMark() ? y : undefined;
  if (x && Date.now() - x.at < 3 * 60_000) return x;   // the replay plays closed trades: 3 minutes is fresh enough
  let run = running.get(key);
  if (!run) { run = make(sw, key, asBooked).finally(() => running.delete(key)); running.set(key, run); }
  if (x && Date.now() - x.at < 15 * 60_000) { run.catch(() => {}); return x; }
  return run;
}

async function make(sw: Record<string, boolean>, key: string, asBooked: boolean): Promise<Built> {
  const x = kept.get(key), mark = switchMark();
  const snap = await goldenSnap({ maxAgeMs: 90_000 });
  if (x && x.mark === mark && x.readAt === snap.readAt && Date.now() - x.at < 60_000) return x;
  const data = { ...(JSON.parse(gunzipSync(snap.body).toString("utf8")) as GoldenData), ...swNow(), asBooked };
  if (!data || !Array.isArray(data.script) || data.error) throw new Error(data?.error || "no data");
  addKm(data.km, data.seen);
  const g = computeGolden({ ...data, live: [] }, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false, ...gridSw(data, sw), qz: qzOf(data) });
  const dayAgg = new Map<string, { n: number; usd: number; won: number; lost: number; sk: number }>(), byWeek = new Map<string, (string | number | null)[][]>();
  const nowMin = Math.floor(Date.now() / 60000), t1Open = new Set<string>();
  for (const r of g.all as Row[]) {
    const x = r.rl; if (!x) continue;
    const t0 = Date.parse(x.t0); if (!Number.isFinite(t0)) continue;
    const day = tradingDayOf(t0); if (day < FROM) continue;
    const a = dayAgg.get(day) ?? { n: 0, usd: 0, won: 0, lost: 0, sk: 0 }; dayAgg.set(day, a);
    const lot = g.lotOf(r), taken = !!x.inR, closed = r.map != null && x.pl != null;
    // 28 Dec note, part 2 (hold a quarter): the result holds the quarter; its money is on the trading day it closed
    const qm = r.q ? qAt(r.q, num(r.entry)!, r.side.toLowerCase() === "buy" ? 1 : -1, lot) : null, qOther = qm?.made != null && r.q!.day !== day ? qm.made : null;
    if (taken) { a.n++; if (closed) { const v = (r.map! - COST) * lot; a.usd += v - (qOther ?? 0); if (qOther != null) { const o = dayAgg.get(r.q!.day) ?? { n: 0, usd: 0, won: 0, lost: 0, sk: 0 }; o.usd += qOther; dayAgg.set(r.q!.day, o); } if (v > 0) a.won++; else if (v < 0) a.lost++; } } else a.sk++;
    if (!closed) continue;   // the replay plays closed trades (an open trade has no exit yet)
    const dir = r.side.toLowerCase() === "buy" ? 1 : -1, t1 = r.xp?.t1;
    // "Stop (M5 close)": Bounce / Break M1-M6 by their stop; Rebound / Reclaim M1-M6 only when the script traded the zone (a zone
    // the script did not trade has no M5-close stop of its own), as in the team's replay files
    const m5 = r.play >= 2 ? r.res !== "notraded" && r.exitSub.some((s) => /100p on M5 close/.test(s)) : /M5 close/.test(r.stop);
    const row = [r.tk ?? r.key, day, PLAYS[r.play].replace("Golden ", ""), tfLabel(r.tf), dir, Math.floor(t0 / 60000), r2(num(r.entry)), r2(r.es != null && num(r.entry) != null ? num(r.entry)! - dir * r.es : leadNum(r.stop)),
      c2(t1?.px ?? null), t1?.hit ? minOf(t1.t) : null, Math.floor(rowMapExitMs(r) / 60000), c2(r.mx?.px ?? null), r.mx?.used ?? "Run", r2(r.map), Math.round(lot * 100) / 100,
      r2(x.pl), r2(x.sk ?? null), r2(x.gd ?? r.gdx?.v ?? null), taken ? 1 : 0, taken ? "" : reasonOf(r) ?? "", r.h1s?.dot ?? null, d1(r.h1s?.adx ?? null), d1(g.h4Show(t0) ?? null),
      r.f4?.tide?.n ?? null, d1(r.f4?.tide?.run ?? null), m5 ? 1 : 0, r.mapHow ?? "", null as string | null];
    row[27] = [r.qd?.on ? r.qd.line : "", r.sc?.on && r.sc.d ? "Second close" : "", r.bt?.on && r.bt.d ? "Bounce target" : "", r.rt?.on && r.rt.d ? "Reclaim target" : "", r.t4 === "rel" ? "Tide 4 release" : "", r.nyr === "rel" ? "NY first hour release" : "", r.a1?.on ? "Rebound 3-zone target" : "", r.q && qm ? `Quarter ${qm.l.toFixed(2)} lot ${r.q.why === "open" ? "still held" : `kept to ${new Date(r.q.m * 60000).toISOString().slice(5, 16).replace("T", " ")} UTC at ${r.q.px.toFixed(2)}`}` : ""].filter(Boolean).join(", ") || null;
    // a Break's first-target minute is not always known (reached, its time not sent; or a skipped zone): found on the 1-minute
    // candles when the week is asked for, as in the team's replay files
    if (r.play === 1 && t1 && t1.px != null && t1.hit !== false && row[9] == null) t1Open.add(String(row[0]));
    const w = mondayOf(day), list = byWeek.get(w) ?? []; list.push(row); byWeek.set(w, list);
  }
  const days = [...dayAgg.entries()].sort((p, q) => p[0].localeCompare(q[0])).map(([d, a]) => {
    const s0 = Math.floor(tradingDayStart(d) / 60000);
    return [d, s0 + 60, Math.min(s0 + 1438, nowMin), a.n, Math.round(a.usd), a.won, a.lost, a.sk];
  }).filter((d) => (d[1] as number) <= nowMin);
  for (const l of byWeek.values()) l.sort((p, q) => (p[5] as number) - (q[5] as number));
  const out = { mark, at: Date.now(), readAt: snap.readAt, days, byWeek, t1Open };
  kept.set(key, out);
  return out;
}


// the rows of one trading week (Monday) with a Break's first-target minute found on the 1-minute candles when it was not sent
export async function weekTrades(b: Built, week: string) {
  let rows = b.byWeek.get(week) ?? [];
  if (rows.some((x) => b.t1Open.has(String(x[0])))) {
    const K = await weekCandles(week).catch(() => null);
    if (K) rows = rows.map((x) => {
      if (!b.t1Open.has(String(x[0]))) return x;
      const dir = x[4] as number, tg = x[8] as number, a = x[5] as number, z = x[10] as number;
      const c = K.find((k) => k[0] >= a && k[0] <= z && (dir > 0 ? k[2] >= tg : k[3] <= tg));
      const y = [...x]; y[9] = c ? c[0] : null; return y;
    });
  }
  return rows;
}
