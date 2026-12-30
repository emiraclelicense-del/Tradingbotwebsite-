import { createClient } from "@supabase/supabase-js";
import { mayJudge, named, numbers, queue, readings, record, refuse, results, status, waiting } from "../../judge/store";
import type { JudgeData, Shown } from "../../judge/types";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../../trading-day";

// The Golden Judge for the visitors that may see it (users.txt on the server). To every other one this address answers as one that does not exist.
// GET ?day=2026-12-29 (the trading day; without it the newest one) &bars=1 (with the 5-minute candles of the day)
// POST a new golden_judge json file: it counts from the next full hour (the program checks it once more before it takes it)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NONE = () => new Response(null, { status: 404 }), H = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!mayJudge(request)) return NONE();
  const u = new URL(request.url), all = readings(), n = numbers(), st = status(), R = results()?.results ?? {};
  if (!n || !all.length) return Response.json({ error: "no reading yet" }, { status: 503, headers: H });
  const dayOf = (t: number) => tradingDayOf(t * 1000), last = dayOf(all[all.length - 1].t), q = u.searchParams.get("day") ?? "", day = /^\d{4}-\d\d-\d\d$/.test(q) ? q : last;
  const from = tradingDayStart(day) / 1000, to = tradingDayEnd(day) / 1000, rows = all.filter((x) => x.t >= from && x.t < to).map((x) => ({ ...x, r: R[String(x.t)] ?? {} })), k = all.findIndex((x) => x.t >= from), b = k > 0 ? all[k - 1] : null;
  const h = n.hourly, rec = Object.fromEntries(Object.entries(h.record).filter((e): e is [string, number[]] => Array.isArray(e[1])));
  const shown: Shown = { version: n.version, bands: n.live.bands, targets: n.live.targets, lost: n.live.lost, now: h.now, record: rec, failed: h.box.show_failed, way: h.box.show_his_way, inside: h.show_inside, first: n.record.first_call_of_the_morning, parts: h.width_parts_pkt };
  const T = record(), first = all.find((x) => x.kind !== "after" && x.version === n.version);
  const out: JudgeData = { at: Date.now(), day, days: [...new Set(all.map((x) => dayOf(x.t)))], rows, before: b ? { word: b.word, strength: b.strength } : null, shown, status: st ? { at: st.at, problem: st.problem, calendar: st.calendar } : null,
    tally: { live: T[n.version] ?? null, after: T.afterwards ?? null, liveFrom: first?.t ?? null }, waiting: waiting(), upload: named(request) };
  if (u.searchParams.get("bars") === "1") out.bars = await bars(from, Math.min(to, Date.now() / 1000));
  return Response.json(out, { headers: H });
}

/** the gold candles of a day, 5 minutes each */
async function bars(from: number, to: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!url || !key) return [];
  const db = createClient(url, key, { auth: { persistSession: false } }), B: [number, number, number, number, number][] = [], iso = (s: number) => new Date(s * 1000).toISOString();
  for (let a = 0; a < 3000; a += 1000) {
    const { data, error } = await db.from("m1_candles").select("t,o,h,l,c").eq("symbol", "XAUUSD").gte("t", iso(from)).lt("t", iso(to)).order("t").range(a, a + 999); if (error || !data) break;
    for (const x of data) { const m = Math.floor(Date.parse(x.t) / 300000) * 300, o = Number(x.o), h = Number(x.h), l = Number(x.l), c = Number(x.c), z = B[B.length - 1]; if (z && z[0] === m) { z[2] = Math.max(z[2], h); z[3] = Math.min(z[3], l); z[4] = c; } else B.push([m, o, h, l, c]); }
    if (data.length < 1000) break;
  }
  return B;
}

export async function POST(request: Request) {
  if (!named(request)) return NONE();
  const text = await request.text(); if (text.length > 2_000_000) return Response.json({ error: "Refused: the file is too large." }, { status: 400, headers: H });
  let j: unknown; try { j = JSON.parse(text); } catch { return Response.json({ error: "Refused: this is no json file." }, { status: 400, headers: H }); }
  const why = refuse(j); if (why) return Response.json({ error: `Refused: ${why}.` }, { status: 400, headers: H });
  try { queue(JSON.stringify(j)); } catch { return Response.json({ error: "The file could not be stored." }, { status: 500, headers: H }); }
  return Response.json({ ok: true, version: (j as { version: string }).version }, { headers: H });
}
