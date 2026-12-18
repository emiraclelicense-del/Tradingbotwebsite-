import type { SupabaseClient } from "@supabase/supabase-js";

// The actual figure of the News rows (ForexFactory's weekly feed has none): read from the FXStreet economic calendar and
// written into the rows of the last 3 weeks whose actual is still empty. A row is filled only when the match is sure:
// - same currency (for EUR also the same country: "German ..." = Germany, no country word = the euro area), released
//   within 10 minutes of each other;
// - the previous figure and / or the forecast is the same number on both sides (to the row's own decimals; FXStreet's
//   revised previous counts too), so another scale (M / B) is never taken; a candidate with both ahead of one with one;
// - a "Core" row only takes a "core" / "ex ..." release and a plain row never does ("Core PPI m/m" next to "PPI m/m");
// - the closest name, with no other candidate as close, and no near-named candidate that agrees on a figure the chosen
//   one does not (one agrees on the previous, another on the forecast: left empty).
// Rate votes ("5-0-4") are put together from the three vote counts, in the order the row's previous / forecast give.
// An actual already there (filled by hand, by an import or by an earlier run) is never changed. Speeches, statements
// and rows without a previous or forecast figure are left for the admin.

const API = "https://calendar-api.fxstreet.com/en/api/v1/eventDates";
const BACK_MS = 21 * 86400000, NEAR_S = 10 * 60, MIN_SCORE = 0.4;
export type Fx = { dateUtc: string; currencyCode: string; countryCode?: string; name: string; actual: number | null; previous: number | null;
  revised: number | null; consensus: number | null; unit: string | null };
export type NewsRow = { id: string; title: string; country: string; at: string; forecast: string | null; previous: string | null };

// FF's short names -> FXStreet's words
const WORDS: [RegExp, string][] = [[/\bm\/m\b/g, " mom "], [/\by\/y\b/g, " yoy "], [/\bq\/q\b/g, " qoq "], [/\bcpi\b/g, " consumer price index "],
  [/\bppi\b/g, " producer price index "], [/\brpi\b/g, " retail price index "], [/\bgdp\b/g, " gross domestic product "],
  [/\bpmi\b/g, " purchasing managers index "], [/\bphilly\b/g, " philadelphia "], [/\bunemployment claims\b/g, " initial jobless claims "],
  [/\binventories\b/g, " stocks change "], [/\b(official bank|policy|cash|overnight|federal funds) rate\b/g, " interest rate decision "]];
const EU_LAND: Record<string, string> = { german: "DE", french: "FR", italian: "IT", spanish: "ES", belgian: "BE", dutch: "NL", irish: "IE", portuguese: "PT", greek: "GR", austrian: "AT" };
const SKIP = new Set(["the", "of", "and", "s", "a", "sa", "nsa", ...Object.keys(EU_LAND)]);
function words(s: string) {
  let t = ` ${s.toLowerCase()} `;
  for (const [re, w] of WORDS) t = t.replace(re, w);
  return new Set(t.replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !SKIP.has(w)));
}
function score(a: string, b: string) {
  const A = words(a), B = words(b);
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.max(1, A.size + B.size - both);
}
const isCore = (s: string) => /\bcore\b|\bex\b|\bex-|\bexcl/i.test(s);

// "4.00%" -> {v 4, d 2}, "-43.5K" -> {v -43.5, d 1}, "<1.25%" -> {v 1.25, d 2}
function num(s: string | null | undefined) {
  const m = /-?\d+(?:\.(\d+))?/.exec(String(s ?? "").replace(/,/g, ""));
  return m ? { v: Number(m[0]), d: m[1]?.length ?? 0 } : null;
}
const near = (x: number | null, y: { v: number; d: number } | null) => x != null && y != null && Math.abs(x - y.v) <= 0.5 * 10 ** -y.d + 1e-9;

// the actual in the row's own style: its decimals, its prefix (<) and suffix (%, K, M, B, T)
function styled(v: number, like: string) {
  const m = /^\s*([<>]?)\s*-?\d+(?:\.(\d+))?\s*([%KMBT]?)/i.exec(like.replace(/,/g, ""));
  if (!m) return String(v);
  return `${m[1]}${v.toFixed(m[2]?.length ?? 0)}${m[3]}`;
}

export async function fillActuals(db: SupabaseClient, nowMs = Date.now()) {
  const fromIso = new Date(nowMs - BACK_MS).toISOString(), nowIso = new Date(nowMs).toISOString();
  const got = await db.from("news_events").select("id,title,country,at,forecast,previous,actual,impact")
    .gte("at", fromIso).lte("at", nowIso).neq("impact", "Holiday").limit(5000);
  if (got.error) return { ok: false, error: got.error.message };
  const need = ((got.data ?? []) as (NewsRow & { actual: string | null })[]).filter((r) => !r.actual && (num(r.previous) || num(r.forecast)));
  if (!need.length) return { ok: true, filled: 0, open: 0 };
  const a = need.reduce((m, r) => Math.min(m, Date.parse(r.at)), Infinity) - 86400000;
  const res = await fetch(`${API}/${new Date(a).toISOString().slice(0, 19)}Z/${nowIso.slice(0, 19)}Z`, {
    headers: { "user-agent": "Mozilla/5.0 (news calendar)", accept: "application/json", origin: "https://www.fxstreet.com", referer: "https://www.fxstreet.com/" }, cache: "no-store" });
  if (!res.ok) return { ok: false, error: `actual figures source answered ${res.status}` };
  const fx = (await res.json()) as Fx[];
  if (!Array.isArray(fx)) return { ok: false, error: "actual figures source: not a list" };
  let filled = 0;
  for (const f of matchActuals(need, fx)) {
    const up = await db.from("news_events").update({ actual: f.actual }).eq("id", f.id).or("actual.is.null,actual.eq.");
    if (up.error) return { ok: false, error: up.error.message, filled };
    filled++;
  }
  return { ok: true, filled, open: need.length - filled };
}

// "MPC Official Bank Rate Votes" 9-0-0 / 5-0-4 -> the hike / cut / unchanged counts in the order that gives those figures
function votes(r: NewsRow, c: Fx[]) {
  const pv = String(r.previous ?? "").trim(), fc = String(r.forecast ?? "").trim();
  if (!/^\d+-\d+-\d+$/.test(pv)) return null;
  const k = ["hike", "cut", "unchanged"].map((w) => c.find((x) => new RegExp(`vote.*\\b${w}\\b`, "i").test(x.name)));
  if (k.some((x) => !x || x.actual == null || x.previous == null)) return null;
  const P = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], got = new Set<string>();
  for (const p of P) {
    const s = (f: (x: Fx) => number | null) => p.map((i) => f(k[i]!)).join("-");
    if (s((x) => x.previous) !== pv) continue;
    if (/^\d+-\d+-\d+$/.test(fc) && s((x) => x.consensus) !== fc) continue;
    got.add(s((x) => x.actual));
  }
  return got.size === 1 ? { actual: [...got][0], name: "BoE MPC votes (hike / cut / unchanged)" } : null;
}

export function matchActuals(rows: NewsRow[], fx: Fx[]) {
  const out: { id: string; actual: string; name: string }[] = [];
  for (const r of rows) {
    const t = Date.parse(r.at) / 1000, prev = num(r.previous), fc = num(r.forecast);
    const land = r.country === "EUR" ? (EU_LAND[r.title.split(" ")[0].toLowerCase()] ?? "EMU") : null;
    const there = fx.filter((x) => x.currencyCode === r.country && Math.abs(Date.parse(x.dateUtc) / 1000 - t) <= NEAR_S && (!land || !x.countryCode || x.countryCode === land));
    if (/\bvotes?\b/i.test(r.title)) { const v = votes(r, there); if (v) out.push({ id: r.id, ...v }); continue; }
    const c = there.filter((x) => x.actual != null && isCore(r.title) === isCore(x.name))
      .map((x) => ({ x, p: near(x.previous, prev) || near(x.revised, prev), f: near(x.consensus, fc), s: score(r.title, x.name) }))
      .filter((o) => (o.p || o.f) && o.s >= MIN_SCORE)
      .sort((u, w) => (+w.p + +w.f) - (+u.p + +u.f) || w.s - u.s);
    if (!c.length) continue;
    const b = c[0], lv = +b.p + +b.f;
    if (c.some((o) => o !== b && +o.p + +o.f === lv && o.s >= b.s)) continue;   // two as good
    if (c.some((o) => o !== b && ((o.p && !b.p) || (o.f && !b.f)))) continue;   // they disagree
    out.push({ id: r.id, actual: styled(b.x.actual!, r.previous || r.forecast || ""), name: b.x.name });
  }
  return out;
}
