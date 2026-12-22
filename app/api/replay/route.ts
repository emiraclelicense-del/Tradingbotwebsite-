// GET /api/replay (Kaiser 22 Dec, items 8 and 9): the data of the Golden Replay page, in the shapes of Kaiser's replay page.
//   ?part=days                 the trading days from 26 Oct: [day, start minute, end minute, taken, result (lot used, after cost),
//                              wins, losses, skipped]; minutes = unix minutes, the day from 18:00 to 16:58 New York
//   ?part=candles&week=Monday  the gold 1-minute candles of that trading week: [unix minute, open, high, low, close, tick volume]
//   ?part=trades&week=Monday   the Golden Grid rows (taken and skipped) of that trading week: a header row, then one array a row
//   &sw=key:0,key:1            (days / trades) the Golden Grid with these switches turned off (0) or on (1), for "with / without"
// The rows are the Golden Grid page's (its switches as the page opens, the Golden Map exit, the lot used); worked out on the
// server's kept copy of the Golden data and kept a minute.
import { gunzipSync } from "zlib";
import { COST, GRID_SW, PLAYS, addKm, computeGolden, num, reasonOf, rowMapExitMs, tfLabel, type GoldenData, type Row } from "../../golden-demos/engine";
import { goldenSnap } from "../../golden-snapshot";
import { addDay, tradingDayOf, tradingDayStart } from "../../trading-day";
import { weekCandles } from "./candles";

export const dynamic = "force-dynamic";
const FROM = "2026-10-26";
const HEAD = ["id", "day", "play", "chart", "side", "entryMin", "entry", "stop", "target", "targetMin", "exitMin", "exit", "exitUsed", "result1lot", "lot", "run", "strike", "guard", "taken", "skip", "dot", "h1adx", "h4adx", "tide", "dayRun", "m5stop", "how", "switch"];
type Built = { at: number; readAt: string; days: (string | number)[][]; byWeek: Map<string, (string | number | null)[][]>; t1Open: Set<string> };
const kept = ((globalThis as { __replayRows?: Map<string, Built> }).__replayRows ??= new Map());
const BOOL_SW = Object.entries(GRID_SW).filter(([, v]) => typeof v === "boolean").map(([k]) => k);

const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };
const mondayOf = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const rN = (n: number) => (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v * n) / n);
const r2 = rN(1000), c2 = rN(100), d1 = rN(10);   // prices / results 3 places; target and exit 2 places, ADX and tide run 1 place (as Kaiser's files)
const minOf = (iso?: string) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? Math.floor(t / 60000) : null; };

function parseSw(q: string | null): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const p of (q ?? "").split(",")) { const [k, v] = p.split(":"); if (BOOL_SW.includes(k) && (v === "0" || v === "1")) out[k] = v === "1"; }
  return out;
}

async function build(sw: Record<string, boolean>): Promise<Built> {
  const key = JSON.stringify(sw), x = kept.get(key);
  const snap = await goldenSnap({ maxAgeMs: 90_000 });
  if (x && x.readAt === snap.readAt && Date.now() - x.at < 60_000) return x;
  const data = JSON.parse(gunzipSync(snap.body).toString("utf8")) as GoldenData;
  if (!data || !Array.isArray(data.script) || data.error) throw new Error(data?.error || "no data");
  addKm(data.km);
  const g = computeGolden({ ...data, live: [] }, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false, ...GRID_SW, ...sw });
  const dayAgg = new Map<string, { n: number; usd: number; won: number; lost: number; sk: number }>(), byWeek = new Map<string, (string | number | null)[][]>();
  const nowMin = Math.floor(Date.now() / 60000), t1Open = new Set<string>();
  for (const r of g.all as Row[]) {
    const x = r.rl; if (!x) continue;
    const t0 = Date.parse(x.t0); if (!Number.isFinite(t0)) continue;
    const day = tradingDayOf(t0); if (day < FROM) continue;
    const a = dayAgg.get(day) ?? { n: 0, usd: 0, won: 0, lost: 0, sk: 0 }; dayAgg.set(day, a);
    const lot = g.lotOf(r), taken = !!x.inR, closed = r.map != null && x.pl != null;
    if (taken) { a.n++; if (closed) { const v = (r.map! - COST) * lot; a.usd += v; if (v > 0) a.won++; else if (v < 0) a.lost++; } } else a.sk++;
    if (!closed) continue;   // the replay plays closed trades (an open trade has no exit yet)
    const dir = r.side.toLowerCase() === "buy" ? 1 : -1, t1 = r.xp?.t1;
    // "Stop (M5 close)": Bounce / Break M1-M6 by their stop; Rebound / Reclaim M1-M6 only when the script traded the zone (a zone
    // the script did not trade has no M5-close stop of its own), as in Kaiser's replay files
    const m5 = r.play >= 2 ? r.res !== "notraded" && r.exitSub.some((s) => /100p on M5 close/.test(s)) : /M5 close/.test(r.stop);
    const row = [r.tk ?? r.key, day, PLAYS[r.play].replace("Golden ", ""), tfLabel(r.tf), dir, Math.floor(t0 / 60000), r2(num(r.entry)), r2(r.es != null && num(r.entry) != null ? num(r.entry)! - dir * r.es : leadNum(r.stop)),
      c2(t1?.px ?? null), t1?.hit ? minOf(t1.t) : null, Math.floor(rowMapExitMs(r) / 60000), c2(r.mx?.px ?? null), r.mx?.used ?? "Run", r2(r.map), Math.round(lot * 100) / 100,
      r2(x.pl), r2(x.sk ?? null), r2(x.gd ?? r.gdx?.v ?? null), taken ? 1 : 0, taken ? "" : reasonOf(r) ?? "", r.h1s?.dot ?? null, d1(r.h1s?.adx ?? null), d1(g.h4Show(t0) ?? null),
      r.f4?.tide?.n ?? null, d1(r.f4?.tide?.run ?? null), m5 ? 1 : 0, r.mapHow ?? "", null as string | null];
    row[27] = [r.qd?.on ? r.qd.line : "", r.sc?.on && r.sc.d ? "Second close" : "", r.bt?.on && r.bt.d ? "Bounce target" : "", r.t4 === "rel" ? "Tide 4 release" : "", r.nyr === "rel" ? "NY first hour release" : "", r.a1?.on ? "Rebound 3-zone target" : ""].filter(Boolean).join(", ") || null;
    // a Break's first-target minute is not always known (reached, its time not sent; or a skipped zone): found on the 1-minute
    // candles when the week is asked for, as in Kaiser's replay files
    if (r.play === 1 && t1 && t1.px != null && t1.hit !== false && row[9] == null) t1Open.add(String(row[0]));
    const w = mondayOf(day), list = byWeek.get(w) ?? []; list.push(row); byWeek.set(w, list);
  }
  const days = [...dayAgg.entries()].sort((p, q) => p[0].localeCompare(q[0])).map(([d, a]) => {
    const s0 = Math.floor(tradingDayStart(d) / 60000);
    return [d, s0 + 60, Math.min(s0 + 1438, nowMin), a.n, Math.round(a.usd), a.won, a.lost, a.sk];
  }).filter((d) => (d[1] as number) <= nowMin);
  for (const l of byWeek.values()) l.sort((p, q) => (p[5] as number) - (q[5] as number));
  const out = { at: Date.now(), readAt: snap.readAt, days, byWeek, t1Open };
  kept.set(key, out);
  return out;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, part = q.get("part") ?? "days", week = q.get("week") ?? "";
  try {
    if (part === "candles") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || mondayOf(week) !== week) return Response.json({ error: "week = a Monday, yyyy-mm-dd" }, { status: 400 });
      const candles = await weekCandles(week);
      const past = Date.parse(`${addDay(week, 5)}T00:00:00Z`) < Date.now() - 86400000;
      return Response.json({ week, candles }, { headers: { "cache-control": past ? "public, max-age=3600" : "no-store" } });
    }
    const b = await build(parseSw(q.get("sw")));
    if (part === "days") return Response.json({ days: b.days, readAt: b.readAt }, { headers: { "cache-control": "no-store" } });
    if (part === "trades") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return Response.json({ error: "week = a Monday, yyyy-mm-dd" }, { status: 400 });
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
      return Response.json({ week, trades: [HEAD, ...rows] }, { headers: { "cache-control": "no-store" } });
    }
    return Response.json({ error: "part = days, candles or trades" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
