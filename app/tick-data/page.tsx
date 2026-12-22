"use client";

import { useEffect, useRef, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import "../data-series/data-series.css";
import { TICK_COLS } from "./cols";

// Tick Data (Kaiser 22 Dec): one row per minute (UTC) that sums up the ticks of that minute, for every symbol, in its own table
// (tick_summary), apart from the M1 / H1 / D1 candles. The symbol is named at import (e.g. XAUUSD_DUKA = gold from Dukascopy), so it
// never mixes with the candles of the other brokers. Import (a minute already stored is replaced, never doubled), export as CSV,
// delete a symbol or a date range of it, and what is stored (first and last minute, rows, source). The connector reads the same
// table (tick_summary tool).

type Listed = { symbol: string; rows: number; first_m: string; last_m: string; source: string; loaded_at: string };
type Row = Record<(typeof TICK_COLS)[number], string | number | null>;
const BATCH = 5000;
const utc = (s: string) => (s ? new Date(s).toISOString().replace("T", " ").slice(0, 16) : "");
const addDay = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

// the lines of a file, read piece by piece (a 100 MB file is never held whole)
async function* linesOf(file: File) {
  const rd = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    buf += value;
    const parts = buf.split("\n"); buf = parts.pop() ?? "";
    for (const p of parts) yield p.replace(/\r$/, "");
  }
  if (buf.trim()) yield buf.replace(/\r$/, "");
}

export default function TickDataPage() {
  const [token, setToken] = useState(""), [busy, setBusy] = useState(false);
  const [list, setList] = useState<Listed[]>([]), [listErr, setListErr] = useState(""), [tick, setTick] = useState(0);
  // import
  const [file, setFile] = useState<File | null>(null), [head, setHead] = useState<string[]>([]), [sample, setSample] = useState<string[][]>([]);
  const [symbol, setSymbol] = useState("XAUUSD_DUKA"), [source, setSource] = useState("Dukascopy"), [msg, setMsg] = useState("");
  const stopRef = useRef(false);
  // export / delete / view
  const [sym, setSym] = useState(""), [dFrom, setDFrom] = useState(""), [dTo, setDTo] = useState(""), [toolMsg, setToolMsg] = useState("");
  const [viewDay, setViewDay] = useState(""), [rows, setRows] = useState<Row[]>([]), [viewMsg, setViewMsg] = useState("");

  const headOk = head.length === TICK_COLS.length && head.every((h, j) => h.trim().toLowerCase() === TICK_COLS[j]);
  const known = list.find((x) => x.symbol === symbol.toUpperCase());

  useEffect(() => {
    let stop = false;
    supabase.from("tick_summary_list").select("*").order("symbol").then(({ data, error }) => {
      if (stop) return;
      if (error) { setListErr(/tick_summary/.test(error.message) ? "The tick_summary table is not created yet." : error.message); setList([]); return; }
      setListErr(""); const L = (data ?? []) as Listed[]; setList(L);
      setSym((s) => s || L[0]?.symbol || "");
    });
    return () => { stop = true; };
  }, [tick]);

  // a file picked: its first lines, to check the columns
  async function pickFile(f: File | null) {
    setFile(f); setMsg(""); setHead([]); setSample([]);
    if (!f) return;
    const L: string[][] = [];
    for await (const l of linesOf(f)) { if (l.trim()) L.push(l.split(",")); if (L.length > 6) break; }
    setHead(L[0] ?? []); setSample(L.slice(1));
    const m = f.name.match(/([A-Za-z0-9]+_[A-Za-z0-9]+)_M1_summary/);   // e.g. XAUUSD_DUKA_M1_summary_....csv
    if (m) setSymbol(m[1].toUpperCase());
  }

  async function doImport() {
    if (!file || !headOk) return;
    if (!token) { setMsg("Enter the upload key (the M1 Feed token)."); return; }
    const S = symbol.toUpperCase();
    if (!/^[A-Z0-9_]{1,32}$/.test(S)) { setMsg("Symbol: letters, digits and _ only (e.g. XAUUSD_DUKA)."); return; }
    setBusy(true); stopRef.current = false;
    let sent = 0, batch: string[][] = [], first = true, read = 0;
    const t0 = Date.now();
    const send = async () => {
      const res = await fetch("/api/tick-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, symbol: S, source, rows: batch }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      sent += j.stored ?? 0; batch = [];
      const pct = Math.min(99, Math.round((read / file.size) * 100)), s = (Date.now() - t0) / 1000;
      setMsg(`Importing ${S}… ${sent.toLocaleString()} rows stored · ${pct}% of the file · ${Math.round(s)} s`);
    };
    try {
      for await (const l of linesOf(file)) {
        read += l.length + 1;
        if (first) { first = false; continue; }   // the header
        if (!l.trim()) continue;
        batch.push(l.split(","));
        if (batch.length >= BATCH) { await send(); if (stopRef.current) throw new Error("stopped by you"); }
      }
      if (batch.length) await send();
      setMsg(`Done: ${sent.toLocaleString()} rows of ${S} stored in ${Math.round((Date.now() - t0) / 1000)} s (a minute already stored was replaced, not doubled).`);
    } catch (e) { setMsg(`Stopped after ${sent.toLocaleString()} rows: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(false); setTick((n) => n + 1); }
  }

  async function doDelete(sym: string, whole: boolean) {
    if (!sym) return;
    if (!token) { setToolMsg("Enter the upload key (at the top of the page) first."); return; }
    const from = whole ? undefined : dFrom || undefined, to = whole ? undefined : dTo ? addDay(dTo) : undefined;
    const what = whole || (!from && !to) ? `EVERY row of ${sym}` : `the rows of ${sym} from ${from ?? "the first minute"} to ${dTo || "the last minute"} (UTC days, both included)`;
    if (!window.confirm(`Delete ${what}?`)) return;
    setBusy(true); setToolMsg("");
    try {
      const res = await fetch("/api/tick-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, delete: { symbol: sym, from, to } }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setToolMsg(`${sym}: ${(j.deleted ?? 0).toLocaleString()} rows deleted.`); setTick((n) => n + 1);
    } catch (e) { setToolMsg(`Not deleted: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  const exportUrl = (s: string, from?: string, to?: string) => `/api/tick-data?symbol=${encodeURIComponent(s)}${from ? `&from=${from}` : ""}${to ? `&to=${addDay(to)}` : ""}`;

  // the rows of one UTC day of a symbol
  useEffect(() => {
    if (!sym || !viewDay) { setRows([]); return; }
    let stop = false; setViewMsg("loading…");
    (async () => {
      const out: Row[] = [];
      for (let off = 0; off < 1440; off += 1000) {
        const { data, error } = await supabase.from("tick_summary").select(TICK_COLS.join(",")).eq("symbol", sym).gte("m", `${viewDay}T00:00:00Z`).lt("m", `${addDay(viewDay)}T00:00:00Z`).order("m").range(off, off + 999);
        if (stop) return;
        if (error) { setViewMsg(error.message); return; }
        out.push(...((data ?? []) as unknown as Row[]));
        if (!data || data.length < 1000) break;
      }
      setRows(out); setViewMsg(`${out.length.toLocaleString()} minutes`);
    })();
    return () => { stop = true; };
  }, [sym, viewDay, tick]);

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">DATA · TICKS BY THE MINUTE</p><h1>Tick <span>Data</span></h1>
      <p className="subhead">One row per minute (UTC) that sums up the ticks of that minute, in its own table, apart from the M1 / H1 / D1 candles. open-close = bid prices; mid_* = (bid + ask) / 2, the main price; ticks = ticks in the minute, up / down / unchanged = ticks where the mid was higher / lower / the same as the tick before; spread_avg / spread_max = ask - bid; vol_sum = the tick file&apos;s Volume summed; max_gap_s = the longest pause between two ticks (seconds). Each symbol keeps the name given at import (e.g. XAUUSD_DUKA = gold from Dukascopy), so it never mixes with another broker&apos;s candles.</p></div></section>

    <section className="table-card" aria-label="Stored symbols">
      <div className="table-title"><h2>What is stored ({list.length} symbol{list.length === 1 ? "" : "s"})</h2></div>
      {listErr && <p className="ds-info ds-warn">{listErr}</p>}
      <div className="table-wrap ds-list"><table className="entries-table">
        <thead><tr><th>Symbol</th><th>First minute (UTC)</th><th>Last minute (UTC)</th><th>Rows</th><th>Source</th><th>Last import (UTC)</th><th></th></tr></thead>
        <tbody>{list.map((x) => <tr key={x.symbol} className={sym === x.symbol ? "active" : ""}>
          <td><button type="button" className={sym === x.symbol ? "active" : ""} onClick={() => setSym(x.symbol)}>{sym === x.symbol ? "✓ " : ""}{x.symbol}</button></td>
          <td>{utc(x.first_m)}</td><td>{utc(x.last_m)}</td><td>{x.rows.toLocaleString()}</td><td>{x.source}</td><td>{utc(x.loaded_at)}</td>
          <td><a className="tv-export" href={exportUrl(x.symbol)} download>Export all</a> <button type="button" disabled={busy} onClick={() => { setSym(x.symbol); doDelete(x.symbol, true); }} title="Needs the upload key">Delete all</button></td></tr>)}
          {!list.length && !listErr && <tr><td colSpan={7} className="empty">Nothing stored yet.</td></tr>}</tbody>
      </table></div>
    </section>

    <section className="table-card" aria-label="Import">
      <div className="table-title"><h2>Import (add rows)</h2></div>
      <div className="ds-row">
        <label>Upload key <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value.trim())} aria-label="Upload key" size={16} placeholder="M1 Feed token" /></label>
        <span className="ds-dim">needed to import and to delete</span>
      </div>
      <div className="ds-row">
        <label>CSV file <input type="file" accept=".csv,text/csv" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} /></label>
        {file && <span>{file.name} · {(file.size / 1e6).toFixed(1)} MB</span>}
      </div>
      <div className="ds-row">
        <label>Symbol <input value={symbol} size={16} onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))} aria-label="Symbol" /></label>
        <label>Source <input value={source} size={14} onChange={(e) => setSource(e.target.value)} aria-label="Source" /></label>
        <span className="ds-dim">{known ? `${known.symbol} is stored (${known.rows.toLocaleString()} rows): the same minutes are replaced, new minutes added` : "a new symbol"}</span>
      </div>
      {head.length > 0 && <>
        <p className={`ds-info${headOk ? "" : " ds-warn"}`}>{headOk ? "The columns match: " : "The columns must be exactly: "}{TICK_COLS.join(", ")}{headOk ? "" : ` · the file has: ${head.join(", ")}`}</p>
        <div className="table-wrap"><table className="entries-table"><thead><tr>{head.map((h, j) => <th key={j}>{h}</th>)}</tr></thead>
          <tbody>{sample.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody></table></div>
        <div className="ds-row">
          <button type="button" className="ds-go" onClick={doImport} disabled={busy || !headOk}>{busy ? "Working…" : `Import into ${symbol || "…"}`}</button>
          {busy && <button type="button" onClick={() => { stopRef.current = true; }}>Stop</button>}
        </div>
      </>}
      {msg && <p className="ds-info">{msg}</p>}
    </section>

    <section className="table-card" aria-label="Export, delete and view">
      <div className="table-title"><h2>Export · delete · view</h2></div>
      <div className="ds-row">
        <label>Symbol <select value={sym} onChange={(e) => setSym(e.target.value)}>{list.map((x) => <option key={x.symbol} value={x.symbol}>{x.symbol}</option>)}</select></label>
        <label>From (UTC day) <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} /></label>
        <label>To (UTC day, included) <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} /></label>
      </div>
      <div className="ds-row">
        {sym ? <a className="tv-export ds-go" href={exportUrl(sym, dFrom || undefined, dTo || undefined)} download>Export CSV{dFrom || dTo ? " (these days)" : " (all)"}</a> : null}
        <button type="button" className="ds-del" disabled={busy || !sym || (!dFrom && !dTo)} onClick={() => doDelete(sym, false)}>Delete these days</button>
        <span className="ds-dim">empty From = from the first minute; empty To = to the last minute</span>
      </div>
      {toolMsg && <p className="ds-info">{toolMsg}</p>}
      <div className="ds-row">
        <label>View one UTC day <input type="date" value={viewDay} onChange={(e) => setViewDay(e.target.value)} /></label>
        {viewDay && <span className="ds-dim">{viewMsg}</span>}
      </div>
      {rows.length > 0 && <div className="table-wrap"><table className="entries-table">
        <thead><tr>{TICK_COLS.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={String(r.m)}>{TICK_COLS.map((c) => <td key={c}>{c === "m" ? utc(String(r.m)) : r[c] ?? ""}</td>)}</tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
