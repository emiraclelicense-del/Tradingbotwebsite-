// Data series (Kaiser 21 Dec): every series that is not a price candle (yields, COT, reserves, ...) goes into ONE table with the
// same 6 columns: series_id, as_of, available_from_utc, value, unit, source. One row = one number. as_of = the date the number is
// about; available_from_utc = when the world could first see it (so the back-tests never see the future). Missing days are not
// written. Each source has its own small converter below; the table and the connector are the same for all.
import { nyWall } from "../trading-day";

export type SeriesRow = { series_id: string; as_of: string; available_from_utc: string; value: number; unit: string; source: string };
export type Kind = "six" | "fred" | "cot" | "pboc" | "other";
export const KINDS: [Kind, string][] = [["six", "Already in the 6 columns"], ["fred", "FRED (DFII10 and other daily series)"], ["cot", "CFTC COT (gold)"], ["pboc", "PBoC China gold reserves"], ["other", "Other (a date column and number columns)"]];
export type Converted = { kind: Kind; rows: SeriesRow[]; skipped: number; notes: string[]; checks: string[] };

// ---- CSV ----
export function parseCSV(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === "," || ch === ";" || ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((c) => c.trim() !== "")) out.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim() !== "")) out.push(row);
  return out.map((r) => r.map((c) => c.trim()));
}
const snake = (s: string) => s.trim().replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
// a number, or null for a missing value ("", ".", "NA", "#N/A", ...)
export const num = (s: string | undefined): number | null => {
  if (s == null) return null; const t = s.replace(/,/g, "").trim();
  if (!t || /^(\.|na|n\/a|#n\/a|nan|null|-|—)$/i.test(t)) return null;
  const v = Number(t); return Number.isFinite(v) ? v : null;
};
// a date in any of the usual forms -> "YYYY-MM-DD" (a month "YYYY-MM" -> its last day)
export function ymd(s: string | undefined): string | null {
  if (!s) return null; const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/.exec(t); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;   // US m/d/yyyy
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(t); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})(\d{2})(\d{2})$/.exec(t); if (m) return `20${m[1]}-${m[2]}-${m[3]}`;   // CFTC YYMMDD
  m = /^(\d{4})-(\d{1,2})$/.exec(t); if (m) return monthEnd(+m[1], +m[2]);
  const d = Date.parse(t); return Number.isFinite(d) ? new Date(d).toISOString().slice(0, 10) : null;
}
const monthEnd = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "Z").replace(/:00Z$/, "Z");

// ---- when the world could first see the number ----
// FRED daily (DFII10): the next business day, 12:00 UTC (US holidays are not skipped)
export const nextBusinessNoon = (d: string) => { let n = addDays(d, 1); while (dow(n) === 0 || dow(n) === 6) n = addDays(n, 1); return `${n}T12:00Z`; };
// COT: the Friday after the Tuesday, 15:30 New York (20:30 UTC in US winter, 19:30 UTC in US summer). Holiday weeks come later:
// check them against the CFTC release calendar (COT_LATE below).
export const COT_LATE: Record<string, string> = {};   // as_of -> available_from_utc, for the holiday weeks (from the CFTC calendar)
export const cotAvailable = (d: string) => {
  if (COT_LATE[d]) return COT_LATE[d];
  let f = addDays(d, 1); while (dow(f) !== 5) f = addDays(f, 1);
  return iso(nyWall(f, 15.5));
};
// PBoC China gold: the day it was published (a column in the file), else the 7th of the next month, 10:00 UTC
export const pbocAvailable = (d: string, published?: string | null) => {
  if (published) return `${published}T10:00Z`;
  const y = +d.slice(0, 4), m = +d.slice(5, 7), ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-07T10:00Z`;
};

// ---- the file kind from its header ----
export function detect(head: string[]): Kind {
  const h = head.map((x) => x.toLowerCase());
  if (h.includes("series_id") && h.includes("as_of") && h.includes("value")) return "six";
  if (h.some((x) => /report_date|as_of_date_in_form|cftc|m_money|managed|prod_merc|swap/.test(x))) return "cot";
  if (h.some((x) => /china|pboc|tonnes/.test(x))) return "pboc";
  if ((h[0] === "observation_date" || h[0] === "date") && h.length >= 2 && h.slice(1).every((x) => /^[a-z0-9_]+$/.test(x))) return "fred";
  return "other";
}
const dateCol = (h: string[]) => { const i = h.findIndex((x) => /report_date|as_of_date|observation_date|^date$|_date$|^as_of$|quarter_end|month_end|^month$|^period$/.test(x.toLowerCase())); return i >= 0 ? i : 0; };

// ---- converters ----
const FRED_UNIT: Record<string, string> = { DFII10: "%", DFII5: "%", DGS10: "%", DGS2: "%", T10YIE: "%", T5YIE: "%", DFF: "%", DTWEXBGS: "index", VIXCLS: "index" };
function fred(t: string[][]): Converted {
  const [head, ...body] = t, rows: SeriesRow[] = []; let skipped = 0;
  for (const r of body) { const d = ymd(r[0]); if (!d) { skipped++; continue; }
    for (let j = 1; j < head.length; j++) { const v = num(r[j]); if (v == null) { skipped++; continue; }
      const id = snake(head[j]); rows.push({ series_id: id, as_of: d, available_from_utc: nextBusinessNoon(d), value: v, unit: FRED_UNIT[id] ?? "", source: "FRED" }); } }
  return { kind: "fred", rows, skipped, notes: ["available_from_utc = the next business day, 12:00 UTC (US holidays are not skipped)", "a missing value (\".\") is not written"], checks: [] };
}

// COT: the key columns -> COT_GOLD_* series (OI, MM / producer / swap long and short, nets, trader counts); any other number
// column -> COT_GOLD_<COLUMN>. Rows of other markets are left out when the file has a market column.
function cotName(c: string): string | null {
  const x = c.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  if (/spread/.test(x) || /^(market|contract|cftc_|commodity|fut_only|report_date|as_of)/.test(x) && !/open_interest/.test(x)) return /open_interest/.test(x) ? "COT_GOLD_OI" : null;
  const tr = /trader|traders|^t_|_count/.test(x) ? "TRADERS_" : "", side = /long/.test(x) ? "LONG" : /short/.test(x) ? "SHORT" : /net/.test(x) ? "NET" : "";
  const grp = /m_money|managed|mm_|^mm/.test(x) ? "MM" : /prod|merc/.test(x) ? "PROD" : /swap/.test(x) ? "SWAP" : /other_rept|other/.test(x) ? "OTHER" : /nonrept|non_rept|small/.test(x) ? "NONREPT" : /tot_rept|total_rept/.test(x) ? "TOTAL_REPT" : "";
  if (!tr && /open_interest|^oi$|^oi_/.test(x)) return "COT_GOLD_OI";
  if (/^traders_tot|tot_traders|total_traders/.test(x)) return "COT_GOLD_TRADERS_TOTAL";
  if (grp && side) return `COT_GOLD_${tr}${grp}_${side}`;
  return `COT_GOLD_${snake(c)}`;
}
function cot(t: string[][]): Converted {
  const [head, ...body0] = t, di = dateCol(head), mi = head.findIndex((x) => /market_and_exchange|market_name|^market$|contract_market_name|commodity_name/i.test(x));
  const body = mi >= 0 ? body0.filter((r) => /gold/i.test(r[mi] ?? "") && !/micro|mini|e-mini|options/i.test(r[mi] ?? "")) : body0;
  const cols = head.map((c, j) => (j === di || j === mi ? null : cotName(c)));
  const rows: SeriesRow[] = []; let skipped = 0; const dates = new Set<string>(), checks: string[] = [];
  for (const r of body) { const d = ymd(r[di]); if (!d) { skipped++; continue; } dates.add(d);
    const got: Record<string, number> = {};
    cols.forEach((id, j) => { if (!id) return; const v = num(r[j]); if (v == null) { skipped++; return; } got[id] = v; });
    // the nets, when the file has only the long and short columns
    for (const g of ["MM", "PROD", "SWAP", "OTHER", "NONREPT"]) { const L = got[`COT_GOLD_${g}_LONG`], S = got[`COT_GOLD_${g}_SHORT`]; if (got[`COT_GOLD_${g}_NET`] == null && L != null && S != null) got[`COT_GOLD_${g}_NET`] = L - S; }
    for (const [id, v] of Object.entries(got)) rows.push({ series_id: id, as_of: d, available_from_utc: cotAvailable(d), value: v, unit: "contracts", source: "CFTC" }); }
  // checks: one report a week, on a Tuesday
  const ds = [...dates].sort(), wk = new Map<string, string[]>();
  for (const d of ds) { if (dow(d) !== 2) checks.push(`${d} is not a Tuesday (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow(d)]}): COT reports are as of a Tuesday`);
    const mon = addDays(d, -((dow(d) + 6) % 7)); wk.set(mon, [...(wk.get(mon) ?? []), d]); }
  for (const [mon, xs] of wk) if (xs.length > 1) checks.push(`week of ${mon} has ${xs.length} reports (${xs.join(", ")}): one week has one report`);
  for (let i = 1; i < ds.length; i++) { const gap = (Date.parse(ds[i]) - Date.parse(ds[i - 1])) / 86400000; if (gap > 7.5) checks.push(`gap of ${Math.round(gap)} days between ${ds[i - 1]} and ${ds[i]}`); }
  return { kind: "cot", rows, skipped, notes: [`${ds.length} reports${mi >= 0 ? " (gold rows only)" : ""}`, "available_from_utc = the Friday after the as_of Tuesday, 15:30 New York (20:30 UTC winter, 19:30 UTC summer); holiday weeks are later: check them against the CFTC release calendar"], checks };
}

// PBoC China gold: CHINA_GOLD_TONNES (and any other number column as CHINA_GOLD_<COLUMN>); the published date when the file has it
function pboc(t: string[][]): Converted {
  const [head, ...body] = t, di = dateCol(head), pi = head.findIndex((x) => /publish|release|announce/i.test(x));
  const name = (c: string) => { const x = c.toLowerCase(); if (/tonnes|tons/.test(x) && !/change|qoq|mom|diff/.test(x)) return "CHINA_GOLD_TONNES"; if (/ounce|oz/.test(x) && !/change|qoq|mom/.test(x)) return "CHINA_GOLD_MOZ"; return `CHINA_GOLD_${snake(c.replace(/^china_?(gold_?)?/i, ""))}`; };
  const rows: SeriesRow[] = []; let skipped = 0; const ds: string[] = [];
  for (const r of body) { const d = ymd(r[di]); if (!d) { skipped++; continue; } ds.push(d); const pub = pi >= 0 ? ymd(r[pi]) : null;
    head.forEach((c, j) => { if (j === di || j === pi || /^quarter$|^month_name$|^period_name$|change|qoq|mom|diff/i.test(c)) return; const v = num(r[j]); if (v == null) { skipped++; return; }
      const id = name(c); rows.push({ series_id: id, as_of: d, available_from_utc: pbocAvailable(d, pub), value: v, unit: /tonnes|tons/i.test(c) ? "tonnes" : /oz|ounce/i.test(c) ? "million oz" : "", source: "PBoC" }); }); }
  // checks: missing months (monthly files) or quarters
  const checks: string[] = [], sorted = [...new Set(ds)].sort();
  const step = sorted.length > 2 && (Date.parse(sorted[1]) - Date.parse(sorted[0])) / 86400000 > 45 ? 3 : 1;
  for (let i = 1; i < sorted.length; i++) { const a = sorted[i - 1], b = sorted[i], ma = +a.slice(0, 4) * 12 + +a.slice(5, 7), mb = +b.slice(0, 4) * 12 + +b.slice(5, 7);
    if (mb - ma > step) for (let k = ma + step; k < mb; k += step) checks.push(`missing ${step === 3 ? "quarter" : "month"}: ${monthEnd(Math.floor((k - 1) / 12), ((k - 1) % 12) + 1)}`); }
  if (sorted.length) { const last = sorted[sorted.length - 1], now = new Date(), lm = +last.slice(0, 4) * 12 + +last.slice(5, 7), nm = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 - (now.getUTCDate() >= 8 ? 1 : 2);
    if (step === 1 && nm > lm) for (let k = lm + 1; k <= nm; k++) checks.push(`missing month: ${monthEnd(Math.floor((k - 1) / 12), ((k - 1) % 12) + 1)} (it should be published by the 7th of the month after)`); }
  return { kind: "pboc", rows, skipped, notes: [`${sorted.length} ${step === 3 ? "quarters" : "months"}`, pi >= 0 ? "available_from_utc = the published date in the file, 10:00 UTC" : "available_from_utc = the 7th of the next month, 10:00 UTC (no published date in the file)"], checks };
}

// already in the 6 columns: checked and passed through
function six(t: string[][]): Converted {
  const [head, ...body] = t, ix = (k: string) => head.findIndex((x) => x.toLowerCase() === k);
  const I = { s: ix("series_id"), d: ix("as_of"), a: ix("available_from_utc"), v: ix("value"), u: ix("unit"), src: ix("source") };
  const rows: SeriesRow[] = []; let skipped = 0; const checks: string[] = [];
  for (const r of body) { const d = ymd(r[I.d]), v = num(r[I.v]), a = I.a >= 0 ? r[I.a] : ""; if (!d || v == null || !r[I.s]) { skipped++; continue; }
    if (!a || !Number.isFinite(Date.parse(a))) { skipped++; checks.push(`${r[I.s]} ${d}: no available_from_utc`); continue; }
    if (Date.parse(a) < Date.parse(`${d}T00:00:00Z`)) checks.push(`${r[I.s]} ${d}: available_from_utc ${a} is before as_of`);
    rows.push({ series_id: snake(r[I.s]), as_of: d, available_from_utc: a, value: v, unit: I.u >= 0 ? r[I.u] : "", source: I.src >= 0 ? r[I.src] : "" }); }
  return { kind: "six", rows, skipped, notes: [], checks: checks.slice(0, 30) };
}

// other: any columns. The page picks the date column, the rule for available_from_utc (or a column with the published time),
// and for each number column whether it is kept and its series_id, unit and source.
export type Rule = "next_day" | "next_business_noon" | "same_day_end" | "cot_friday" | "seventh_next_month" | "column";
export const RULES: [Rule, string][] = [["next_business_noon", "Next business day, 12:00 UTC (like DFII10)"], ["next_day", "Next day, 00:00 UTC"], ["same_day_end", "Same day, 23:59 UTC"],
  ["cot_friday", "The Friday after, 15:30 New York (like COT)"], ["seventh_next_month", "The 7th of the next month, 10:00 UTC (like China gold)"], ["column", "From a column of the file (published time)"]];
export type ColPlan = { use: boolean; id: string; unit: string; source: string };
export type OtherOpts = { dateCol: number; rule: Rule; pubCol: number; cols: ColPlan[] };
export const otherDefaults = (head: string[], body: string[][], prefix = "", source = ""): OtherOpts => {
  const di = dateCol(head), pi = head.findIndex((x) => /publish|release|announce|available/i.test(x));
  return { dateCol: di, rule: pi >= 0 ? "column" : "next_day", pubCol: pi,
    cols: head.map((c, j) => ({ use: j !== di && j !== pi && body.slice(0, 50).some((r) => num(r[j]) != null), id: `${prefix ? snake(prefix) + "_" : ""}${snake(c)}`, unit: "", source })) };
};
const availOf = (d: string, o: OtherOpts, r: string[]): string | null => {
  switch (o.rule) {
    case "next_business_noon": return nextBusinessNoon(d);
    case "next_day": return `${addDays(d, 1)}T00:00Z`;
    case "same_day_end": return `${d}T23:59Z`;
    case "cot_friday": return cotAvailable(d);
    case "seventh_next_month": return pbocAvailable(d);
    case "column": { const x = (r[o.pubCol] ?? "").trim(); if (!x) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return `${x}T00:00Z`; const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(x) ? x : `${x.replace(" ", "T")}Z`); if (Number.isFinite(t)) return iso(t); const y = ymd(x); return y ? `${y}T00:00Z` : null; }
  }
};
function other(t: string[][], o: OtherOpts): Converted {
  const [, ...body] = t, rows: SeriesRow[] = []; let skipped = 0, noAvail = 0;
  for (const r of body) { const d = ymd(r[o.dateCol]); if (!d) { skipped++; continue; }
    const av = availOf(d, o, r); if (!av) { noAvail++; continue; }
    o.cols.forEach((c, j) => { if (!c.use || j === o.dateCol || !c.id) return; const v = num(r[j]); if (v == null) { skipped++; return; }
      rows.push({ series_id: snake(c.id), as_of: d, available_from_utc: av, value: v, unit: c.unit, source: c.source }); }); }
  const checks = noAvail ? [`${noAvail} lines have no published time in the chosen column: not written`] : [];
  if (!o.cols.some((c, j) => c.use && j !== o.dateCol)) checks.push("no number column is picked");
  return { kind: "other", rows, skipped, notes: [`available_from_utc: ${RULES.find((x) => x[0] === o.rule)?.[1]}`], checks };
}

export function convert(text: string, kind?: Kind, o?: OtherOpts): Converted {
  const t = parseCSV(text); if (t.length < 2) return { kind: kind ?? "other", rows: [], skipped: 0, notes: ["the file has no rows"], checks: [] };
  const k = kind ?? detect(t[0]);
  const c = k === "six" ? six(t) : k === "fred" ? fred(t) : k === "cot" ? cot(t) : k === "pboc" ? pboc(t) : other(t, o ?? otherDefaults(t[0], t.slice(1)));
  // one row per series and as_of (the last one in the file wins)
  const m = new Map<string, SeriesRow>(); let dup = 0;
  for (const r of c.rows) { const key = `${r.series_id}|${r.as_of}`; if (m.has(key)) dup++; m.set(key, r); }
  if (dup) c.checks.push(`${dup} rows had the same series_id and as_of: the last one is kept`);
  c.rows = [...m.values()].sort((a, b) => a.series_id.localeCompare(b.series_id) || a.as_of.localeCompare(b.as_of));
  return c;
}
export const toCSV = (rows: SeriesRow[]) => ["series_id,as_of,available_from_utc,value,unit,source", ...rows.map((r) => [r.series_id, r.as_of, r.available_from_utc, r.value, r.unit, r.source].map((x) => (/[,"]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x)).join(","))].join("\n");
