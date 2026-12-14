"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// Raw 1-minute candles (m1_candles), sent live (every minute) by the TradingView "M1 Feed" script (alert -> /api/m1-feed).
// Pick Pakistan days, see the candles, download them as CSV.

type Candle = { t: string; o: number; h: number; l: number; c: number; v: number | null };

const PKT = 5 * 3600000;
const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;
const addDays = (ymd: string, d: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const pktText = (ms: number) => new Date(ms + PKT).toISOString().replace("T", " ").slice(0, 16);
const utcText = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);
// minutes since midnight in New York (daylight saving handled by the browser)
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const nyMin = (ms: number) => { const [h, m] = NY.format(ms).split(":").map(Number); return h * 60 + m; };
// the symbols the M1 Feed alerts send (TradingView chart names): these always, plus every symbol found in m1_candles
const SYMBOLS = ["XAUUSD", "EURUSD", "BTCUSD", "USOIL", "VIX", "US10Y"];
const MAX_DAYS = 31;
const PAGE = 120;

export default function M1DataPage() {
  const [symbol, setSymbol] = useState("XAUUSD");
  const [symbols, setSymbols] = useState<string[]>(SYMBOLS);
  const [dFrom, setDFrom] = useState(pktToday());
  const [dTo, setDTo] = useState(pktToday());
  const [rows, setRows] = useState<Candle[]>([]);
  const [latest, setLatest] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  // live: when the days include today the candles are read again every minute
  const [tick, setTick] = useState(0);
  const lastKey = useRef("");
  const live = dTo >= pktToday();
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

  const quick = (back: number, len: number) => { const end = addDays(pktToday(), -back); setDTo(end); setDFrom(addDays(end, -(len - 1))); };

  useEffect(() => {
    let stop = false;
    (async () => {
      const key = `${symbol}|${dFrom}|${dTo}`;
      // a new symbol / days: full reload (page 1); the minute refresh keeps the page you are on
      if (key !== lastKey.current) { lastKey.current = key; setLoading(true); setPage(0); }
      setError("");
      const from = pktDayStart(dFrom), to = pktDayStart(dTo) + 86400000;
      if (!(to > from) || to - from > MAX_DAYS * 86400000) { setRows([]); setError(`Pick up to ${MAX_DAYS} days.`); setLoading(false); return; }
      const out: Candle[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await supabase.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", symbol)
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
  }, [symbol, dFrom, dTo, tick]);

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
    const lines = ["time_utc,time_pkt,open,high,low,close,volume"];
    for (const r of rows) { const ms = Date.parse(r.t); lines.push(`${utcText(ms)},${pktText(ms)},${r.o},${r.h},${r.l},${r.c},${r.v ?? ""}`); }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `${symbol}-M1-${dFrom}${dTo !== dFrom ? `-to-${dTo}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const shown = [...rows].reverse().slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const ageMin = latest ? Math.round((Date.now() - Date.parse(latest)) / 60000) : null;

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">RAW DATA · TRADINGVIEW</p><h1>M1 <span>Data</span></h1>
      <p className="subhead">Raw 1-minute candles from TradingView (the same feed the four Golden scripts use), sent live by the M1 Feed alert (each candle the minute it closes). Times in Pakistan time (PKT) and UTC; each candle is listed at its open time. Gold and oil have no candles in their daily break 17:00-18:00 New York (03:00 to about 04:04 PKT), forex and gold none at the weekend, VIX and US10Y only in their market hours; those are not counted as gaps. Bitcoin trades all week.</p></div></section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Symbol</legend><div className="time-filter-buttons">
        {symbols.map((x) => <button key={x} type="button" className={symbol === x ? "active" : ""} aria-pressed={symbol === x} onClick={() => setSymbol(x)}>{x}</button>)}
        <span className="tv-dates"><label>Other <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase().trim())} aria-label="Symbol" size={10} /></label></span>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Days (Pakistan time)</legend><div className="time-filter-buttons">
        <button type="button" onClick={() => quick(0, 1)}>Today</button>
        <button type="button" onClick={() => quick(1, 1)}>Yesterday</button>
        <button type="button" onClick={() => quick(0, 7)}>7 days</button>
        <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>
      </div></fieldset>
    </section>

    <section className="stats" aria-label="Summary">
      <article><span>Candles</span><strong>{loading ? "…" : rows.length.toLocaleString()}</strong><span>{rows.length ? `${pktText(Date.parse(rows[0].t))} – ${pktText(Date.parse(rows[rows.length - 1].t))} PKT` : "none in these days"}</span></article>
      <article><span>Last candle stored</span><strong>{latest ? pktText(Date.parse(latest)).slice(11) : "—"}</strong><span>{latest ? `${pktText(Date.parse(latest)).slice(0, 10)} PKT${ageMin !== null ? ` · ${ageMin < 120 ? `${ageMin} min ago` : `${Math.round(ageMin / 60)} h ago`}` : ""}` : "nothing yet"}{live ? " · page updates every minute" : ""}</span></article>
      <article><span>Missing minutes</span><strong>{loading ? "…" : gaps.reduce((s, g) => s + g.mins, 0)}</strong><span>{gaps.length ? `${gaps.length} gaps inside trading hours` : "no gaps"}</span></article>
    </section>

    {error && <p className="notice">{error}</p>}
    {gaps.length > 0 && <p className="notice">Gaps (no candle from TradingView, often a quiet minute): {gaps.slice(0, 12).map((g) => `${pktText(g.from)} PKT +${g.mins}m`).join(" · ")}{gaps.length > 12 ? ` … (${gaps.length - 12} more)` : ""}</p>}

    <section className="table-card">
      <div className="table-title"><h2>{symbol} M1 · {dFrom}{dTo !== dFrom ? ` – ${dTo}` : ""}</h2>
        <div className="tv-title-right"><button type="button" className="tv-export" onClick={downloadCsv} disabled={!rows.length}>Download CSV</button></div></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Time (PKT)</th><th>Time (UTC)</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th></tr></thead>
        <tbody>
          {shown.map((r) => { const ms = Date.parse(r.t); return <tr key={r.t}><td>{pktText(ms)}</td><td>{utcText(ms)}</td><td>{r.o}</td><td>{r.h}</td><td>{r.l}</td><td className={r.c >= r.o ? "positive" : "negative"}>{r.c}</td><td>{r.v ?? ""}</td></tr>; })}
          {!shown.length && <tr><td colSpan={7} className="empty">{loading ? "Loading…" : "No candles in these days yet."}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <div className="pagination">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
        <span>Page {page + 1} of {pages} (newest first)</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Older</button>
      </div>}
    </section>
  </main>;
}
