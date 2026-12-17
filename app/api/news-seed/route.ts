import { createClient } from "@supabase/supabase-js";
import WEEK_2026_12_06 from "./calendar-2026-12-06.json";

// One-off calendar imports kept in the repo (ForexFactory calendar exports, public data): fills the actual figures (and the
// source's notice) of news_events rows, and adds the news the table does not have yet (source "import").
// Safe to call again: a row whose actual figure is already filled (by an earlier import or by the admin) is left as it is.
// [time UTC, currency, title, impact, forecast, previous, actual, notice]

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SeedRow = [string, string, string, string, string, string, string, string];
const FILES: SeedRow[][] = [WEEK_2026_12_06 as SeedRow[]];
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const nyDay = (iso: string) => NY.format(new Date(iso));
const weekStartOf = (iso: string) => { const d = new Date(`${nyDay(iso)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
type Have = { id: string; title: string; country: string; impact: string; at: string; week_start: string; forecast: string; previous: string; actual: string | null; note: string | null };

export async function POST() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ ok: false, error: "Supabase is not set on the server" }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false } });
  // 17 Dec clean-up (safe to run again): an official-schedule file imported on 17 Dec (reverted) added CPI y/y and Core CPI y/y on
  // 10 Nov (BLS did not publish them that month) and put its source note on rows ForexFactory already had: remove both
  const del = await db.from("news_events").delete().eq("country", "USD").in("title", ["CPI y/y", "Core CPI y/y"]).eq("at", "2026-11-10T13:30:00+00:00").like("note", "Official schedule%");
  if (del.error) return Response.json({ ok: false, error: del.error.message }, { status: 500 });
  for (const pat of ["Official schedule%", "ISM releases%"]) {
    const up = await db.from("news_events").update({ note: "" }).like("note", pat);
    if (up.error) return Response.json({ ok: false, error: up.error.message }, { status: 500 });
  }
  const seed = FILES.flat().map(([at, country, title, impact, forecast, previous, actual, note]) => ({ id: `${at}|${country}|${title}`, at, country, title, impact, forecast, previous, actual, note }));
  const weeks = [...new Set(seed.map((r) => weekStartOf(r.at)))];
  const got = await db.from("news_events").select("id,title,country,impact,at,week_start,forecast,previous,actual,note").in("week_start", weeks).limit(10000);
  if (got.error) return Response.json({ ok: false, error: got.error.message }, { status: 500 });
  const have = (got.data ?? []) as Have[], byId = new Map(have.map((h) => [h.id, h])), seedIds = new Set(seed.map((r) => r.id)), taken = new Set<string>();
  const rows: Record<string, string>[] = [];
  let filled = 0, added = 0, kept = 0;
  for (const r of seed) {
    // the same news under another minute (the feed gives "All Day" / no-time news a time of its own): fill that row
    let h = byId.get(r.id);
    if (!h) {
      const ms = Date.parse(r.at), day = nyDay(r.at);
      h = have.filter((x) => x.country === r.country && x.title === r.title && nyDay(x.at) === day && !seedIds.has(x.id) && !taken.has(x.id))
        .sort((a, b) => Math.abs(Date.parse(a.at) - ms) - Math.abs(Date.parse(b.at) - ms))[0];
      if (h) taken.add(h.id);
    }
    if (h) {
      if (h.actual) { kept++; continue; }
      if (!r.actual && !r.note) continue;
      rows.push({ id: h.id, title: h.title, country: h.country, impact: h.impact, at: h.at, week_start: h.week_start, forecast: h.forecast || r.forecast, previous: h.previous || r.previous, actual: r.actual, note: h.note || r.note });
      filled++;
    } else {
      rows.push({ id: r.id, title: r.title, country: r.country, impact: r.impact, at: r.at, week_start: weekStartOf(r.at), forecast: r.forecast, previous: r.previous, actual: r.actual, note: r.note, source: "import" });
      added++;
    }
  }
  const fill = rows.filter((x) => !x.source), add = rows.filter((x) => x.source);
  for (const part of [fill, add]) for (let i = 0; i < part.length; i += 500) {
    const up = await db.from("news_events").upsert(part.slice(i, i + 500), { onConflict: "id" });
    if (up.error) return Response.json({ ok: false, error: up.error.message, filled, added }, { status: 500 });
  }
  return Response.json({ ok: true, news_in_files: seed.length, filled_actual: filled, added_new: added, already_had_actual: kept, weeks });
}
