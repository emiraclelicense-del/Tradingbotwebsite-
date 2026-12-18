import type { SupabaseClient } from "@supabase/supabase-js";
import { BACKUP_AFTER_MS, RETRY_MS, pairOf, wantsFigure } from "../../news/status";

// The actual figure of the News rows (ForexFactory's weekly feed has none): read from the FXStreet economic calendar and
// written into the rows whose actual is still empty. A row is filled only when the match is sure:
// - same currency (for EUR also the same country: "German ..." = Germany, no country word = the euro area), released
//   within 10 minutes of each other;
// - a title in the pair table (app/news/status.ts, Kaiser 18 Dec: "Revised UoM Consumer Sentiment" = FXStreet's "Michigan
//   Consumer Sentiment Index") takes the one release of the paired name (one value, else left empty);
// - any other title: the previous figure and / or the forecast is the same number on both sides (to the row's own decimals;
//   the revised previous counts too), so another scale (M / B) is never taken; a candidate with both ahead of one with one;
// - a "Core" row only takes a "core" / "ex ..." release and a plain row never does ("Core PPI m/m" next to "PPI m/m");
// - the closest name, with no other candidate as close, and no near-named candidate that agrees on a figure the chosen
//   one does not (one agrees on the previous, another on the forecast: left empty).
// Rate votes ("5-0-4") are put together from the three vote counts, in the order the row's previous / forecast give.
// Backup (Kaiser 18 Dec): a row still empty 10 minutes after its release is looked up the same way in the FXEmpire calendar.
// When: every minute for 30 minutes after each release (actualsTick: called by the M1 feed, which posts every minute, and by
// the News page), and the last 3 weeks after each read of the weekly feed (fillActuals). Still empty after 30 minutes =
// "pending" on the page and in the connector (app/news/status.ts).
// An actual already there (filled by hand, by an import or by an earlier run) is never changed. Speeches, statements
// and rows without a figure are left for the admin.

const API = "https://calendar-api.fxstreet.com/en/api/v1/eventDates";
const BACK_MS = 21 * 86400000, BACKUP_BACK_MS = 7 * 86400000, NEAR_S = 10 * 60, MIN_SCORE = 0.4;
// FXEmpire names its releases its own way ("Inflation Rate YoY" for CPI): its names must be closer, and a price index only
// takes the same kind of index (CPI never takes a PPI release)
const MIN_SCORE_FXE = 0.6;
const kind = (s: string) => (/\bppi\b|producer|output|input/i.test(s) ? "ppi" : /\bcpi\b|consumer price|inflation rate|\bhicp\b/i.test(s) ? "cpi" : "");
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

const UA = "Mozilla/5.0 (news calendar)";
async function fxStreet(fromMs: number, toMs: number): Promise<Fx[]> {
  const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
  const res = await fetch(`${API}/${iso(fromMs)}/${iso(toMs)}`, {
    headers: { "user-agent": UA, accept: "application/json", origin: "https://www.fxstreet.com", referer: "https://www.fxstreet.com/" }, cache: "no-store" });
  if (!res.ok) throw new Error(`FXStreet answered ${res.status}`);
  const fx = (await res.json()) as Fx[];
  if (!Array.isArray(fx)) throw new Error("FXStreet: not a list");
  return fx;
}

// the backup: FXEmpire's calendar (country names; EUR rows: the euro area and its four big countries)
const FXE = "https://www.fxempire.com/api/v1/en/economic-calendar";
const FXE_LAND: Record<string, [string, string][]> = { USD: [["united-states", ""]], GBP: [["united-kingdom", ""]], JPY: [["japan", ""]], CAD: [["canada", ""]],
  AUD: [["australia", ""]], NZD: [["new-zealand", ""]], CNY: [["china", ""]], CHF: [["switzerland", ""]],
  EUR: [["euro-area", "EMU"], ["germany", "DE"], ["france", "FR"], ["italy", "IT"], ["spain", "ES"]] };
type FxeEvent = { date?: string; name?: string; country?: string; actual?: string | null; forecast?: string | null; previous?: string | null; revised?: string | null };
const fxeNum = (s: string | null | undefined) => { const m = /-?\d+(?:\.\d+)?/.exec(String(s ?? "").replace(/[,\s]/g, "")); return m ? Number(m[0]) : null; };
async function fxEmpire(fromMs: number, toMs: number, curs: string[]): Promise<Fx[]> {
  const land = new Map<string, [string, string]>();
  for (const c of curs) for (const [name, code] of FXE_LAND[c] ?? []) land.set(name, [c, code]);
  if (!land.size) return [];
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10), out: Fx[] = [];
  for (let page = 1; page <= 20; page++) {
    const q = new URLSearchParams({ dateFrom: day(fromMs), dateTo: day(toMs), timezone: "UTC", country: [...land.keys()].join(","), page: String(page) });
    const res = await fetch(`${FXE}?${q}`, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36", accept: "application/json" }, cache: "no-store" });
    if (!res.ok) throw new Error(`FXEmpire answered ${res.status}`);
    const j = (await res.json()) as { calendar?: { events?: FxeEvent[] }[]; last?: boolean };
    if (!Array.isArray(j.calendar)) throw new Error("FXEmpire: no calendar");
    for (const d of j.calendar) for (const e of d.events ?? []) {
      const l = land.get(String(e.country)), t = Date.parse(String(e.date));
      if (!l || !e.name || !Number.isFinite(t)) continue;
      out.push({ dateUtc: new Date(t).toISOString(), currencyCode: l[0], countryCode: l[1] || undefined, name: e.name, actual: fxeNum(e.actual),
        previous: fxeNum(e.previous), revised: fxeNum(e.revised), consensus: fxeNum(e.forecast), unit: null });
    }
    if (j.last !== false) break;
  }
  return out;
}

type Need = NewsRow & { actual: string | null; impact: string | null; actual_source?: string | null };
// fill the empty rows released between nowMs - backMs and nowMs: FXStreet first, then FXEmpire for the rows still empty
// 10 minutes after their release (only those of the last backupMs). Each actual is written with its source (actual_source:
// fxstreet / fxempire; the page writes manual / import). The full pass (label = true) also names the source of the actuals filled
// before 18 Dec when a source gives exactly the same figure (FXEmpire only for the last 2 days); others stay unnamed.
const LABEL_FXE_MS = 2 * 86400000;
export async function fillActuals(db: SupabaseClient, nowMs = Date.now(), backMs = BACK_MS, backupMs = BACKUP_BACK_MS, label = true) {
  const fromIso = new Date(nowMs - backMs).toISOString(), nowIso = new Date(nowMs).toISOString();
  const read = (cols: string) => db.from("news_events").select(cols).gte("at", fromIso).lte("at", nowIso).neq("impact", "Holiday").limit(5000);
  let srcCol = true, got = await read("id,title,country,at,forecast,previous,actual,impact,actual_source");
  if (got.error && /actual_source/i.test(got.error.message)) { srcCol = false; got = await read("id,title,country,at,forecast,previous,actual,impact"); }
  if (got.error) return { ok: false, error: got.error.message };
  const all = (got.data ?? []) as unknown as Need[];
  const need = all.filter((r) => !String(r.actual ?? "").trim() && wantsFigure(r));
  const lab = srcCol && label ? all.filter((r) => String(r.actual ?? "").trim() && !String(r.actual_source ?? "").trim() && wantsFigure(r)) : [];
  if (!need.length && !lab.length) return { ok: true, filled: 0, open: 0 };
  const done = new Set<string>(), named = new Set<string>(), by = { fxstreet: 0, fxempire: 0 }, errors: string[] = [];
  const stored = new Map(lab.map((r) => [r.id, String(r.actual).trim()]));
  const write = async (list: ReturnType<typeof matchActuals>, src: keyof typeof by) => {
    for (const f of list) {
      if (stored.has(f.id)) {   // an actual already there: only its source is named, when the figure is the same
        if (named.has(f.id) || stored.get(f.id) !== f.actual) continue;
        const up = await db.from("news_events").update({ actual_source: src }).eq("id", f.id).eq("actual", f.actual).or("actual_source.is.null,actual_source.eq.");
        if (!up.error) named.add(f.id);
        continue;
      }
      if (done.has(f.id)) continue;
      let up = await db.from("news_events").update(srcCol ? { actual: f.actual, actual_source: src } : { actual: f.actual }).eq("id", f.id).or("actual.is.null,actual.eq.");
      if (up.error && srcCol && /actual_source/i.test(up.error.message)) up = await db.from("news_events").update({ actual: f.actual }).eq("id", f.id).or("actual.is.null,actual.eq.");
      if (up.error) { errors.push(up.error.message); continue; }
      done.add(f.id); by[src]++;
    }
  };
  const rows = [...need, ...lab], first = rows.reduce((m, r) => Math.min(m, Date.parse(r.at)), Infinity);
  try { await write(matchActuals(rows, await fxStreet(first - 86400000, nowMs), "fxstreet"), "fxstreet"); } catch (e) { errors.push(String(e instanceof Error ? e.message : e)); }
  const late = need.filter((r) => !done.has(r.id) && nowMs - Date.parse(r.at) >= BACKUP_AFTER_MS && nowMs - Date.parse(r.at) <= backupMs);
  const lab2 = lab.filter((r) => !named.has(r.id) && nowMs - Date.parse(r.at) <= LABEL_FXE_MS);
  if (late.length || lab2.length) {
    const both = [...late, ...lab2], f0 = both.reduce((m, r) => Math.min(m, Date.parse(r.at)), Infinity);
    try { await write(matchActuals(both, await fxEmpire(f0, nowMs, [...new Set(both.map((r) => r.country))]), "fxempire"), "fxempire"); } catch (e) { errors.push(String(e instanceof Error ? e.message : e)); }
  }
  const filled = by.fxstreet + by.fxempire;
  return { ok: errors.length === 0, filled, by, open: need.length - filled, ...(named.size ? { sources_named: named.size } : {}), ...(srcCol ? {} : { note: "actual_source column missing: run the News block of supabase-schema.sql" }), ...(errors.length ? { error: errors.join("; ") } : {}) };
}

// every minute: the rows released in the last 30 minutes that are still empty (nothing is read when there are none)
export const actualsTick = (db: SupabaseClient, nowMs = Date.now()) => fillActuals(db, nowMs, RETRY_MS + 60000, RETRY_MS + 60000, false);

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

export function matchActuals(rows: NewsRow[], fx: Fx[], src: "fxstreet" | "fxempire" = "fxstreet") {
  const out: { id: string; actual: string; name: string }[] = [];
  for (const r of rows) {
    const t = Date.parse(r.at) / 1000, prev = num(r.previous), fc = num(r.forecast);
    const land = r.country === "EUR" ? (EU_LAND[r.title.split(" ")[0].toLowerCase()] ?? "EMU") : null;
    const there = fx.filter((x) => x.currencyCode === r.country && Math.abs(Date.parse(x.dateUtc) / 1000 - t) <= NEAR_S && (!land || !x.countryCode || x.countryCode === land));
    const pair = pairOf(r.title, r.country);
    if (pair) {   // a paired title: the one release of the paired name (one value, else left empty)
      const re = src === "fxempire" ? pair.fxempire : pair.fxstreet, c = there.filter((x) => x.actual != null && re.test(x.name.trim()));
      if (c.length && new Set(c.map((x) => x.actual)).size === 1) out.push({ id: r.id, actual: styled(c[0].actual!, r.previous || r.forecast || ""), name: c[0].name });
      continue;
    }
    if (/\bvotes?\b/i.test(r.title)) { const v = votes(r, there); if (v) out.push({ id: r.id, ...v }); continue; }
    const c = there.filter((x) => x.actual != null && isCore(r.title) === isCore(x.name))
      .map((x) => ({ x, p: near(x.previous, prev) || near(x.revised, prev), f: near(x.consensus, fc), s: score(r.title, x.name) }))
      .filter((o) => (o.p || o.f) && o.s >= (src === "fxempire" ? MIN_SCORE_FXE : MIN_SCORE) && (src !== "fxempire" || kind(r.title) === kind(o.x.name)))
      .sort((u, w) => (+w.p + +w.f) - (+u.p + +u.f) || w.s - u.s);
    if (!c.length) continue;
    const b = c[0], lv = +b.p + +b.f;
    if (c.some((o) => o !== b && +o.p + +o.f === lv && o.s >= b.s)) continue;   // two as good
    if (c.some((o) => o !== b && ((o.p && !b.p) || (o.f && !b.f)))) continue;   // they disagree
    out.push({ id: r.id, actual: styled(b.x.actual!, r.previous || r.forecast || ""), name: b.x.name });
  }
  return out;
}
