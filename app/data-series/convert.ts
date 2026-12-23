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
// COT: released 15:30 New York (20:30 UTC in US winter, 19:30 UTC in US summer), normally the Friday after the as_of Tuesday.
// COT_RELEASES = release days read from the CFTC release schedule (cftc.gov, Commitments of Traders, Release Schedule; checked
// 21 Dec 2026): inside that span a report is out on the first listed release day after its as_of. December 2026 had two reports in
// one week (as of Mon 14 Dec, out Wed 16 Dec; as of Wed 16 Dec, out Fri 18 Dec). Outside the span: the Friday rule, and an as_of
// that is not a Tuesday (holiday weeks) is flagged so it can be checked.
export const COT_RELEASES = ["2026-12-04", "2026-12-11", "2026-12-16", "2026-12-18", "2026-12-23", "2026-12-30", "2027-01-04"];
const cotRelease = (d: string): string | null => {
  if (d < addDays(COT_RELEASES[0], -7) || d >= COT_RELEASES[COT_RELEASES.length - 1]) return null;
  return COT_RELEASES.find((x) => x > d) ?? null;
};
// Kaiser 23 Dec (new CFTC rule): from 16 Dec 2026 the COT is out twice a week at 15:30 New York: the Monday report on the Wednesday,
// the Wednesday report on the Friday. After the listed schedule days: a Monday / Wednesday as_of is out 2 days later; any other day
// on the next Wednesday or Friday at least 2 days after it.
export const COT_TWICE_FROM = "2026-12-14";
const cotTwice = (d: string): string | null => {
  if (d < COT_TWICE_FROM) return null;
  if (dow(d) === 1 || dow(d) === 3) return addDays(d, 2);
  let f = addDays(d, 2); while (dow(f) !== 3 && dow(f) !== 5) f = addDays(f, 1); return f;
};
export const cotAvailable = (d: string) => {
  let f = cotRelease(d) ?? cotTwice(d);
  if (!f) { f = addDays(d, 1); while (dow(f) !== 5) f = addDays(f, 1); }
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
  if (h.some((x) => /china|pboc/.test(x))) return "pboc";   // only a file that says China / PBoC (a gold ETF file also has tonnes)
  // FRED download: observation_date (or DATE) and the series ids in capitals, e.g. DFII10
  if ((h[0] === "observation_date" || h[0] === "date") && head.length >= 2 && head.slice(1).every((x) => /^[A-Z0-9_]+$/.test(x.trim()))) return "fred";
  return "other";
}
// the date column: the first of these names found (a full date before a short form such as YYMMDD)
const DATE_COLS = [/^report_date_as_yyyy_mm_dd$|^report_date/, /^observation_date$|^date$|^as_of$/, /quarter_end|month_end/, /_date$|^month$|^period$/, /as_of_date/];
const dateCol = (h: string[]) => { const l = h.map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "_")); for (const re of DATE_COLS) { const i = l.findIndex((x) => re.test(x)); if (i >= 0) return i; } return 0; };

// ---- converters ----
const fredUnit = (id: string) => /^(DFII|DGS|DTB|DFF|DFEDTAR|T\d+Y|BAML|DPRIME|SOFR|IORB|EFFR)/.test(id) ? "%" : /^(VIXCLS|GVZCLS|OVXCLS|VXNCLS|DTWEX|SP500|NASDAQ)/.test(id) ? "index" : /^DCOIL/.test(id) ? "USD/barrel" : /^DEX/.test(id) ? "rate" : "";
function fred(t: string[][]): Converted {
  const [head, ...body] = t, rows: SeriesRow[] = []; let skipped = 0;
  for (const r of body) { const d = ymd(r[0]); if (!d) { skipped++; continue; }
    for (let j = 1; j < head.length; j++) { const v = num(r[j]); if (v == null) { skipped++; continue; }
      const id = snake(head[j]); rows.push({ series_id: id, as_of: d, available_from_utc: nextBusinessNoon(d), value: v, unit: fredUnit(id), source: "FRED" }); } }
  return { kind: "fred", rows, skipped, notes: ["available_from_utc = the next business day, 12:00 UTC (US holidays are not skipped)", "a missing value (\".\") is not written"], checks: [] };
}

// COT: the CFTC disaggregated columns (the full 191-column file or the key-columns file) -> COT_GOLD_* series. Only the "All"
// figures are kept: the "_Old" / "_Other" crop-year splits, "Change_in_*", "Pct_of_*" and the spreads are left out (the full file
// stays as the archive). Positions in contracts, trader counts in traders, concentration in % (of open interest).
const COT_GRP: [RegExp, string][] = [[/m_money|managed_money|^mm_|_mm_/, "MM"], [/prod_merc|producer|^prod_/, "PROD"], [/swap/, "SWAP"], [/other_rept/, "OTHER"], [/tot_rept|total_rept/, "TOTAL_REPT"], [/nonrept|non_rept|nonreportable/, "NONREPT"]];
function cotName(c: string): { id: string; unit: string } | null {
  const x = c.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (/_old$|_other$|change|chg|pct|percent|spread|^market|contract_market|cftc_|commodity|units|futonly|fut_only|report_date|as_of|yymmdd|_code/.test(x)) return null;
  if (/^conc_/.test(x)) { const m = /^conc_(gross|net)_le_(\d)_tdr_(long|short)/.exec(x); return m ? { id: `COT_GOLD_CONC_${m[1].toUpperCase()}_TOP${m[2]}_${m[3].toUpperCase()}`, unit: "%" } : null; }
  if (/^(open_interest|oi)(_all)?$/.test(x)) return { id: "COT_GOLD_OI", unit: "contracts" };
  const tr = /^traders?_|_traders?$|trader_count/.test(x);
  if (tr && /tot(al)?(_all)?$|^traders?_tot(al)?_all$/.test(x) && !/rept/.test(x)) return { id: "COT_GOLD_TRADERS_TOTAL", unit: "traders" };
  const side = /long/.test(x) ? "LONG" : /short/.test(x) ? "SHORT" : /net/.test(x) ? "NET" : "", grp = COT_GRP.find(([re]) => re.test(x))?.[1];
  if (!grp || !side) return null;
  return tr ? { id: `COT_GOLD_TRADERS_${grp}_${side}`, unit: "traders" } : { id: `COT_GOLD_${grp}_${side}`, unit: "contracts" };
}
function cot(t: string[][]): Converted {
  const [head, ...body0] = t, di = dateCol(head), mi = head.findIndex((x) => /market_and_exchange|market_name|^market$|contract_market_name|commodity_name/i.test(x));
  // Kaiser 23 Dec: a publish-time column in the file (e.g. available_from_utc) wins over the release rule, row by row
  const pi = pubColOf(head, di); let fromCol = 0;
  const body = mi >= 0 ? body0.filter((r) => /gold/i.test(r[mi] ?? "") && !/micro|mini|e-mini|options/i.test(r[mi] ?? "")) : body0;
  // each series from one column only (the first one that maps to it); the rest are listed
  const taken = new Map<string, number>(), cols = head.map((c, j) => { if (j === di || j === mi || j === pi) return null; const n = cotName(c); if (!n || taken.has(n.id)) return null; taken.set(n.id, j); return n; });
  const left = head.filter((_, j) => j !== di && j !== mi && j !== pi && !cols[j]);
  const rows: SeriesRow[] = []; let skipped = 0; const dates = new Set<string>(), checks: string[] = [];
  for (const r of body) { const d = ymd(r[di]); if (!d) { skipped++; continue; } dates.add(d);
    const got: Record<string, [number, string]> = {};
    cols.forEach((n, j) => { if (!n) return; const v = num(r[j]); if (v == null) { skipped++; return; } got[n.id] = [v, n.unit]; });
    // the nets, when the file has only the long and short columns
    for (const g of ["MM", "PROD", "SWAP", "OTHER", "NONREPT"]) { const L = got[`COT_GOLD_${g}_LONG`], S = got[`COT_GOLD_${g}_SHORT`]; if (got[`COT_GOLD_${g}_NET`] == null && L && S) got[`COT_GOLD_${g}_NET`] = [L[0] - S[0], "contracts"]; }
    const pt = pi >= 0 ? pubTime(r[pi]) : null; if (pt) fromCol++;
    for (const [id, [v, unit]] of Object.entries(got)) rows.push({ series_id: id, as_of: d, available_from_utc: pt ?? cotAvailable(d), value: v, unit, source: "CFTC" }); }
  // checks: one report a week, on a Tuesday
  const ds = [...dates].sort(), wk = new Map<string, string[]>();
  for (const d of ds) { if (dow(d) !== 2 && !cotRelease(d) && !(d >= COT_TWICE_FROM && (dow(d) === 1 || dow(d) === 3))) checks.push(`${d} is not a Tuesday (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow(d)]}): COT reports are as of a Tuesday`);
    const mon = addDays(d, -((dow(d) + 6) % 7)); wk.set(mon, [...(wk.get(mon) ?? []), d]); }
  for (const [mon, xs] of wk) if (xs.length > 1 && !xs.every((x) => cotRelease(x) || x >= COT_TWICE_FROM)) checks.push(`week of ${mon} has ${xs.length} reports (${xs.join(", ")}): one week has one report`);
  for (let i = 1; i < ds.length; i++) { const gap = (Date.parse(ds[i]) - Date.parse(ds[i - 1])) / 86400000; if (gap > 7.5) checks.push(`gap of ${Math.round(gap)} days between ${ds[i - 1]} and ${ds[i]}`); }
  const two = [...wk.values()].filter((xs) => xs.length > 1 && xs.every((x) => cotRelease(x) || x >= COT_TWICE_FROM));
  return { kind: "cot", rows, skipped, notes: [`${ds.length} reports${mi >= 0 ? " (gold rows only)" : ""}`, `${taken.size} columns kept${left.length ? `, ${left.length} left out (changes, % of open interest, old / other crop, spreads, codes)` : ""}`,
    pi >= 0 ? `available_from_utc = the column "${head[pi]}" of the file (${fromCol} of ${body.length} reports; the rest by the release rule)` : "available_from_utc = 15:30 New York (20:30 UTC winter, 19:30 UTC summer) on the release day: the Friday after the as_of Tuesday, or the CFTC release schedule day (Dec 2026 on); holiday weeks before that are flagged",
    ...two.map((xs) => `${xs.join(" and ")}: two reports in one week, both on the CFTC release schedule (out ${xs.map((x) => cotRelease(x)).join(" and ")})`)], checks };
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
  const gaps = sorted.slice(1).map((d, i) => (Date.parse(d) - Date.parse(sorted[i])) / 86400000).sort((x, y) => x - y);
  if (gaps.length && gaps[Math.floor(gaps.length / 2)] < 20) checks.push("this file has a number almost every day: it is not the PBoC monthly reserves (a gold ETF file?). Pick \"Other\" and give the series their own names");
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
// Kaiser 23 Dec: a column of the file with the publish time of each row (one date and time per row, UTC unless it has its own zone)
export const pubColOf = (head: string[], di: number) => head.findIndex((x, j) => j !== di && /publish|release|announce|available|avail_from|out_at/i.test(x));
export const pubTime = (raw: string | undefined): string | null => { const x = (raw ?? "").trim(); if (!x) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return `${x}T00:00Z`; const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(x) ? x.replace(" ", "T") : `${x.replace(" ", "T")}Z`); if (Number.isFinite(t)) return iso(t); const y = ymd(x); return y ? `${y}T00:00Z` : null; };
export type Rule = "next_day" | "next_business_noon" | "same_day_end" | "cot_friday" | "seventh_next_month" | "column";
export const RULES: [Rule, string][] = [["next_business_noon", "Next business day, 12:00 UTC (like DFII10)"], ["next_day", "Next day, 00:00 UTC"], ["same_day_end", "Same day, 23:59 UTC"],
  ["cot_friday", "The Friday after, 15:30 New York (like COT)"], ["seventh_next_month", "The 7th of the next month, 10:00 UTC (like China gold)"], ["column", "From a column of the file: the publish time of each row (UTC)"]];
export type ColPlan = { use: boolean; id: string; unit: string; source: string };
export type OtherOpts = { dateCol: number; rule: Rule; pubCol: number; cols: ColPlan[] };
export const otherDefaults = (head: string[], body: string[][], prefix = "", source = ""): OtherOpts => {
  const di = dateCol(head), pi = pubColOf(head, di);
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
    case "column": return pubTime(r[o.pubCol]);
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
