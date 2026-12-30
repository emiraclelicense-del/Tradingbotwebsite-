"use client";

import "../data-series/data-series.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { STORED_TFS, tfMinutes, tfOfGap, TFS, viewCandles, type Tf, type ViewCandle } from "./candles";
import RebuiltRows from "./rebuilt-rows";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// Raw 1-minute candles (m1_candles), sent live (every minute) by the TradingView "M1 Feed" script (alert -> /api/m1-feed).
// Pick Pakistan days, see the candles, download them as CSV.

type Candle = { t: string; o: number; h: number; l: number; c: number; v: number | null; source: string | null };

const PKT = 5 * 3600000;
const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;
const addDays = (ymd: string, d: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const pktText = (ms: number) => new Date(ms + PKT).toISOString().replace("T", " ").slice(0, 16);
const utcText = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);
// minutes since midnight in New York (daylight saving handled by the browser)
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const nyMin = (ms: number) => { const [h, m] = NY.format(ms).split(":").map(Number); return h * 60 + m; };
// the symbols of the M1 Feed alerts and the back-fills (website names): these always, plus every symbol found in m1_candles
const SYMBOL_NAMES: Record<string, string> = {
  XAUUSD: "Gold", XAGUSD: "Silver", EURUSD: "", DXY: "Dollar index", USOIL: "US oil", UKOIL: "UK oil", US30USD: "Dow", SPX500USD: "S&P 500",
  NAS100USD: "Nasdaq", VIX: "", US02Y: "2-year yield", US10Y: "10-year yield", US30Y: "30-year yield", BTCUSD: "Bitcoin",
  // 18 Dec: more markets
  USDJPY: "", USDCNH: "Chinese yuan", GBPUSD: "", GER40: "Germany 40 (DAX)", JPN225: "Japan 225 (Nikkei)", HK50: "Hong Kong 50 (Hang Seng)", CHINA50: "China 50",
};
const SYMBOLS = Object.keys(SYMBOL_NAMES);
const SOURCE_NAMES: Record<string, string> = { tv: "TradingView", "oanda-export": "OANDA export", "kaiser-file": "Team file", dukascopy: "Dukascopy", "csv-upload": "CSV upload", yahoo: "Yahoo Finance", "vix-rebuilt": "VIX rebuilt" };
const UPLOAD_BATCH = 500;

// CSV import: this page's own CSV, a TradingView chart export (time = unix seconds or with its UTC offset), an MT5 export
// (<DATE> <TIME> columns) or any file with time / open / high / low / close (volume optional) columns. A time without its own
// zone (no "Z", "+05:00" or "GMT+0200") is read in the zone picked on the page. Only whole minutes are kept.
type Parsed = { rows: [number, number, number, number, number, number | null][]; skipped: number; error: string; mt5: boolean; future: number };
// MT5 brokers (OANDA, most others) keep the server clock at New York + 7 h: UTC+3 in the US summer, UTC+2 in winter
const MT5_ZONE = 9999;
const NY_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const nyOffMin = (ms: number) => { const p = Object.fromEntries(NY_PARTS.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000); };
// local = the server clock read as if UTC (seconds) -> real UTC seconds
const fromMt5 = (local: number) => { for (const ny of [-240, -300]) { const u = local - (ny + 420) * 60; if (nyOffMin(u * 1000) === ny) return u; } return local - 120 * 60; };
const num = (x: string | undefined) => { const v = Number((x ?? "").replace(/["']/g, "").trim()); return (x ?? "").trim() !== "" && Number.isFinite(v) ? v : null; };
function timeOf(raw: string, offMin: number): number | null {
  const x = raw.replace(/["']/g, "").trim();
  if (/^\d+(\.\d+)?$/.test(x)) { const v = Number(x); return v > 1e12 ? Math.floor(v / 1000) : v > 1e9 ? Math.floor(v) : null; }
  let m = x.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/), y, mo, d;
  if (m) { [y, mo, d] = [m[1], m[2], m[3]]; } else {
    m = x.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);   // day first (Dukascopy export)
    if (!m) return null;
    [d, mo, y] = [m[1], m[2], m[3]];
  }
  const tail = x.slice(m[0].length), z = tail.match(/(Z|[+-]\d{2}:?\d{2})\s*$/i);
  let off = offMin;
  if (z) off = z[1].toUpperCase() === "Z" ? 0 : (z[1][0] === "-" ? -1 : 1) * (Number(z[1].slice(1, 3)) * 60 + Number(z[1].slice(-2)));
  const local = Date.UTC(+y, +mo - 1, +d, +m[4], +m[5], +(m[6] ?? 0)) / 1000;
  const s = off === MT5_ZONE ? fromMt5(local) : local - off * 60;
  return Number.isFinite(s) ? s : null;
}
function parseCsv(text: string, offMin: number): Parsed {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0, error: "The file is empty.", mt5: false, future: 0 };
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const split = (l: string) => l.split(sep).map((c) => c.trim());
  const head = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const hasHead = head.some((h) => /[a-z]/.test(h) && !/^\d/.test(h));
  const find = (...names: string[]) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  let ti = 0, di = -1, oi = 1, hi = 2, li = 3, ci = 4, vi = 5;
  if (hasHead) {
    ti = find("time", "timeutc", "timepkt", "datetime", "timestamp", "gmttime", "localtime", "date"); di = -1;
    if (head[ti] === "timeutc" || head[ti] === "gmttime") offMin = 0; else if (head[ti] === "timepkt") offMin = 300;   // the column name says the zone
    if (head[ti] === "time" && head.includes("date")) di = head.indexOf("date");   // MT5: <DATE> and <TIME> columns
    oi = find("open", "o"); hi = find("high", "h"); li = find("low", "l"); ci = find("close", "c"); vi = find("volume", "tickvol", "vol", "v");
    if (ti < 0 || oi < 0 || hi < 0 || li < 0 || ci < 0) return { rows: [], skipped: 0, error: `Columns not found (need time, open, high, low, close). Header: ${lines[0].slice(0, 120)}`, mt5: false, future: 0 };
  }
  const byT = new Map<number, Parsed["rows"][number]>();
  let skipped = 0;
  for (const l of lines.slice(hasHead ? 1 : 0)) {
    const c = split(l), t = timeOf(di >= 0 ? `${c[di]} ${c[ti]}` : c[ti] ?? "", offMin);
    const o = num(c[oi]), h = num(c[hi]), lo = num(c[li]), cl = num(c[ci]);
    if (t === null || t % 60 !== 0 || o === null || h === null || lo === null || cl === null || h < lo) { skipped++; continue; }
    byT.set(t, [t, o, h, lo, cl, vi >= 0 ? num(c[vi]) : null]);
  }
  const rows = [...byT.values()].sort((a, b) => a[0] - b[0]), nowS = Date.now() / 1000 + 120;
  return { rows, skipped, error: byT.size ? "" : "No candles found in the file.", mt5: di >= 0 || lines[0].includes("<"), future: rows.filter((r) => r[0] > nowS).length };
}
// the longest day range read at once (the 1-minute candles are read to build a higher timeframe)
const maxDaysOf = (tf: Tf) => (tfMinutes(tf) <= 5 ? 31 : tfMinutes(tf) <= 60 ? 93 : 186);
const PAGE = 120;
type Stored = { tf: Tf; rows: Candle[] };
type Cover = { tf: Tf; first: string; last: string; count: number | null };
// read every row of a query: count first, then 1,000 rows a call, 6 calls at a time
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readAll(build: () => any, onPart?: (done: number, total: number) => void): Promise<{ rows: Candle[]; error: string }> {
  const { count, error } = await build().select("t", { count: "exact", head: true });
  if (error) return { rows: [], error: error.message };
  const total = count ?? 0, parts: Candle[][] = [];
  let done = 0;
  for (let i = 0; i < total; i += 6000) {
    const batch = await Promise.all([0, 1, 2, 3, 4, 5].map((k) => i + k * 1000).filter((f) => f < total).map((f) =>
      build().select("t,o,h,l,c,v,source").order("t").range(f, f + 999)));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bad = batch.find((b: any) => b.error);
    if (bad?.error) return { rows: parts.flat(), error: bad.error.message };
    for (const b of batch) { parts.push((b.data ?? []) as Candle[]); done += b.data?.length ?? 0; }
    onPart?.(done, total);
  }
  return { rows: parts.flat(), error: "" };
}
const dayText = (t: string) => pktText(Date.parse(t)).slice(0, 10);

export default function M1DataPage() {
  const [symbol, setSymbol] = useState("XAUUSD");
  const [symbols, setSymbols] = useState<string[]>(SYMBOLS);
  const [dFrom, setDFrom] = useState(pktToday());
  const [dTo, setDTo] = useState(pktToday());
  // All time: every candle of the symbol (no day limit; read once, not every minute)
  const [allTime, setAllTime] = useState(false);
  const [progress, setProgress] = useState("");
  const [rows, setRows] = useState<Candle[]>([]);
  const [latest, setLatest] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  // 18 Dec (E2): the candles in a higher timeframe (the 1-minute candles joined; see candles.ts). 21 Dec: picked first on the
  // page (M1 by default); a higher timeframe also shows the candles uploaded in that timeframe (htf_candles, e.g. EURUSD H1 2011-2020)
  const [tf, setTf] = useState<Tf>("M1");
  const [stored, setStored] = useState<Stored[]>([]);
  const [cover, setCover] = useState<Cover[]>([]);
  const maxDays = maxDaysOf(tf);
  const view = useMemo(() => viewCandles(rows, stored, tf), [rows, stored, tf]);
  // CSV import
  const [upSym, setUpSym] = useState("XAUUSD");
  const [upTf, setUpTf] = useState<Tf | "">("");   // "" = as found in the file
  const [upZone, setUpZone] = useState(0);   // minutes east of UTC for times without their own zone
  const [upText, setUpText] = useState("");
  const [upName, setUpName] = useState("");
  const [upToken, setUpToken] = useState("");
  const [upMsg, setUpMsg] = useState("");
  const [upBusy, setUpBusy] = useState(false);
  // 23 Dec: the export / delete block has its own symbol and timeframe; From / To = UTC days (both included), empty = from
  // the first candle / to the last one
  const [delSym, setDelSym] = useState("XAUUSD");
  const [delTf, setDelTf] = useState<Tf>("M1");
  const [delFrom, setDelFrom] = useState("");
  const [delMsg, setDelMsg] = useState("");
  const [delN, setDelN] = useState<number | null>(null);
  const [delEst, setDelEst] = useState(false);   // a very large filter: the database's estimate (the exact number is read before deleting)   // the candles of the filter (read without the key: the tables are public)
  const [delTo, setDelTo] = useState("");
  const [delSrc, setDelSrc] = useState("all");
  const parsed = useMemo(() => (upText ? parseCsv(upText, upZone) : null), [upText, upZone]);
  // the timeframe of the file: the most common step between its candles
  const fileTf = useMemo<Tf>(() => {
    const r = parsed?.rows ?? [], k = new Map<number, number>();
    for (let i = 1; i < r.length; i++) { const g = (r[i][0] - r[i - 1][0]) / 60; k.set(g, (k.get(g) ?? 0) + 1); }
    const top = [...k.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? tfOfGap(top[0]) : "M1";
  }, [parsed]);
  const upTfUsed: Tf = upTf || fileTf;
  // live: when the days include today the candles are read again every minute
  const [tick, setTick] = useState(0);
  const lastKey = useRef("");
  const rowsRef = useRef<Candle[]>([]);
  useEffect(() => { rowsRef.current = rows; }, [rows]);
  const live = !allTime && dTo >= pktToday();
  useEffect(() => { if (!live) return; const id = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(id); }, [live]);

  // every symbol stored: walk the (symbol, t) key one symbol at a time (one small query per symbol)
  useEffect(() => {
    let stop = false;
    (async () => {
      const found: string[] = [];
      for (const table of ["m1_candles", "htf_candles"])
        for (let last = "", k = 0; k < 50; k++) {
          let q = supabase.from(table).select("symbol").order("symbol").limit(1);
          if (last) q = q.gt("symbol", last);
          const { data, error } = await q;
          if (stop || error || !data?.length) break;
          last = (data[0] as { symbol: string }).symbol;
          if (!found.includes(last)) found.push(last);
        }
      if (!stop) setSymbols([...SYMBOLS, ...found.filter((x) => !SYMBOLS.includes(x)).sort()]);
    })();
    return () => { stop = true; };
  }, []);

  // what is stored for the symbol: the 1-minute candles and each uploaded higher timeframe (first and last day)
  useEffect(() => {
    let stop = false;
    (async () => {
      const edge = async (table: string, t: Tf | null, asc: boolean) => {
        let q = supabase.from(table).select("t").eq("symbol", symbol);
        if (t) q = q.eq("tf", t);
        const { data } = await q.order("t", { ascending: asc }).limit(1);
        return (data?.[0] as { t: string } | undefined)?.t ?? null;
      };
      const out: Cover[] = [];
      const m1a = await edge("m1_candles", null, true);
      if (m1a) out.push({ tf: "M1", first: m1a, last: (await edge("m1_candles", null, false)) ?? m1a, count: null });
      for (const x of STORED_TFS) {
        const a = await edge("htf_candles", x, true);
        if (stop) return;
        if (!a) continue;
        const { count } = await supabase.from("htf_candles").select("t", { count: "exact", head: true }).eq("symbol", symbol).eq("tf", x);
        out.push({ tf: x, first: a, last: (await edge("htf_candles", x, false)) ?? a, count: count ?? null });
      }
      if (!stop) setCover(out);
    })();
    return () => { stop = true; };
  }, [symbol, tick]);
  // jump to stored data: its timeframe and its last days
  const goCover = (c: Cover) => {
    const t = c.tf === "M1" ? tf : c.tf, end = dayText(c.last) > pktToday() ? pktToday() : dayText(c.last);
    const start = addDays(end, -(maxDaysOf(t) - 1));
    setTf(t); setAllTime(false); setDTo(end); setDFrom(start < dayText(c.first) ? dayText(c.first) : start); setPage(0);
  };

  const quick = (back: number, len: number) => { const end = addDays(pktToday(), -back); setAllTime(false); setDTo(end); setDFrom(addDays(end, -(len - 1))); };

  useEffect(() => {
    let stop = false;
    (async () => {
      const key = allTime ? `${symbol}|all` : `${symbol}|${dFrom}|${dTo}`;
      const fresh = key !== lastKey.current;
      // a new symbol / days: full reload (page 1); the minute refresh keeps the page you are on and reads only the newest candles
      if (fresh) { lastKey.current = key; setLoading(true); setPage(0); }
      setError("");
      const from = pktDayStart(dFrom), to = pktDayStart(dTo) + 86400000;
      if (!allTime && (!(to > from) || to - from > maxDays * 86400000)) { setRows([]); setStored([]); setError(`Pick up to ${maxDays} days for ${tf}, or All time.`); setLoading(false); return; }
      const build = (fromIso: string) => () => ({
        select: (cols: string, opt?: object) => { let r = supabase.from("m1_candles").select(cols, opt as never).eq("symbol", symbol).gte("t", fromIso); if (!allTime) r = r.lt("t", new Date(to).toISOString()); return r; },
      });
      const startIso = allTime ? "1970-01-01T00:00:00Z" : new Date(from).toISOString();
      if (!fresh && rowsRef.current.length) {
        // minute refresh: from the last candle shown (it may have changed) to now
        const lastT = rowsRef.current[rowsRef.current.length - 1].t;
        const { rows: add, error } = await readAll(build(lastT));
        if (stop) return;
        if (error) { setError(error); return; }
        const keep = rowsRef.current.filter((r) => Date.parse(r.t) < Date.parse(lastT));
        const out = [...keep, ...add];
        setRows(out);
        if (out.length) setLatest(out[out.length - 1].t);
        return;
      }
      const { rows: out, error } = await readAll(build(startIso), (d, t) => { if (!stop && t > 6000) setProgress(`${d.toLocaleString()} / ${t.toLocaleString()}`); });
      if (stop) return;
      setProgress("");
      if (error) setError(error);
      const { data: last } = await supabase.from("m1_candles").select("t").eq("symbol", symbol).order("t", { ascending: false }).limit(1);
      if (stop) return;
      setLatest(last?.[0]?.t ?? null);
      setRows(out);
      setLoading(false);
    })();
    return () => { stop = true; };
  }, [symbol, dFrom, dTo, tick, allTime, maxDays]);  // eslint-disable-line react-hooks/exhaustive-deps

  // the candles uploaded in a higher timeframe (the same or lower than the one picked), for the same days
  useEffect(() => {
    let stop = false;
    (async () => {
      const want = cover.filter((c) => c.tf !== "M1" && tfMinutes(c.tf) <= tfMinutes(tf)).map((c) => c.tf);
      if (!want.length) { setStored([]); return; }
      const from = pktDayStart(dFrom), to = pktDayStart(dTo) + 86400000;
      if (!allTime && (!(to > from) || to - from > maxDays * 86400000)) { setStored([]); return; }
      const out: Stored[] = [];
      for (const x of want) {
        const build = () => ({
          select: (cols: string, opt?: object) => { let r = supabase.from("htf_candles").select(cols, opt as never).eq("symbol", symbol).eq("tf", x); if (!allTime) r = r.gte("t", new Date(from).toISOString()).lt("t", new Date(to).toISOString()); return r; },
        });
        const { rows: r, error } = await readAll(build);
        if (stop) return;
        if (error) { setError(error); break; }
        if (r.length) out.push({ tf: x, rows: r });
      }
      if (!stop) setStored(out);
    })();
    return () => { stop = true; };
  }, [symbol, dFrom, dTo, allTime, tf, maxDays, cover]);

  // missing minutes inside a trading session (a gap of 2 minutes to 3 hours; longer = market closed). The daily gold break
  // 17:00-18:00 New York (03:00-04:00 PKT in winter) is not a gap: a gap that starts at 16:55-17:05 New York and ends by
  // 18:30 New York is that break.
  const gaps = useMemo(() => {
    const g: { from: number; mins: number }[] = [];
    for (let i = 1; i < rows.length; i++) {
      const a = Date.parse(rows[i - 1].t), b = Date.parse(rows[i].t), m = (b - a) / 60000 - 1;
      if (m < 1 || m >= 180) continue;
      const s = nyMin(a + 60000), e = nyMin(b);
      if (s >= 16 * 60 + 55 && s <= 17 * 60 + 5 && e <= 18 * 60 + 30) continue;
      g.push({ from: a + 60000, mins: m });
    }
    return g;
  }, [rows]);

  // 22 Dec (item 7): the days with minutes missing outside the daily break and holiday closes (from 1 Sep 2026, the same rule
  // as Missing minutes above; worked out on the server, kept 10 minutes), newest first; a day opens on a click
  const [gapDays, setGapDays] = useState<{ day: string; mins: number; gaps: number; first: string }[] | null>(null);
  const [gapAll, setGapAll] = useState(false);
  useEffect(() => {
    let stop = false; setGapDays(null);
    fetch(`/api/m1-gaps?symbol=${encodeURIComponent(symbol)}`).then((r) => r.json()).then((j) => { if (!stop) setGapDays(Array.isArray(j.days) ? j.days : []); })
      .catch(() => { if (!stop) setGapDays([]); });
    return () => { stop = true; };
  }, [symbol, tick]);

  // the last column: the source of a 1-minute candle; for a higher timeframe what it is built from
  const fromText = (r: ViewCandle) => tf === "M1" ? SOURCE_NAMES[r.source ?? "tv"] ?? r.source ?? ""
    : r.from === tf ? `${tf} file (${SOURCE_NAMES[r.source ?? "csv-upload"] ?? r.source})` : `${r.n} × ${r.from}`;
  function downloadCsv() {
    const lines = [`time_utc,time_pkt,open,high,low,close,volume,${tf === "M1" ? "source" : "built_from"}`];
    for (const r of view) { const ms = Date.parse(r.t); lines.push(`${utcText(ms)},${pktText(ms)},${r.o},${r.h},${r.l},${r.c},${r.v ?? ""},${fromText(r)}`); }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = allTime ? `${symbol}-${tf}-all-time.csv` : `${symbol}-${tf}-${dFrom}${dTo !== dFrom ? `-to-${dTo}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function upload() {
    if (!parsed?.rows.length || upBusy) return;
    const sym = upSym.toUpperCase().trim();
    if (!/^[A-Z0-9._!-]{1,20}$/.test(sym)) { setUpMsg("Pick a symbol name (letters and numbers)."); return; }
    if (!upToken) { setUpMsg("Enter the upload key (the M1 Feed token)."); return; }
    setUpBusy(true);
    let stored = 0;
    try {
      for (let i = 0; i < parsed.rows.length; i += UPLOAD_BATCH) {
        const c = parsed.rows.slice(i, i + UPLOAD_BATCH).map((r) => r.map((x) => x ?? "").join(",")).join(";");
        const res = await fetch("/api/m1-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: upToken, symbol: sym, source: "csv-upload", tf: upTfUsed, c }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) { setUpMsg(`Stopped at candle ${i + 1}: ${res.status === 401 ? "wrong upload key" : j.error ?? res.status}. ${stored.toLocaleString()} candles sent before.`); return; }
        stored += j.stored ?? 0;
        setUpMsg(`Sending… ${Math.min(i + UPLOAD_BATCH, parsed.rows.length).toLocaleString()} / ${parsed.rows.length.toLocaleString()}`);
      }
      setUpMsg(`Done: ${stored.toLocaleString()} ${upTfUsed} candles of ${sym} stored (a candle already there with the same open time was replaced).`);
      setSymbol(sym); setTf(upTfUsed); setTick((n) => n + 1);
    } catch (e) { setUpMsg(`Upload failed: ${String(e)}. ${stored.toLocaleString()} candles sent before.`); } finally { setUpBusy(false); }
  }

  async function removeUpload() {
    const sym = upSym.toUpperCase().trim();
    if (!upToken) { setUpMsg("Enter the upload key (the M1 Feed token) first."); return; }
    if (!window.confirm(`Delete every ${upTfUsed} candle of ${sym} with source "CSV upload"? TradingView candles stay.`)) return;
    setUpBusy(true);
    try {
      const res = await fetch("/api/m1-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: upToken, symbol: sym, tf: upTfUsed, delete: "csv-upload" }) });
      const j = await res.json().catch(() => ({}));
      setUpMsg(res.ok && j.ok ? `Deleted ${Number(j.deleted ?? 0).toLocaleString()} uploaded ${upTfUsed} candles of ${sym}.` : `Not deleted: ${res.status === 401 ? "wrong upload key" : j.error ?? res.status}`);
      setTick((n) => n + 1);
    } catch (e) { setUpMsg(`Not deleted: ${String(e)}`); } finally { setUpBusy(false); }
  }

  // delete the candles of one symbol and ONE timeframe between two UTC days (both included; empty = from the first / to the last
  // candle), of every source or one: first the number of candles is read and shown, then the delete is asked for
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const delSel = () => ({ from: delFrom ? `${delFrom}T00:00:00Z` : undefined, to: delTo ? new Date(Date.parse(`${delTo}T00:00:00Z`) + 86400000).toISOString() : undefined, source: delSrc });
  const delOk = (!delFrom || DAY.test(delFrom)) && (!delTo || DAY.test(delTo)) && (!delFrom || !delTo || delTo >= delFrom);
  const delWhat = () => `the ${delTf} candles of ${delSym.toUpperCase().trim()} from ${delFrom ? `${delFrom} 00:00` : "the first candle"} to ${delTo ? `${delTo} 23:59 UTC` : "the last candle"}, ${delSrc === "all" ? "every source (TradingView included)" : `source "${SOURCE_NAMES[delSrc] ?? delSrc}"`}`;
  const exportSel = () => { const d = delSel(); return `/api/m1-feed?symbol=${encodeURIComponent(delSym.toUpperCase().trim())}&tf=${delTf}${d.from ? `&from=${delFrom}` : ""}${d.to ? `&to=${d.to.slice(0, 10)}` : ""}${delSrc !== "all" ? `&source=${delSrc}` : ""}`; };
  useEffect(() => {
    setDelN(null); setDelEst(false);
    if (!delOk) return;
    let stop = false;
    const id = setTimeout(async () => {
      const sym = delSym.toUpperCase().trim(), d = delSel();
      const read = async (how: "exact" | "estimated") => {
        let q = delTf === "M1" ? supabase.from("m1_candles").select("t", { count: how, head: true }).eq("symbol", sym) : supabase.from("htf_candles").select("t", { count: how, head: true }).eq("symbol", sym).eq("tf", delTf);
        if (d.from) q = q.gte("t", d.from);
        if (d.to) q = q.lt("t", d.to);
        if (delSrc !== "all") q = q.eq("source", delSrc);
        return Promise.race([q.then((x) => x), new Promise<{ count: null; error: string }>((ok) => setTimeout(() => ok({ count: null, error: "slow" }), 20000))]);
      };
      const a = await read("exact");
      if (stop) return;
      if (!a.error) { setDelN(a.count ?? 0); return; }
      const b = await read("estimated");
      if (!stop && !b.error && b.count != null) { setDelN(b.count); setDelEst(true); }
    }, 400);
    return () => { stop = true; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delSym, delTf, delFrom, delTo, delSrc, delOk, tick]);
  async function removeRange() {
    const sym = delSym.toUpperCase().trim();
    if (!upToken) { setDelMsg("Enter the upload key (the M1 Feed token) first."); return; }
    if (!/^[A-Z0-9._!-]{1,20}$/.test(sym)) { setDelMsg("Pick a symbol."); return; }
    if (!delOk) { setDelMsg("The last day must not be before the first."); return; }
    setUpBusy(true); setDelMsg("Counting…");
    try {
      const post = (o: Record<string, unknown>) => fetch("/api/m1-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: upToken, symbol: sym, tf: delTf, ...o }) }).then(async (r) => ({ r, j: await r.json().catch(() => ({})) }));
      const c = await post({ count: delSel() });
      if (!c.r.ok || !c.j.ok) { setDelMsg(`Not counted: ${c.r.status === 401 ? "wrong upload key" : c.j.error ?? c.r.status}`); return; }
      const n = Number(c.j.count ?? 0);
      if (!n) { setDelMsg(`Nothing to delete: no ${delWhat()}.`); return; }
      if (!window.confirm(`Delete ${n.toLocaleString()} candles: ${delWhat()}?\n\nOther timeframes of ${sym} are not touched. Use Export CSV first if you may want them back.`)) { setDelMsg(`Not deleted (${n.toLocaleString()} candles in the selection).`); return; }
      const d = await post({ delete: delSel() });
      setDelMsg(d.r.ok && d.j.ok ? `Deleted ${Number(d.j.deleted ?? 0).toLocaleString()} candles: ${delWhat()}.` : `Not deleted: ${d.r.status === 401 ? "wrong upload key" : d.j.error ?? d.r.status}`);
      setTick((k) => k + 1);
    } catch (e) { setDelMsg(`Not deleted: ${String(e)}`); } finally { setUpBusy(false); }
  }

  const shown = [...view].reverse().slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(view.length / PAGE));
  const ageMin = latest ? Math.round((Date.now() - Date.parse(latest)) / 60000) : null;

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">RAW DATA · TRADINGVIEW</p><h1>M1 <span>Data</span></h1>
      <p className="subhead">Raw 1-minute candles from TradingView (the same feed the four Golden scripts use), sent live by the M1 Feed alert (each candle the minute it closes). Older history from 1 Sep 2026 is loaded from Dukascopy, Yahoo Finance, OANDA exports or uploaded CSV files (the Source column says which); a loaded file never replaces a minute already stored. VIX: real 1-minute cash VIX only from about 17 Nov (Yahoo Finance, the same prices as TradingView); before that the minutes are “VIX rebuilt”: the minute moves of the Dukascopy VIX CFD set to the level of the real cash VIX every 5 minutes (from 19 Oct) or every hour (1 Sep to 19 Oct), so they are close but not exact (typical difference about 0.02 with 5-minute levels, about 0.12 with hourly levels; real 1-minute bars are used wherever they exist). Times in Pakistan time (PKT) and UTC; each candle is listed at its open time. Gold and oil have no candles in their daily break 17:00-18:00 New York (03:00 to about 04:04 PKT), forex and gold none at the weekend, VIX and US10Y only in their market hours; those are not counted as gaps. Bitcoin trades all week.</p></div></section>

    <section className="history-filters m1-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Timeframe · selected: <b>{tf}</b>{tf === "M1" ? " (1-minute candles as stored)" : tf === "H4" ? " (4 hours from 17:00 New York)" : tf === "D1" ? " (trading day, 17:00 to 17:00 New York)" : " (on the UTC clock)"}</legend><div className="time-filter-buttons">
        {TFS.map((x) => <button key={x} type="button" className={tf === x ? "active" : ""} aria-pressed={tf === x} onClick={() => { setTf(x); setPage(0); }}>{tf === x ? "✓ " : ""}{x}{cover.some((c) => c.tf === x && x !== "M1") ? " · file" : ""}</button>)}
        <span className="tv-dates">Stored for {symbol}: {cover.length ? cover.map((c) => <button key={c.tf} type="button" onClick={() => goCover(c)} title={`Show the last ${maxDaysOf(c.tf === "M1" ? tf : c.tf)} days of these ${c.tf} candles`}>{c.tf} {dayText(c.first)} – {dayText(c.last)}{c.count !== null ? ` · ${c.count.toLocaleString()}` : ""}</button>) : "nothing"}</span>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Symbol · selected: <b>{symbol}{SYMBOL_NAMES[symbol] ? ` (${SYMBOL_NAMES[symbol]})` : ""}</b></legend><div className="time-filter-buttons">
        {symbols.map((x) => <button key={x} type="button" className={symbol === x ? "active" : ""} aria-pressed={symbol === x} onClick={() => setSymbol(x)} title={SYMBOL_NAMES[x] || x}>{symbol === x ? "✓ " : ""}{x}{SYMBOL_NAMES[x] ? ` · ${SYMBOL_NAMES[x]}` : ""}</button>)}
        <span className="tv-dates"><label>Other <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase().trim())} aria-label="Symbol" size={10} /></label></span>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Days (Pakistan time) · selected: <b>{allTime ? "All time" : dFrom === dTo ? dFrom : `${dFrom} – ${dTo}`}</b> · up to {maxDays} days in {tf}</legend><div className="time-filter-buttons">
        {([["Today", 0, 1], ["Yesterday", 1, 1], ["7 days", 0, 7]] as const).map(([label, back, len]) => {
          const on = !allTime && dTo === addDays(pktToday(), -back) && dFrom === addDays(dTo, -(len - 1));
          return <button key={label} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => quick(back, len)}>{on ? "✓ " : ""}{label}</button>;
        })}
        <button type="button" className={allTime ? "active" : ""} aria-pressed={allTime} onClick={() => { if (allTime) setTick((n) => n + 1); setAllTime(true); }} title="Every candle stored for this symbol (click again to read it again)">{allTime ? "✓ " : ""}All time</button>
        <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => { setAllTime(false); setDFrom(e.target.value); }} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => { setAllTime(false); setDTo(e.target.value); }} /></label></span>
      </div></fieldset>
    </section>

    <section className="stats" aria-label="Summary">
      <article><span>Candles ({tf})</span><strong>{loading ? (progress || "…") : view.length.toLocaleString()}</strong><span>{view.length ? `${pktText(Date.parse(view[0].t))} – ${pktText(Date.parse(view[view.length - 1].t))} PKT` : "none in these days"}{tf !== "M1" ? ` · from ${[rows.length ? `${rows.length.toLocaleString()} M1` : "", ...stored.map((x) => `${x.rows.length.toLocaleString()} ${x.tf} file`)].filter(Boolean).join(" + ") || "nothing"}` : ""}</span></article>
      <article><span>Last candle stored</span><strong>{latest ? pktText(Date.parse(latest)).slice(11) : "—"}</strong><span>{latest ? `${pktText(Date.parse(latest)).slice(0, 10)} PKT${ageMin !== null ? ` · ${ageMin < 120 ? `${ageMin} min ago` : `${Math.round(ageMin / 60)} h ago`}` : ""}` : "nothing yet"}{live ? " · page updates every minute" : ""}</span></article>
      <article><span>Missing minutes</span><strong>{loading ? "…" : gaps.reduce((s, g) => s + g.mins, 0)}</strong><span>{gaps.length ? `${gaps.length} gaps inside trading hours` : "no gaps"}</span></article>
    </section>

    {error && <p className="notice">{error}</p>}
    {gaps.length > 0 && <p className="notice">Gaps (no candle from TradingView, often a quiet minute): {gaps.slice(0, 12).map((g) => `${pktText(g.from)} PKT +${g.mins}m`).join(" · ")}{gaps.length > 12 ? ` … (${gaps.length - 12} more)` : ""}</p>}

    <section className="m1-gapdays" aria-label="Days with missing minutes">
      <h2>Days with missing minutes · {symbol}</h2>
      <p className="subhead">Since 1 Sep 2026, outside the daily break and holiday closes (Pakistan days, newest first). Tap a day to see its candles.</p>
      {gapDays === null ? <p className="subhead">Checking…</p> : !gapDays.length ? <p className="subhead">No day with missing minutes.</p> : <div className="time-filter-buttons">
        {(gapAll ? gapDays : gapDays.slice(0, 20)).map((g) => { const on = !allTime && dFrom <= g.day && g.day <= dTo;
          return <button key={g.day} type="button" className={on ? "active" : ""} aria-pressed={on} title={`${g.gaps} gap${g.gaps > 1 ? "s" : ""}, the first at ${pktText(Date.parse(g.first))} PKT`}
            onClick={() => { setAllTime(false); setDFrom(g.day); setDTo(g.day); setPage(0); }}>{on ? "✓ " : ""}{new Date(`${g.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} · {g.mins} min</button>; })}
        {gapDays.length > 20 && <button type="button" onClick={() => setGapAll(!gapAll)}>{gapAll ? "Show the last 20" : `Show all ${gapDays.length}`}</button>}
      </div>}
    </section>

    <section className="table-card">
      <div className="table-title"><h2>{symbol} {tf} · {allTime ? "all time" : `${dFrom}${dTo !== dFrom ? ` – ${dTo}` : ""}`}</h2>
        <div className="tv-title-right"><button type="button" className="tv-export" onClick={downloadCsv} disabled={!rows.length}>Download CSV</button></div></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Time (PKT)</th><th>Time (UTC)</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>{tf === "M1" ? "Source" : "Built from"}</th></tr></thead>
        <tbody>
          {shown.map((r) => { const ms = Date.parse(r.t); return <tr key={r.t}><td>{pktText(ms)}</td><td>{utcText(ms)}</td><td>{r.o}</td><td>{r.h}</td><td>{r.l}</td><td className={r.c >= r.o ? "positive" : "negative"}>{r.c}</td><td>{r.v ?? ""}</td><td>{fromText(r)}</td></tr>; })}
          {!shown.length && <tr><td colSpan={8} className="empty">{loading ? "Loading…" : `No ${tf} candles in these days.${cover.some((c) => c.tf !== "M1") && tf === "M1" ? " This symbol also has candles uploaded in a higher timeframe: pick it above." : ""}`}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <div className="pagination">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
        <span>Page {page + 1} of {pages} (newest first)</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Older</button>
      </div>}
    </section>

    <section className="table-card" aria-label="Import CSV">
      <div className="table-title"><h2>Import CSV</h2></div>
      <p className="subhead">Upload a CSV file (1-minute, or an H1 / D1 file: pick its timeframe below): this page&apos;s own CSV, a TradingView chart export, an MT5 export (&lt;DATE&gt; &lt;TIME&gt;) or any file with time, open, high, low, close (volume optional). A candle already stored with the same symbol, timeframe and open time is replaced by the one in the file (never a second one; source &quot;CSV upload&quot;).</p>
      <div className="history-filters m1-filters">
        <fieldset className="time-filter"><legend>Symbol of the file · selected: <b>{upSym}</b></legend><div className="time-filter-buttons">
          {SYMBOLS.map((x) => <button key={x} type="button" className={upSym === x ? "active" : ""} aria-pressed={upSym === x} onClick={() => setUpSym(x)}>{upSym === x ? "✓ " : ""}{x}</button>)}
          <span className="tv-dates"><label>Other <input value={upSym} onChange={(e) => setUpSym(e.target.value.toUpperCase().trim())} aria-label="Upload symbol" size={10} /></label></span>
        </div></fieldset>
        <fieldset className="time-filter"><legend>File</legend><div className="time-filter-buttons">
          <span className="tv-dates"><label>CSV file <input type="file" accept=".csv,.txt,text/csv" onChange={(e) => { const f = e.target.files?.[0]; setUpMsg(""); if (!f) { setUpText(""); setUpName(""); return; } setUpName(f.name); f.text().then(setUpText); }} /></label></span>
          <span className="tv-dates"><label>Times without a zone are <select value={upZone} onChange={(e) => setUpZone(Number(e.target.value))}>
            <option value={0}>UTC</option><option value={MT5_ZONE}>MT5 server time (New York + 7 h: UTC+3 summer / UTC+2 winter)</option><option value={300}>Pakistan (UTC+5)</option><option value={120}>UTC+2 (fixed)</option><option value={180}>UTC+3 (fixed)</option><option value={-300}>New York winter (UTC-5)</option><option value={-240}>New York summer (UTC-4)</option>
          </select></label></span>
        </div></fieldset>
        <fieldset className="time-filter"><legend>Timeframe of the file · selected: <b>{upTfUsed}</b>{!upTf && parsed?.rows.length ? " (found in the file)" : ""}</legend><div className="time-filter-buttons">
          <button type="button" className={!upTf ? "active" : ""} aria-pressed={!upTf} onClick={() => setUpTf("")}>{!upTf ? "✓ " : ""}As in the file{parsed?.rows.length ? ` (${fileTf})` : ""}</button>
          {TFS.map((x) => <button key={x} type="button" className={upTf === x ? "active" : ""} aria-pressed={upTf === x} onClick={() => setUpTf(x)}>{upTf === x ? "✓ " : ""}{x}</button>)}
          <span className="tv-dates">M1 files go to the 1-minute candles; H1, D1 and the other timeframes are kept apart and shown when that timeframe is picked.</span>
        </div></fieldset>
        <fieldset className="time-filter"><legend>Upload</legend><div className="time-filter-buttons">
          <span className="tv-dates"><label>Upload key <input type="password" autoComplete="off" value={upToken} onChange={(e) => setUpToken(e.target.value.trim())} aria-label="Upload key" size={16} placeholder="M1 Feed token" /></label></span>
          <button type="button" className="tv-export" onClick={upload} disabled={upBusy || !parsed?.rows.length}>{upBusy ? "Uploading…" : `Upload ${parsed?.rows.length ? `${parsed.rows.length.toLocaleString()} ${upTfUsed} candles` : ""}`}</button>
        </div></fieldset>
      </div>
      {parsed && <p className="notice">{parsed.error || `${upName}: ${parsed.rows.length.toLocaleString()} candles, ${utcText(parsed.rows[0][0] * 1000)} – ${utcText(parsed.rows[parsed.rows.length - 1][0] * 1000)} UTC (first ${pktText(parsed.rows[0][0] * 1000)} PKT, open ${parsed.rows[0][1]}, close ${parsed.rows[0][4]})${parsed.skipped ? ` · ${parsed.skipped} lines skipped (no whole-minute time or prices)` : ""}. Check the first time and price before you upload.`}</p>}
      {parsed && !parsed.error && parsed.mt5 && upZone !== MT5_ZONE && <p className="notice">This looks like an MT5 export: its times are the broker server time. Pick &quot;MT5 server time&quot; above unless you know the file is in another zone.</p>}
      {parsed && parsed.future > 0 && <p className="notice">{parsed.future.toLocaleString()} candles of this file would be in the future: the time zone is wrong. Pick the right zone before you upload.</p>}
      {upMsg && <p className="notice">{upMsg}</p>}
      <div className="history-filters"><fieldset className="time-filter"><legend>Take back a wrong upload</legend><div className="time-filter-buttons">
        <button type="button" disabled={upBusy} onClick={removeUpload}>Delete the uploaded {upTfUsed} candles of {upSym}</button>
        <span className="tv-dates">Only candles with source &quot;CSV upload&quot; are deleted; TradingView and the other back-fills stay. Needs the upload key.</span>
      </div></fieldset>
</div>
    </section>

    <section className="table-card" aria-label="Export and delete">
      <div className="table-title"><h2>Export · delete</h2></div>
      <p className="subhead">Pick the symbol, ONE timeframe and the UTC days: Export CSV keeps a copy, Delete shows the number of candles and asks before anything is deleted. Empty From = from the first candle; empty To = to the last candle. Other timeframes of the symbol are never touched. Needs the upload key (above).</p>
      <div className="ds-row">
        <label>Symbol <select value={delSym} onChange={(e) => setDelSym(e.target.value)} aria-label="Delete symbol">{symbols.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Timeframe <select value={delTf} onChange={(e) => setDelTf(e.target.value as Tf)} aria-label="Delete timeframe">{TFS.map((x) => <option key={x} value={x}>{x}{x === "M1" ? " (1-minute candles)" : " (as uploaded)"}</option>)}</select></label>
        <label>From (UTC day) <input type="date" value={delFrom} onChange={(e) => setDelFrom(e.target.value)} aria-label="Delete from" /></label>
        <label>To (UTC day, included) <input type="date" value={delTo} onChange={(e) => setDelTo(e.target.value)} aria-label="Delete to" /></label>
        <label>Source <select value={delSrc} onChange={(e) => setDelSrc(e.target.value)} aria-label="Delete source">
          <option value="all">Every source</option>{Object.entries(SOURCE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      </div>
      <div className="ds-row ds-list">
        {delOk ? <a className="tv-export" href={exportSel()} download>Export CSV</a> : <span className="ds-dim">the last day is before the first</span>}
        <button type="button" className="ds-del" disabled={upBusy || !delOk || delN === 0} onClick={removeRange}>Delete shown ({delN == null ? "…" : `${delEst ? "≈ " : ""}${delN.toLocaleString()}`})</button>
        <span className="ds-dim">{delN == null ? "counting…" : `${delEst ? "about " : ""}${delN.toLocaleString()} ${delTf} candles${delEst ? " (too many to count here; the exact number is shown before deleting)" : ""}`} of {delSym}, {delFrom || "first candle"} → {delTo || "last candle"} UTC{delTf !== "M1" ? ` (the ${delTf} candles as uploaded; the ${delTf} view built from the 1-minute candles is not touched)` : ""}</span>
      </div>
      {delMsg && <p className="ds-info">{delMsg}</p>}
    </section>

    <RebuiltRows />
  </main>;
}
