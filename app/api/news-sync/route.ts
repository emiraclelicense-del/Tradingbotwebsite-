import { createClient } from "@supabase/supabase-js";
import { actualsTick, fillActuals } from "./actuals";

// News (/news): copies the economic calendar of the current week (ForexFactory's public weekly feed) into news_events.
// The feed only holds the current week (Sunday - Saturday, New York) - every week is kept here, so older weeks stay
// and the next week appears once the feed moves to it (Sunday). Called by the News page on load and once a day by the
// Vercel cron. News added by hand on the page (source "manual") and the actual / note filled in are never touched.
// After each read, the empty actual figures of the last 3 weeks are filled from the FXStreet calendar, with FXEmpire as the
// backup (see actuals.ts). At most one feed read per 30 minutes (the feed blocks callers that ask too often); between reads a
// call still looks for the actuals of the releases of the last 30 minutes (the M1 feed does that every minute too).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const EVERY_MS = 30 * 60000;
type FeedItem = { title?: string; country?: string; date?: string; impact?: string; forecast?: string; previous?: string };

// the Sunday (New York date) of the calendar week of a time
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
function weekStartOf(ms: number) {
  const d = new Date(`${NY.format(new Date(ms))}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

async function sync() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ok: false, error: "Supabase is not set on the server" };
  const db = createClient(url, key, { auth: { persistSession: false } });
  const last = await db.from("news_events").select("fetched_at").order("fetched_at", { ascending: false }).limit(1);
  if (last.error) return { ok: false, error: last.error.message };
  const lastMs = last.data?.[0] ? Date.parse(last.data[0].fetched_at) : 0;
  if (Date.now() - lastMs < EVERY_MS) {
    let actuals: Awaited<ReturnType<typeof actualsTick>>;
    try { actuals = await actualsTick(db); } catch (e) { actuals = { ok: false, error: String(e instanceof Error ? e.message : e) }; }
    return { ok: true, skipped: "read less than 30 minutes ago", actuals };
  }

  const res = await fetch(FEED, { headers: { "user-agent": "Mozilla/5.0 (news calendar)" }, cache: "no-store" });
  if (!res.ok) return { ok: false, error: `calendar feed answered ${res.status}` };
  const items = (await res.json()) as FeedItem[];
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "calendar feed is empty" };
  const now = new Date().toISOString();
  const rows = items.filter((x) => x.title && x.country && x.date && Number.isFinite(Date.parse(x.date))).map((x) => {
    const at = new Date(Date.parse(x.date!)).toISOString();
    return { id: `${at}|${x.country}|${x.title}`, title: String(x.title), country: String(x.country), impact: String(x.impact ?? ""), at,
      week_start: weekStartOf(Date.parse(at)), forecast: String(x.forecast ?? ""), previous: String(x.previous ?? ""), fetched_at: now };
  });
  const seen = [...new Map(rows.map((r) => [r.id, r])).values()];
  const up = await db.from("news_events").upsert(seen, { onConflict: "id" });
  if (up.error) return { ok: false, error: up.error.message };
  // an event moved or taken off the calendar: the feed is the truth for its own week(s), drop the rows of those weeks it no longer has
  const weeks = [...new Set(seen.map((r) => r.week_start))];
  // (only the calendar's own rows: news added by hand stays)
  let stale = await db.from("news_events").delete().in("week_start", weeks).lt("fetched_at", now).eq("source", "feed");
  if (stale.error && /source/i.test(stale.error.message)) stale = await db.from("news_events").delete().in("week_start", weeks).lt("fetched_at", now);
  let actuals: Awaited<ReturnType<typeof fillActuals>>;
  try { actuals = await fillActuals(db); } catch (e) { actuals = { ok: false, error: String(e instanceof Error ? e.message : e) }; }
  return { ok: true, events: seen.length, weeks, removed: stale.error ? stale.error.message : "done", actuals };
}

export async function POST() { return Response.json(await sync()); }
export async function GET() { return Response.json(await sync()); }
