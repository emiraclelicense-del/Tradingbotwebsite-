import { createClient } from "@supabase/supabase-js";
import { addView, came5, days5, mayJudge5, named5, numbers5, queue5, readings, record5, refuse5, report5, results, rows5, stamp5, status5, views5, waiting5, whole5 } from "../../judge/store";
import { VIEW_MAX, marketView, type Bar5, type Five, type News5 } from "../../judge/types5";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../../trading-day";

// Golden Judge 5, the quarter-hour layer, for the logins named in its own users.txt. To every other visitor this address answers as one that
// does not exist.
// GET ?day=2026-12-29 (the trading day; without it the newest one) &all=1 (every reading of the day, its candles, report and record)
//     &stamp=... (the stamp of the last answer: "same" when nothing of the day has changed since)
// POST { view: text } adds a market view; { numbers: {...} } new numbers, which count from the next full hour
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NONE = () => new Response(null, { status: 404 }), H = { "Cache-Control": "private, no-store" }, bad = (error: string, status = 400) => Response.json({ error }, { status, headers: H });
const db = () => { const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY; return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null; };

export async function GET(request: Request) {
  if (!mayJudge5(request)) return NONE();
  const u = new URL(request.url), days = days5(), n = numbers5(); if (!n || !days.length) return bad("no reading yet", 503);
  const q = u.searchParams.get("day") ?? "", day = days.includes(q) ? q : days[days.length - 1], newest = day === days[days.length - 1], whole = u.searchParams.get("all") === "1", st = status5(), status = st ? { at: st.at, problem: st.problem } : null, stamp = `${day}_${stamp5(day)}`;
  const from = tradingDayStart(day) / 1000, to = tradingDayEnd(day) / 1000, news = await calendar(from, newest ? to + 14 * 86400 : to);
  if (!whole && u.searchParams.get("stamp") === stamp) return Response.json({ same: true, at: Date.now(), status, news }, { headers: H });
  const all = rows5(day), last = all.filter((x) => x.type === "quarter").pop(), C = came5(day), R = results()?.results ?? {}, N = whole && last ? numbers5(last.t) ?? n : n;
  // the live chart needs the readings of the full hours and the newest one with its redrawn box; the section every one
  const rows = whole ? all : all.filter((x) => x === last || (x.type === "quarter" ? x.t % 3600 === 0 : x.quarter === last?.t)).map((x) => (x === last || x.type === "break" ? x : { t: x.t, time_utc: x.time_utc, type: x.type, hour: x.hour, price: x.price, low_1h: x.low_1h, high_1h: x.high_1h, half_1h: x.half_1h, until_1h: x.until_1h, low_1h_whole: x.low_1h_whole, high_1h_whole: x.high_1h_whole, ...(x.repair_why ? { repair: x.repair, repair_why: x.repair_why, repair_title: x.repair_title, repair_at: x.repair_at } : {}), version: x.version, made: x.made, kind: x.kind }));
  const out: Five = { at: Date.now(), stamp, day, days, rows, came: whole ? C : Object.fromEntries(rows.flatMap((x) => (C[x.t] && x.type === "quarter" ? [[String(x.t), { in_1h: C[x.t].in_1h, close_1h: C[x.t].close_1h }]] : []))),
    hours: readings().filter((x) => x.t >= from && x.t < to).map((x) => ({ t: x.t, word: x.word, strength: x.strength, price: x.price, usual_day: x.usual_day, low_1h: x.low_1h, high_1h: x.high_1h, low_4h: x.low_4h, high_4h: x.high_4h, in_1h: R[String(x.t)]?.in_1h })),
    shown: { version: N.version, reach: N.reach, surprise: N.surprise, record: N.record, whole: whole5() }, status, news, views: views5().filter((v) => v.at >= from && v.at < (newest ? Infinity : to)), upload: named5(request), waiting: waiting5() };
  if (whole) { out.bars = await bars(from, Math.min(to, Date.now() / 1000)); out.report = report5(day); out.record = record5(); }
  return Response.json(out, { headers: H });
}

/** the USD releases of high impact, read again after half a minute */
const seen = new Map<string, { at: number; v: News5[] }>();
async function calendar(a: number, b: number): Promise<News5[]> {
  const k = `${a}-${b}`, c = seen.get(k), s = db(); if (c && Date.now() - c.at < 30000) return c.v; if (!s) return c?.v ?? [];
  const { data, error } = await s.from("news_events").select("at,title,forecast,previous,actual").eq("country", "USD").eq("impact", "High").gte("at", new Date(a * 1000).toISOString()).lt("at", new Date(b * 1000).toISOString()).order("at").order("title").limit(300); if (error || !data) return c?.v ?? [];
  const v = data.map((x) => ({ at: Date.parse(x.at) / 1000, title: String(x.title), forecast: String(x.forecast ?? ""), previous: String(x.previous ?? ""), actual: String(x.actual ?? "") })); if (seen.size > 40) seen.clear(); seen.set(k, { at: Date.now(), v }); return v;
}

/** the gold candles of a day, 5 minutes each, with their volume */
async function bars(from: number, to: number): Promise<Bar5[]> {
  const s = db(), B: Bar5[] = [], iso = (x: number) => new Date(x * 1000).toISOString(); if (!s) return B;
  for (let a = 0; a < 3000; a += 1000) {
    const { data, error } = await s.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", "XAUUSD").gte("t", iso(from)).lt("t", iso(to)).order("t").range(a, a + 999); if (error || !data) break;
    for (const x of data) { const m = Math.floor(Date.parse(x.t) / 300000) * 300, h = Number(x.h), l = Number(x.l), c = Number(x.c), v = Number(x.v ?? 0) || 0, z = B[B.length - 1]; if (z && z[0] === m) { z[2] = Math.max(z[2], h); z[3] = Math.min(z[3], l); z[4] = c; z[5] += v; } else B.push([m, Number(x.o), h, l, c, v]); }
    if (data.length < 1000) break;
  }
  return B;
}

export async function POST(request: Request) {
  if (!named5(request)) return NONE();
  const text = await request.text(); if (text.length > 500_000) return bad("Refused: the text is too long.");
  let j: { view?: unknown; numbers?: unknown }; try { j = JSON.parse(text) ?? {}; } catch { return bad("Refused: this could not be read."); }
  if (typeof j.view === "string") {
    const v = marketView(j.view); if (!v) return bad("The text is empty."); if (j.view.length > VIEW_MAX) return bad(`The text is longer than ${VIEW_MAX} characters.`);
    const at = Math.floor(Date.now() / 1000), day = tradingDayOf(at * 1000); if (views5().filter((x) => tradingDayOf(x.at * 1000) === day).length >= 50) return bad("There are 50 views of this day already.");
    try { addView(v, at); } catch { return bad("The text could not be stored.", 500); } return Response.json({ ok: true, at }, { headers: H });
  }
  const why = refuse5(j.numbers); if (why) return bad(`Refused: ${why}.`);
  try { queue5(JSON.stringify(j.numbers)); } catch { return bad("The file could not be stored.", 500); }
  return Response.json({ ok: true, version: (j.numbers as { version: string }).version }, { headers: H });
}
