"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { joinCandles, TFS, type Tf } from "./candles";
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
  // Kaiser 18 Dec: more markets
  USDJPY: "", USDCNH: "Chinese yuan", GBPUSD: "", GER40: "Germany 40 (DAX)", JPN225: "Japan 225 (Nikkei)", HK50: "Hong Kong 50 (Hang Seng)", CHINA50: "China 50",
};
const SYMBOLS = Object.keys(SYMBOL_NAMES);
const SOURCE_NAMES: Record<string, string> = { tv: "TradingView", "oanda-export": "OANDA export", "kaiser-file": "Kaiser file", dukascopy: "Dukascopy", "csv-upload": "CSV upload", yahoo: "Yahoo Finance", "vix-rebuilt": "VIX rebuilt" };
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
const MAX_DAYS = 31;
const PAGE = 120;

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
  // Kaiser 18 Dec (E2): the candles in a higher timeframe (the 1-minute candles joined; see candles.ts)
  const [tf, setTf] = useState<Tf>("M1");
  const view = useMemo(() => joinCandles(rows, tf).map((x, i) => ({ ...x, source: tf === "M1" ? rows[i].source : null })), [rows, tf]);
  // CSV import
  const [upSym, setUpSym] = useState("XAUUSD");
  const [upZone, setUpZone] = useState(0);   // minutes east of UTC for times without their own zone
  const [upText, setUpText] = useState("");
  const [upName, setUpName] = useState("");
  const [upToken, setUpToken] = useState("");
  const [upMsg, setUpMsg] = useState("");
  const [upBusy, setUpBusy] = useState(false);
  const parsed = useMemo(() => (upText ? parseCsv(upText, upZone) : null), [upText, upZone]);
  // live: when the days include today the candles are read again every minute
  const [tick, setTick] = useState(0);
  const lastKey = useRef("");
  const live = !allTime && dTo >= pktToday();
  useEffect(() => { if (!live) return; const id = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(id); }, [live]);

  // every symbol stored: walk the (symbol, t) key one symbol at a time (one small query per symbol)
  useEffect(() => {
    let stop = false;
    (async () => {
      const found: string[] = [];
      for (let last = ""; found.length < 50; ) {
        let q = supabase.from("m1_candles").select("symbol").order("symbol").limit(1);
        if (last) q = q.gt("symbol", last);
        const { data, error } = await q;
        if (stop || error || !data?.length) break;
        last = (data[0] as { symbol: string }).symbol;
        found.push(last);
      }
      if (!stop) setSymbols([...SYMBOLS, ...found.filter((x) => !SYMBOLS.includes(x)).sort()]);
    })();
    return () => { stop = true; };
  }, []);

  const quick = (back: number, len: number) => { const end = addDays(pktToday(), -back); setAllTime(false); setDTo(end); setDFrom(addDays(end, -(len - 1))); };

  useEffect(() => {
    let stop = false;
    (async () => {
      const key = allTime ? `${symbol}|all` : `${symbol}|${dFrom}|${dTo}`;
      // a new symbol / days: full reload (page 1); the minute refresh keeps the page you are on
      if (key !== lastKey.current) { lastKey.current = key; setLoading(true); setPage(0); }
      setError("");
      if (allTime) {
        // count first, then read 1,000 candles a call, 6 calls at a time
        const { count, error: ce } = await supabase.from("m1_candles").select("t", { count: "exact", head: true }).eq("symbol", symbol);
        if (stop) return;
        if (ce) { setError(ce.message); setLoading(false); return; }
        const total = count ?? 0, parts: Candle[][] = [];
        let done = 0;
        for (let i = 0; i < total; i += 6000) {
          const batch = await Promise.all([0, 1, 2, 3, 4, 5].map((k) => i + k * 1000).filter((f) => f < total).map((f) =>
            supabase.from("m1_candles").select("t,o,h,l,c,v,source").eq("symbol", symbol).order("t").range(f, f + 999)));
          if (stop) return;
          const bad = batch.find((b) => b.error);
          if (bad?.error) { setError(bad.error.message); break; }
          for (const b of batch) { parts.push((b.data ?? []) as Candle[]); done += b.data?.length ?? 0; }
          setProgress(`${done.toLocaleString()} / ${total.toLocaleString()}`);
        }
        const out = parts.flat();
        setProgress("");
        setLatest(out.length ? out[out.length - 1].t : null);
        setRows(out);
        setLoading(false);
        return;
      }
      const from = pktDayStart(dFrom), to = pktDayStart(dTo) + 86400000;
      if (!(to > from) || to - from > MAX_DAYS * 86400000) { setRows([]); setError(`Pick up to ${MAX_DAYS} days, or All time.`); setLoading(false); return; }
      const out: Candle[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await supabase.from("m1_candles").select("t,o,h,l,c,v,source").eq("symbol", symbol)
          .gte("t", new Date(from).toISOString()).lt("t", new Date(to).toISOString()).order("t").range(i, i + 999);
        if (stop) return;
        if (error) { setError(error.message); break; }
        out.push(...((data ?? []) as Candle[]));
        if (!data || data.length < 1000) break;
      }
      const { data: last } = await supabase.from("m1_candles").select("t").eq("symbol", symbol).order("t", { ascending: false }).limit(1);
      if (stop) return;
      setLatest(last?.[0]?.t ?? null);
      setRows(out);
      setLoading(false);
    })();
    return () => { stop = true; };
  }, [symbol, dFrom, dTo, tick, allTime]);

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

  function downloadCsv() {
    const lines = ["time_utc,time_pkt,open,high,low,close,volume,source"];
    if (tf !== "M1") lines[0] = "time_utc,time_pkt,open,high,low,close,volume,m1_candles";
    for (const r of view) { const ms = Date.parse(r.t); lines.push(`${utcText(ms)},${pktText(ms)},${r.o},${r.h},${r.l},${r.c},${r.v ?? ""},${tf === "M1" ? SOURCE_NAMES[r.source ?? "tv"] ?? r.source : r.n}`); }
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
        const res = await fetch("/api/m1-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: upToken, symbol: sym, source: "csv-upload", c }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) { setUpMsg(`Stopped at candle ${i + 1}: ${res.status === 401 ? "wrong upload key" : j.error ?? res.status}. ${stored.toLocaleString()} candles sent before.`); return; }
        stored += j.stored ?? 0;
        setUpMsg(`Sending… ${Math.min(i + UPLOAD_BATCH, parsed.rows.length).toLocaleString()} / ${parsed.rows.length.toLocaleString()}`);
      }
      setUpMsg(`Done: ${stored.toLocaleString()} candles of ${sym} sent (minutes already stored are kept as they were).`);
      setSymbol(sym); setTick((n) => n + 1);
    } catch (e) { setUpMsg(`Upload failed: ${String(e)}. ${stored.toLocaleString()} candles sent before.`); } finally { setUpBusy(false); }
  }

  async function removeUpload() {
    const sym = upSym.toUpperCase().trim();
    if (!upToken) { setUpMsg("Enter the upload key (the M1 Feed token) first."); return; }
    if (!window.confirm(`Delete every candle of ${sym} with source "CSV upload"? TradingView candles stay.`)) return;
    setUpBusy(true);
    try {
      const res = await fetch("/api/m1-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: upToken, symbol: sym, delete: "csv-upload" }) });
      const j = await res.json().catch(() => ({}));
      setUpMsg(res.ok && j.ok ? `Deleted ${Number(j.deleted ?? 0).toLocaleString()} uploaded candles of ${sym}.` : `Not deleted: ${res.status === 401 ? "wrong upload key" : j.error ?? res.status}`);
      setTick((n) => n + 1);
    } catch (e) { setUpMsg(`Not deleted: ${String(e)}`); } finally { setUpBusy(false); }
  }

  const shown = [...view].reverse().slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(view.length / PAGE));
  const ageMin = latest ? Math.round((Date.now() - Date.parse(latest)) / 60000) : null;

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">RAW DATA · TRADINGVIEW</p><h1>M1 <span>Data</span></h1>
      <p className="subhead">Raw 1-minute candles from TradingView (the same feed the four Golden scripts use), sent live by the M1 Feed alert (each candle the minute it closes). Older history from 1 Sep 2026 is loaded from Dukascopy, Yahoo Finance, OANDA exports or uploaded CSV files (the Source column says which); a loaded file never replaces a minute already stored. VIX: real 1-minute cash VIX only from about 17 Nov (Yahoo Finance, the same prices as TradingView); before that the minutes are “VIX rebuilt”: the minute moves of the Dukascopy VIX CFD set to the level of the real cash VIX every 5 minutes (from 19 Oct) or every hour (1 Sep to 19 Oct), so they are close but not exact (typical difference about 0.02 with 5-minute levels, about 0.12 with hourly levels; real 1-minute bars are used wherever they exist). Times in Pakistan time (PKT) and UTC; each candle is listed at its open time. Gold and oil have no candles in their daily break 17:00-18:00 New York (03:00 to about 04:04 PKT), forex and gold none at the weekend, VIX and US10Y only in their market hours; those are not counted as gaps. Bitcoin trades all week.</p></div></section>

    <section className="history-filters m1-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Symbol · selected: <b>{symbol}{SYMBOL_NAMES[symbol] ? ` (${SYMBOL_NAMES[symbol]})` : ""}</b></legend><div className="time-filter-buttons">
        {symbols.map((x) => <button key={x} type="button" className={symbol === x ? "active" : ""} aria-pressed={symbol === x} onClick={() => setSymbol(x)} title={SYMBOL_NAMES[x] || x}>{symbol === x ? "✓ " : ""}{x}{SYMBOL_NAMES[x] ? ` · ${SYMBOL_NAMES[x]}` : ""}</button>)}
        <span className="tv-dates"><label>Other <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase().trim())} aria-label="Symbol" size={10} /></label></span>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Days (Pakistan time) · selected: <b>{allTime ? "All time" : dFrom === dTo ? dFrom : `${dFrom} – ${dTo}`}</b></legend><div className="time-filter-buttons">
        {([["Today", 0, 1], ["Yesterday", 1, 1], ["7 days", 0, 7]] as const).map(([label, back, len]) => {
          const on = !allTime && dTo === addDays(pktToday(), -back) && dFrom === addDays(dTo, -(len - 1));
          return <button key={label} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => quick(back, len)}>{on ? "✓ " : ""}{label}</button>;
        })}
        <button type="button" className={allTime ? "active" : ""} aria-pressed={allTime} onClick={() => { if (allTime) setTick((n) => n + 1); setAllTime(true); }} title="Every candle stored for this symbol (click again to read it again)">{allTime ? "✓ " : ""}All time</button>
        <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => { setAllTime(false); setDFrom(e.target.value); }} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => { setAllTime(false); setDTo(e.target.value); }} /></label></span>
      </div></fieldset>
    </section>

    <section className="stats" aria-label="Summary">
      <article><span>Candles</span><strong>{loading ? (progress || "…") : rows.length.toLocaleString()}</strong><span>{rows.length ? `${pktText(Date.parse(rows[0].t))} – ${pktText(Date.parse(rows[rows.length - 1].t))} PKT` : "none in these days"}</span></article>
      <article><span>Last candle stored</span><strong>{latest ? pktText(Date.parse(latest)).slice(11) : "—"}</strong><span>{latest ? `${pktText(Date.parse(latest)).slice(0, 10)} PKT${ageMin !== null ? ` · ${ageMin < 120 ? `${ageMin} min ago` : `${Math.round(ageMin / 60)} h ago`}` : ""}` : "nothing yet"}{live ? " · page updates every minute" : ""}</span></article>
      <article><span>Missing minutes</span><strong>{loading ? "…" : gaps.reduce((s, g) => s + g.mins, 0)}</strong><span>{gaps.length ? `${gaps.length} gaps inside trading hours` : "no gaps"}</span></article>
    </section>

    {error && <p className="notice">{error}</p>}
    {gaps.length > 0 && <p className="notice">Gaps (no candle from TradingView, often a quiet minute): {gaps.slice(0, 12).map((g) => `${pktText(g.from)} PKT +${g.mins}m`).join(" · ")}{gaps.length > 12 ? ` … (${gaps.length - 12} more)` : ""}</p>}

    <section className="table-card">
      <div className="table-title"><h2>{symbol} {tf} · {allTime ? "all time" : `${dFrom}${dTo !== dFrom ? ` – ${dTo}` : ""}`}</h2>
        <div className="tv-title-right"><span className="gm-seg gm-seg-s" role="group" aria-label="Timeframe">{TFS.map((x) => <button key={x} type="button" className={tf === x ? "active" : ""} aria-pressed={tf === x} onClick={() => { setTf(x); setPage(0); }} title={x === "H4" ? "4 hours from 17:00 New York" : x === "D1" ? "trading day, 17:00 to 17:00 New York" : "on the UTC clock"}>{x}</button>)}</span> <button type="button" className="tv-export" onClick={downloadCsv} disabled={!rows.length}>Download CSV</button></div></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Time (PKT)</th><th>Time (UTC)</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>{tf === "M1" ? "Source" : "M1 candles"}</th></tr></thead>
        <tbody>
          {shown.map((r) => { const ms = Date.parse(r.t); return <tr key={r.t}><td>{pktText(ms)}</td><td>{utcText(ms)}</td><td>{r.o}</td><td>{r.h}</td><td>{r.l}</td><td className={r.c >= r.o ? "positive" : "negative"}>{r.c}</td><td>{r.v ?? ""}</td><td>{tf === "M1" ? SOURCE_NAMES[r.source ?? "tv"] ?? r.source : r.n}</td></tr>; })}
          {!shown.length && <tr><td colSpan={8} className="empty">{loading ? "Loading…" : "No candles in these days yet."}</td></tr>}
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
      <p className="subhead">Upload a 1-minute CSV file: this page&apos;s own CSV, a TradingView chart export, an MT5 export (&lt;DATE&gt; &lt;TIME&gt;) or any file with time, open, high, low, close (volume optional). Minutes already stored stay as they are; only missing minutes are added (source &quot;CSV upload&quot;).</p>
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
        <fieldset className="time-filter"><legend>Upload</legend><div className="time-filter-buttons">
          <span className="tv-dates"><label>Upload key <input type="password" autoComplete="off" value={upToken} onChange={(e) => setUpToken(e.target.value.trim())} aria-label="Upload key" size={16} placeholder="M1 Feed token" /></label></span>
          <button type="button" className="tv-export" onClick={upload} disabled={upBusy || !parsed?.rows.length}>{upBusy ? "Uploading…" : `Upload ${parsed?.rows.length ? parsed.rows.length.toLocaleString() + " candles" : ""}`}</button>
        </div></fieldset>
      </div>
      {parsed && <p className="notice">{parsed.error || `${upName}: ${parsed.rows.length.toLocaleString()} candles, ${utcText(parsed.rows[0][0] * 1000)} – ${utcText(parsed.rows[parsed.rows.length - 1][0] * 1000)} UTC (first ${pktText(parsed.rows[0][0] * 1000)} PKT, open ${parsed.rows[0][1]}, close ${parsed.rows[0][4]})${parsed.skipped ? ` · ${parsed.skipped} lines skipped (no whole-minute time or prices)` : ""}. Check the first time and price before you upload.`}</p>}
      {parsed && !parsed.error && parsed.mt5 && upZone !== MT5_ZONE && <p className="notice">This looks like an MT5 export: its times are the broker server time. Pick &quot;MT5 server time&quot; above unless you know the file is in another zone.</p>}
      {parsed && parsed.future > 0 && <p className="notice">{parsed.future.toLocaleString()} candles of this file would be in the future: the time zone is wrong. Pick the right zone before you upload.</p>}
      {upMsg && <p className="notice">{upMsg}</p>}
      <div className="history-filters"><fieldset className="time-filter"><legend>Take back a wrong upload</legend><div className="time-filter-buttons">
        <button type="button" disabled={upBusy} onClick={removeUpload}>Delete the uploaded candles of {upSym}</button>
        <span className="tv-dates">Only candles with source &quot;CSV upload&quot; are deleted; TradingView and the other back-fills stay. Needs the upload key.</span>
      </div></fieldset></div>
    </section>
  </main>;
}
