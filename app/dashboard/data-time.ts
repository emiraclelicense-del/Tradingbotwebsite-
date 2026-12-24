// Golden Dashboard, section D "Time" (18 Dec design): profit by hour of entry (PKT) for each play with the parts of the day,
// by session and part of the day, by weekday, and the news cuts (High-news days, the minutes around a High release, the Fed day and
// the day after). The same code for the page and the connector's golden_dashboard section "time".
import { FOMC_MS, PKT, SESSION_LABELS, sessionOf, type Session } from "../golden-demos/engine";
import { tradingDayOf } from "../trading-day";
import { PARTS, SHORT, closedOf, partOf, statOf, type CT, type Filters, type Prod } from "./model";

export type Group = { k: string; label: string; ts: CT[] };
const groupBy = (ts: CT[], keys: [string, string][], of: (t: CT) => string): Group[] => keys.map(([k, label]) => ({ k, label, ts: ts.filter((t) => of(t) === k) }));
export const WEEKDAYS: [string, string][] = [["1", "Monday"], ["2", "Tuesday"], ["3", "Wednesday"], ["4", "Thursday"], ["5", "Friday"]];
// the minutes from a trade's entry to the nearest High release (USD), as bands; a trade with no release within 60 minutes: "away"
export const NEWS_BANDS: [string, string][] = [["b60", "30-60 min before"], ["b30", "0-30 min before"], ["a30", "0-30 min after"], ["a60", "30-60 min after"], ["away", "more than 60 min from a release"]];
const bandOf = (t0: number, rel: number[]) => {
  let best = Infinity;
  for (const r of rel) { const d = t0 - r; if (Math.abs(d) < Math.abs(best)) best = d; }
  const m = best / 60000;
  return m >= -60 && m < -30 ? "b60" : m >= -30 && m < 0 ? "b30" : m >= 0 && m <= 30 ? "a30" : m > 30 && m <= 60 ? "a60" : "away";
};

// high = the times (ms) of the High-impact USD releases
export function timeData(p: Prod, f: Filters, from: number, to: number, high: number[]) {
  const ts = closedOf(p, f, from, to, false), st = statOf(ts, null, f.cost);
  const hourOf = (t: CT) => new Date(t.t0 + PKT).getUTCHours();
  // hour x play: [all, Bounce, Break, Rebound, Reclaim, Breakout]
  const hours = Array.from({ length: 24 }, (_, h) => { const xs = ts.filter((t) => hourOf(t) === h);
    return { h, ts: xs, all: xs.reduce((a, t) => a + t.v, 0), n: xs.length, play: SHORT.map((_, k) => { const ys = xs.filter((t) => t.play === k); return { n: ys.length, v: ys.reduce((a, t) => a + t.v, 0) }; }) }; });
  const sessions = groupBy(ts, (Object.keys(SESSION_LABELS) as Session[]).map((s) => [s, SESSION_LABELS[s]]), (t) => sessionOf(t.r.rl!.t0));
  const parts = groupBy(ts, PARTS.map(([k, l, a, b]) => [k, `${l} ${String(a).padStart(2, "0")}:00-${String(b - 1).padStart(2, "0")}:59 PKT`]), (t) => partOf(t.t0));
  const weekdays = groupBy(ts, WEEKDAYS, (t) => String(new Date(`${t.day}T12:00:00Z`).getUTCDay()));
  const rel = high.filter((x) => x >= from - 86400000 && x < (Number.isFinite(to) ? to + 86400000 : Infinity)), newsDays = new Set(rel.map((x) => tradingDayOf(x)));
  const newsDay = groupBy(ts, [["news", "Days with a High release (USD)"], ["quiet", "Other days"]], (t) => (newsDays.has(t.day) ? "news" : "quiet"));
  const newsMin = groupBy(ts, NEWS_BANDS, (t) => bandOf(t.t0, rel));
  const fedD = new Set(FOMC_MS.map((x) => tradingDayOf(x))), fedN = new Set(FOMC_MS.map((x) => tradingDayOf(x + 86400000)));
  const fed = groupBy(ts, [["fed", "Fed day (FOMC decision)"], ["after", "The day after"], ["other", "Other days"]], (t) => (fedD.has(t.day) ? "fed" : fedN.has(t.day) ? "after" : "other"));
  return { ts, st, hours, sessions, parts, weekdays, newsDay, newsMin, fed, releases: rel.filter((x) => x >= from && x < to).length };
}
export type TimeData = ReturnType<typeof timeData>;

// the High-impact USD releases from the News page's calendar (news_events), as ms; [] when they cannot be read
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadHighNews(db: { from: (t: string) => any }, since = "2026-09-01"): Promise<number[]> {
  const out = new Set<number>();
  for (let k = 0; k < 10; k++) {
    const { data, error } = await db.from("news_events").select("at").eq("country", "USD").eq("impact", "High").gte("at", since).order("at").range(k * 1000, k * 1000 + 999);
    if (error || !data) break;
    for (const r of data as { at: string }[]) { const t = Date.parse(r.at); if (Number.isFinite(t)) out.add(t); }
    if (data.length < 1000) break;
  }
  return [...out].sort((a, b) => a - b);
}
