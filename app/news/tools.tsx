"use client";
// News page, admin (Kaiser 23 Dec): Export · delete by UTC day range and by where the row came from, like the Tick Data page.
// "Calendar file" = rows imported from a calendar CSV (source "import"); the live rows of the weekly ForexFactory calendar
// (source "feed") are only touched when that source is picked on purpose. The number of rows is read and shown first; the delete
// asks with that number. Export CSV = the calendar columns Import CSV reads back.
import { useState } from "react";
import { supabase } from "../supabase";

const SOURCES: [string, string][] = [["import", "Calendar file (imported CSV)"], ["feed", "ForexFactory weekly calendar (live)"], ["manual", "Added by hand"], ["all", "Every source"]];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString();
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const NY_HM = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
type Row = { id: string; title: string; country: string; impact: string; at: string; forecast: string | null; previous: string | null; actual: string | null; note: string | null; source: string | null };

export default function NewsTools({ onDone }: { onDone: () => void }) {
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [src, setSrc] = useState("import");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const ok = (!from || DAY.test(from)) && (!to || DAY.test(to)) && (!from || !to || to >= from);
  const what = () => `the news ${from ? `from ${from}` : "from the first row"} ${to ? `to ${to} (UTC days, both included)` : "to the last row"}, ${SOURCES.find((x) => x[0] === src)![1].toLowerCase()}`;
  // the same filter on any query
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sel = (q: any) => {
    let x = q;
    if (from) x = x.gte("at", `${from}T00:00:00Z`);
    if (to) x = x.lt("at", addDay(to));
    if (src !== "all") x = x.eq("source", src);
    return x;
  };
  const count = async () => { const { count: n, error } = await sel(supabase.from("news_events").select("id", { count: "exact", head: true })); if (error) throw new Error(error.message); return n ?? 0; };

  async function doCount() {
    if (!ok) return; setBusy(true); setMsg("Counting…");
    try { setMsg(`${(await count()).toLocaleString()} rows: ${what()}.`); } catch (e) { setMsg(`Not counted: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  async function doExport() {
    if (!ok) return; setBusy(true); setMsg("Reading…");
    try {
      const all: Row[] = [];
      for (let k = 0; k < 500; k++) {
        const { data, error } = await sel(supabase.from("news_events").select("id,title,country,impact,at,forecast,previous,actual,note,source")).order("at").order("id").range(k * 1000, k * 1000 + 999);
        if (error) throw new Error(error.message);
        all.push(...((data ?? []) as Row[]));
        setMsg(`Reading… ${all.length.toLocaleString()} rows`);
        if (!data || data.length < 1000) break;
      }
      const q2 = (x: string) => (/[",\r\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
      const head = ["title", "currency", "date", "time", "datetimeUtc", "impact", "actual", "forecast", "previous", "notice", "source"];
      const body = all.map((e) => [e.title, e.country, NY.format(new Date(e.at)), NY_HM.format(new Date(e.at)), new Date(e.at).toISOString(), e.impact, e.actual ?? "", e.forecast ?? "", e.previous ?? "", e.note ?? "", e.source ?? ""].map((x) => q2(String(x))).join(","));
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([[head.join(","), ...body].join("\r\n") + "\r\n"], { type: "text/csv" }));
      a.download = `news_${from || "first"}_to_${to || "last"}_${src}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setMsg(`Exported ${all.length.toLocaleString()} rows: ${what()}.`);
    } catch (e) { setMsg(`Not exported: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  async function doDelete() {
    if (!ok) return; setBusy(true); setMsg("Counting…");
    try {
      const n = await count();
      if (!n) { setMsg(`Nothing to delete: no rows in ${what()}.`); return; }
      const live = src === "feed" || src === "all";
      if (!window.confirm(`Delete ${n.toLocaleString()} rows: ${what()}?${live ? "\n\nThis includes rows of the live weekly calendar: those of this and next week come back at the next calendar update." : ""}\n\nUse Export CSV first if you may want them back.`)) { setMsg(`Not deleted (${n.toLocaleString()} rows in the selection).`); return; }
      const { count: d, error } = await sel(supabase.from("news_events").delete({ count: "exact" }));
      if (error) throw new Error(error.message);
      setMsg(`Deleted ${(d ?? 0).toLocaleString()} rows: ${what()}.`); onDone();
    } catch (e) { setMsg(`Not deleted: ${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  }
  return <section className="history-filters news-tools" aria-label="Export and delete">
    <fieldset className="time-filter"><legend>Export · delete (admin): UTC days and where the rows came from; the number of rows is shown before anything is deleted</legend><div className="time-filter-buttons">
      <span className="tv-dates"><label>From (UTC day) <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label></span>
      <span className="tv-dates"><label>To (UTC day, included) <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label></span>
      <span className="tv-dates"><label>Rows from <select value={src} onChange={(e) => setSrc(e.target.value)}>{SOURCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></span>
      <button type="button" disabled={busy || !ok} onClick={doCount}>Count</button>
      <button type="button" disabled={busy || !ok} onClick={doExport}>Export CSV</button>
      <button type="button" disabled={busy || !ok} onClick={doDelete}>Delete…</button>
      <span className="tv-dates">Empty From = from the first row; empty To = to the last row. Import CSV replaces a row with the same time, currency and title (never a second one).</span>
    </div></fieldset>
    {msg && <p className="notice news-info">{msg}</p>}
  </section>;
}
