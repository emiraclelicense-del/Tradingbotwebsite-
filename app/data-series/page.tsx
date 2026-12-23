"use client";

import { useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import "./data-series.css";
import { convert, detect, KINDS, otherDefaults, parseCSV, RULES, toCSV, type Kind, type OtherOpts, type Rule, type SeriesRow } from "./convert";

// Data Series (Kaiser 21 Dec): every series that is not a price candle (yields, COT, reserves, ...) in ONE table with 6 columns:
// series_id, as_of, available_from_utc, value, unit, source. Upload a file of any source: it is converted here in the browser
// (its own converter per source, or "Other" with the columns picked by hand), checked, shown, then stored (/api/data-series).
// The stored series are listed below; the connector reads the same table (data_series tool).

type Listed = { series_id: string; rows: number; first_as_of: string; last_as_of: string; last_available_utc: string; unit: string; source: string; loaded_at: string };
const BATCH = 2000, VIEW = 1000;
const utc = (s: string) => (s ? new Date(s).toISOString().replace("T", " ").slice(0, 16) : "");
const download = (name: string, text: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

export default function DataSeriesPage() {
  const [text, setText] = useState(""), [fname, setFname] = useState("");
  const [kindPick, setKindPick] = useState<Kind | "">("");
  const [oo, setOo] = useState<OtherOpts | null>(null);
  const [token, setToken] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const [list, setList] = useState<Listed[]>([]), [listErr, setListErr] = useState(""), [tick, setTick] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set()), [listMsg, setListMsg] = useState("");
  // Kaiser 23 Dec: the delete may take a part of a series (as_of from / to, both included; empty = from the first / to the last row)
  const [delFrom, setDelFrom] = useState(""), [delTo, setDelTo] = useState(""), [prefix, setPrefix] = useState("");
  const [selN, setSelN] = useState<number | null>(null);   // the rows of the selected series in those as_of days (public read, no key)
  const selKey = [...sel].sort().join(",");
  useEffect(() => {
    setSelN(null);
    const ids = selKey ? selKey.split(",") : [];
    if (!ids.length || (delFrom && delTo && delTo < delFrom)) return;
    let stop = false;
    const id = setTimeout(async () => {
      let q = supabase.from("data_series").select("series_id", { count: "exact", head: true }).in("series_id", ids);
      if (delFrom) q = q.gte("as_of", delFrom);
      if (delTo) q = q.lte("as_of", delTo);
      const { count, error } = await q;
      if (!stop) setSelN(error ? null : count ?? 0);
    }, 400);
    return () => { stop = true; clearTimeout(id); };
  }, [selKey, delFrom, delTo, tick]);
  const [pick, setPick] = useState(""), [rows, setRows] = useState<SeriesRow[]>([]), [loading, setLoading] = useState(false);

  const table = useMemo(() => (text ? parseCSV(text) : []), [text]);
  const head = table[0] ?? [];
  const found: Kind | null = head.length ? detect(head) : null;
  const kind: Kind | null = kindPick || found;
  // a new file: the Other plan starts from its columns
  useEffect(() => { setOo(table.length ? otherDefaults(table[0], table.slice(1)) : null); }, [table]);
  const conv = useMemo(() => (text && kind ? convert(text, kind, kind === "other" && oo ? oo : undefined) : null), [text, kind, oo]);
  const per = useMemo(() => {
    const m = new Map<string, { n: number; first: SeriesRow; last: SeriesRow }>();
    for (const r of conv?.rows ?? []) { const x = m.get(r.series_id); if (!x) m.set(r.series_id, { n: 1, first: r, last: r }); else { x.n++; x.last = r; } }
    return [...m.entries()];
  }, [conv]);
  const known = new Set(list.map((x) => x.series_id));

  // the stored series
  useEffect(() => {
    let stop = false;
    supabase.from("data_series_list").select("*").order("series_id").then(({ data, error }) => {
      if (stop) return;
      if (error) { setListErr(/data_series/.test(error.message) ? "The data_series table is not created yet: run the Data series block of supabase-schema.sql in Supabase." : error.message); setList([]); return; }
      setListErr(""); setList((data ?? []) as Listed[]);
    });
    return () => { stop = true; };
  }, [tick]);
  useEffect(() => {
    if (!pick) { setRows([]); return; }
    let stop = false; setLoading(true);
    (async () => {
      const out: SeriesRow[] = [];
      for (let off = 0; ; off += VIEW) {
        const { data, error } = await supabase.from("data_series").select("series_id,as_of,available_from_utc,value,unit,source").eq("series_id", pick).order("as_of", { ascending: true }).range(off, off + VIEW - 1);
        if (error || stop) break;
        out.push(...((data ?? []) as SeriesRow[]).map((r) => ({ ...r, value: Number(r.value), available_from_utc: new Date(r.available_from_utc).toISOString().replace(/:00\.000Z$/, "Z") })));
        if (!data || data.length < VIEW) break;
      }
      if (!stop) { setRows(out); setLoading(false); }
    })();
    return () => { stop = true; };
  }, [pick, tick]);

  async function upload() {
    if (!conv?.rows.length) return;
    if (!token) { setMsg("Enter the upload key (the M1 Feed token)."); return; }
    setBusy(true); setMsg("");
    let stored = 0;
    try {
      for (let i = 0; i < conv.rows.length; i += BATCH) {
        setMsg(`Uploading… ${i.toLocaleString()} / ${conv.rows.length.toLocaleString()}`);
        const res = await fetch("/api/data-series", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, rows: conv.rows.slice(i, i + BATCH) }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        stored += j.stored ?? 0;
      }
      setMsg(`Stored ${stored.toLocaleString()} rows in ${per.length} series (a row already stored for the same series_id and as_of is replaced).`);
      setTick((n) => n + 1);
    } catch (e) { setMsg(`Stopped after ${stored.toLocaleString()} rows: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  // delete one or more series, whole or the as_of days picked (needs the upload key): the rows are counted first and the delete
  // asks with that number
  async function remove(ids: string[]) {
    if (!ids.length) return;
    if (!token) { setListMsg("Enter the upload key (the M1 Feed token) at the top of the page first."); return; }
    if (delFrom && delTo && delTo < delFrom) { setListMsg("The last as_of day must not be before the first."); return; }
    const days = delFrom || delTo ? ` with as_of ${delFrom ? `from ${delFrom}` : "from the first row"} ${delTo ? `to ${delTo} (included)` : "to the last row"}` : " (every row)";
    const post = (o: Record<string, unknown>) => fetch("/api/data-series", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, from: delFrom || undefined, to: delTo || undefined, ...o }) }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j; });
    setBusy(true); setListMsg("Counting…");
    try {
      const n = Number((await post({ count: ids })).count ?? 0);
      if (!n) { setListMsg(`Nothing to delete in ${ids.length === 1 ? ids[0] : `${ids.length} series`}${days}.`); return; }
      if (!window.confirm(`Delete ${n.toLocaleString()} rows of ${ids.length === 1 ? ids[0] : `these ${ids.length} series`}${days}?${ids.length > 1 ? `\n\n${ids.slice(0, 60).join("\n")}${ids.length > 60 ? "\n…" : ""}` : ""}`)) { setListMsg(`Not deleted (${n.toLocaleString()} rows in the selection).`); return; }
      const j = await post({ delete: ids });
      setListMsg(`${ids.length === 1 ? ids[0] : `${ids.length} series`}${days}: ${(j.deleted ?? 0).toLocaleString()} rows deleted.`);
      if (ids.includes(pick) && !delFrom && !delTo) setPick(""); setSel(new Set()); setTick((k) => k + 1);
    } catch (e) { setListMsg(`Not deleted: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  const sources = [...new Set(list.map((x) => x.source || "—"))];
  const toggle = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setCol = (j: number, p: Partial<OtherOpts["cols"][number]>) => setOo((o) => (o ? { ...o, cols: o.cols.map((c, k) => (k === j ? { ...c, ...p } : c)) } : o));
  const setAll = (p: Partial<OtherOpts["cols"][number]>) => setOo((o) => (o ? { ...o, cols: o.cols.map((c) => ({ ...c, ...p })) } : o));

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">DATA · ONE TABLE</p><h1>Data <span>Series</span></h1>
      <p className="subhead">Every series that is not a price candle (yields such as DFII10, COT positions, China gold reserves, any other number series) in one table with the same 6 columns: series_id, as_of, available_from_utc, value, unit, source. One row = one number. as_of = the date the number is about; available_from_utc = when the world could first see it, so a back-test never sees the future. Missing days are simply not written. Each source has its own converter (picked from the file&apos;s columns); a file with other columns goes through &quot;Other&quot;, where the columns are picked by hand. Price candles stay on the M1 Data page.</p></div></section>

    <section className="table-card" aria-label="Upload a file">
      <div className="table-title"><h2>Upload a file</h2></div>
      <div className="ds-row">
        <label>Upload key <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value.trim())} aria-label="Upload key" size={16} placeholder="M1 Feed token" /></label>
        <span className="ds-dim">needed to upload and to delete</span>
      </div>
      <div className="ds-row">
        <label>CSV file <input type="file" accept=".csv,.txt,.tsv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; setMsg(""); setKindPick(""); if (!f) { setText(""); setFname(""); return; } setFname(f.name); f.text().then(setText); }} /></label>
        {head.length > 0 && <span>{(table.length - 1).toLocaleString()} lines · {head.length} columns</span>}
      </div>
      <p className="ds-h">Source of the file · <b>{kind ? KINDS.find((x) => x[0] === kind)?.[1] : "pick a file first"}</b>{!kindPick && found ? " (found from the columns)" : ""}</p>
      <div className="ds-kinds">{KINDS.map(([k, label]) => <button key={k} type="button" className={kind === k ? "active" : ""} aria-pressed={kind === k} onClick={() => setKindPick(k)} disabled={!head.length}>{kind === k ? "✓ " : ""}{label}</button>)}</div>
      {kind === "other" && oo && <>
        <p className="ds-h">Columns of the file</p>
        <div className="ds-row">
          <label>Date column (as_of) <select value={oo.dateCol} onChange={(e) => setOo({ ...oo, dateCol: Number(e.target.value) })}>{head.map((h, j) => <option key={j} value={j}>{h || `column ${j + 1}`}</option>)}</select></label>
          <label>available_from_utc <select value={oo.rule} onChange={(e) => setOo({ ...oo, rule: e.target.value as Rule })}>{RULES.map(([r, l]) => <option key={r} value={r}>{l}</option>)}</select></label>
          {oo.rule === "column" && <label>Published time column <select value={oo.pubCol} onChange={(e) => setOo({ ...oo, pubCol: Number(e.target.value) })}><option value={-1}>—</option>{head.map((h, j) => <option key={j} value={j}>{h || `column ${j + 1}`}</option>)}</select></label>}
          <label>Source for all <input size={10} onChange={(e) => setAll({ source: e.target.value })} placeholder="e.g. FRED" /></label>
          <label>Unit for all <input size={8} onChange={(e) => setAll({ unit: e.target.value })} placeholder="e.g. %" /></label>
        </div>
      </>}
      {kind === "other" && oo && <div className="table-wrap ds-cols"><table className="entries-table">
        <thead><tr><th>Keep</th><th>Column in the file</th><th>First value</th><th>series_id</th><th>unit</th><th>source</th></tr></thead>
        <tbody>{head.map((h, j) => j === oo.dateCol || (oo.rule === "column" && j === oo.pubCol) ? null : <tr key={j}>
          <td><input type="checkbox" checked={oo.cols[j]?.use ?? false} onChange={(e) => setCol(j, { use: e.target.checked })} aria-label={`Keep ${h}`} /></td>
          <td>{h}</td><td>{table[1]?.[j] ?? ""}</td>
          <td><input value={oo.cols[j]?.id ?? ""} size={22} onChange={(e) => setCol(j, { id: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })} aria-label={`series_id of ${h}`} /></td>
          <td><input value={oo.cols[j]?.unit ?? ""} size={8} onChange={(e) => setCol(j, { unit: e.target.value })} aria-label={`unit of ${h}`} /></td>
          <td><input value={oo.cols[j]?.source ?? ""} size={10} onChange={(e) => setCol(j, { source: e.target.value })} aria-label={`source of ${h}`} /></td>
        </tr>)}</tbody>
      </table></div>}

      {conv && <>
        <p className="ds-info">{fname}: {conv.rows.length.toLocaleString()} rows in {per.length} series{conv.skipped ? ` · ${conv.skipped.toLocaleString()} empty or missing values not written` : ""}{conv.notes.length ? ` · ${conv.notes.join(" · ")}` : ""}</p>
        {conv.checks.length > 0 && <p className="ds-info ds-warn"><b>Please check:</b> {conv.checks.slice(0, 20).join(" · ")}{conv.checks.length > 20 ? ` … (${conv.checks.length - 20} more)` : ""}</p>}
        <div className="table-wrap"><table className="entries-table">
          <thead><tr><th>series_id</th><th>Rows</th><th>First as_of</th><th>Last as_of</th><th>Last available (UTC)</th><th>Last value</th><th>unit</th><th>source</th><th>Stored now</th></tr></thead>
          <tbody>{per.map(([id, x]) => <tr key={id}><td>{id}</td><td>{x.n.toLocaleString()}</td><td>{x.first.as_of}</td><td>{x.last.as_of}</td><td>{utc(x.last.available_from_utc)}</td><td>{x.last.value}</td><td>{x.last.unit}</td><td>{x.last.source}</td><td>{known.has(id) ? "yes (rows of the same as_of are replaced)" : "new"}</td></tr>)}
            {!per.length && <tr><td colSpan={9} className="empty">No rows: pick the source or the columns above.</td></tr>}</tbody>
        </table></div>
        <div className="ds-row">
          <button type="button" className="ds-go" onClick={upload} disabled={busy || !conv.rows.length}>{busy ? "Working…" : `Upload ${conv.rows.length.toLocaleString()} rows`}</button>
          <button type="button" onClick={() => download(`${fname.replace(/\.[^.]+$/, "") || "series"}_6col.csv`, toCSV(conv.rows))} disabled={!conv.rows.length}>Download the 6 columns</button>
        </div>
      </>}
      {msg && <p className="ds-info">{msg}</p>}
    </section>

    <section className="table-card" aria-label="Stored series">
      <div className="table-title"><h2>Stored series ({list.length})</h2></div>
      {listErr && <p className="ds-info ds-warn">{listErr}</p>}
      {list.length > 0 && <div className="ds-row ds-list">
        <span className="ds-dim">Select:</span>
        <button type="button" onClick={() => setSel(new Set(sel.size === list.length ? [] : list.map((x) => x.series_id)))}>{sel.size === list.length ? "None" : `All (${list.length})`}</button>
        {sources.map((src) => { const ids = list.filter((x) => (x.source || "—") === src).map((x) => x.series_id); return <button key={src} type="button" onClick={() => setSel(new Set(ids))}>{src} ({ids.length})</button>; })}
        <label>Starts with <input size={12} value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))} placeholder="e.g. COT_GOLD_" /></label>
        <button type="button" disabled={!prefix} onClick={() => setSel(new Set(list.filter((x) => x.series_id.startsWith(prefix)).map((x) => x.series_id)))}>Select {prefix ? `${prefix}… (${list.filter((x) => x.series_id.startsWith(prefix)).length})` : "by name"}</button>
      </div>}
      {list.length > 0 && <div className="ds-row">
        <label>Delete as_of from <input type="date" value={delFrom} onChange={(e) => setDelFrom(e.target.value)} /></label>
        <label>to (included) <input type="date" value={delTo} onChange={(e) => setDelTo(e.target.value)} /></label>
        <button type="button" className="ds-del" disabled={busy || !sel.size} onClick={() => remove([...sel])}>Delete shown ({sel.size} series · {selN == null ? (sel.size ? "…" : 0) : selN.toLocaleString()} rows){delFrom || delTo ? ", these days" : ""}</button>
        <span className="ds-dim">empty from / to = the whole series; also used by the Delete button of each row. The number of rows is shown before anything is deleted. An upload replaces the rows with the same series_id and as_of.</span>
      </div>}
      {listMsg && <p className="ds-info">{listMsg}</p>}
      <div className="table-wrap ds-list"><table className="entries-table">
        <thead><tr><th></th><th>series_id</th><th>Rows</th><th>First as_of</th><th>Last as_of</th><th>Last available (UTC)</th><th>unit</th><th>source</th><th>Loaded (UTC)</th><th></th></tr></thead>
        <tbody>{list.map((x) => <tr key={x.series_id} className={pick === x.series_id ? "active" : ""}>
          <td><input type="checkbox" checked={sel.has(x.series_id)} onChange={() => toggle(x.series_id)} aria-label={`Select ${x.series_id}`} /></td>
          <td><button type="button" className={pick === x.series_id ? "active" : ""} onClick={() => setPick(pick === x.series_id ? "" : x.series_id)}>{pick === x.series_id ? "✓ " : ""}{x.series_id}</button></td>
          <td>{x.rows.toLocaleString()}</td><td>{x.first_as_of}</td><td>{x.last_as_of}</td><td>{utc(x.last_available_utc)}</td><td>{x.unit}</td><td>{x.source}</td><td>{utc(x.loaded_at)}</td>
          <td><button type="button" disabled={busy} onClick={() => remove([x.series_id])} title="Needs the upload key">Delete</button></td></tr>)}
          {!list.length && !listErr && <tr><td colSpan={10} className="empty">Nothing stored yet.</td></tr>}</tbody>
      </table></div>
    </section>

    {pick && <section className="table-card" aria-label={`Rows of ${pick}`}>
      <div className="table-title"><h2>{pick} · {loading ? "loading…" : `${rows.length.toLocaleString()} rows`}</h2>
        <div className="tv-title-right"><button type="button" className="tv-export" onClick={() => download(`${pick}.csv`, toCSV(rows))} disabled={!rows.length}>Download CSV</button></div></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>series_id</th><th>as_of</th><th>available_from_utc</th><th>value</th><th>unit</th><th>source</th></tr></thead>
        <tbody>{[...rows].reverse().slice(0, 500).map((r) => <tr key={r.as_of}><td>{r.series_id}</td><td>{r.as_of}</td><td>{r.available_from_utc}</td><td>{r.value}</td><td>{r.unit}</td><td>{r.source}</td></tr>)}</tbody>
      </table></div>
      {rows.length > 500 && <p className="ds-info">The newest 500 rows are shown; Download CSV gives all {rows.length.toLocaleString()}.</p>}
    </section>}
  </main>;
}
