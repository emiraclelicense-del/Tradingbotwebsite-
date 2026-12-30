"use client";
// 28 Dec note, parts 1 and 2: the switch "Hold a quarter" (kept on the server, from the next trading day) and the page without the
// parts on paper (by week and by trading day). The paper lines are worked out in a worker once the card is on the screen, and again
// for newer rows at most every three minutes.
import { useCallback, useEffect, useRef, useState } from "react";
import type { GoldenData, GoldenFilters } from "./engine";
import { nextSet, posText, Q_POS, setOf, type QPos, type QSet } from "./quarter-switch";
import { partsChanged, type PartsRow } from "./parts-paper";
import type { PartsMsg, PartsOut } from "./parts.worker";
import { tradingDayOf } from "../trading-day";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number) => (v > 0.5 ? "positive" : v < -0.5 ? "negative" : "");
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

type Sw = { now: QSet; now_text: string; next: QSet | null; next_text: string | null; a_change_counts_from: string; changes: QSet[] };
export function QuarterSwitch({ data }: { data: GoldenData }) {
  const [sv, setSv] = useState<Sw | null>(null), [edit, setEdit] = useState<{ pos: QPos; g: boolean; h: boolean } | null>(null), [pw, setPw] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const read = useCallback(() => fetch("/api/quarter-switch", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((x) => x && setSv(x as Sw)).catch(() => undefined), []);
  useEffect(() => { void read(); const t = setInterval(read, 5 * 60000); return () => clearInterval(t); }, [read]);
  const l = data.qsw?.grid ?? [], today = tradingDayOf(Date.now()), now = sv ? sv.now : setOf(l, today), next = sv ? sv.next : nextSet(l, today), set = next ?? now;
  const e = edit ?? { pos: set?.pos ?? "off", g: set?.g ?? true, h: set?.h ?? true }, diff = edit && (edit.pos !== (set?.pos ?? "off") || (edit.pos !== "off" && (edit.g !== !!set?.g || edit.h !== !!set?.h)));
  const save = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/quarter-switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, ...e }) }), x = await r.json();
      if (!r.ok) setMsg(x.error ?? "not saved"); else { setSv(x as Sw); setEdit(null); setPw(""); setMsg(x.next ? `Saved: from ${dayText(x.next.from)}, 04:00 PKT: ${x.next_text}` : `Saved: stays ${x.now_text}`); }
    } catch { setMsg("not saved: the site did not answer"); }
    setBusy(false);
  };
  const btn = (on: boolean, text: string, f: () => void, dis = false) => <button key={text} type="button" className={on ? "active" : ""} aria-pressed={on} disabled={dis} onClick={f}>{on ? "✓ " : ""}{text}</button>;
  return <section className="table-card gm-parts" id="hold-a-quarter">
    <div className="table-title"><h2>Hold a quarter · switch of the Golden Grid</h2><span className="tv-title-right">28 Dec part 2 · the page and its demo account together · a change counts from the next trading day</span></div>
    <p className="gm-plan-note">Today: <b>{posText(now)}</b>{next ? <> · from <b>{dayText(next.from)}, 04:00 PKT: {posText(next)}</b></> : null}. At the first target of a taken Bounce, Break or Reclaim a quarter of the lot is not closed; its stop is the entry from the next minute; it leaves by its position: after 6 hours (at the latest Friday 16:55 New York), at the day&apos;s end (16:45 New York), or at the day&apos;s end only on a running day (two of four signs). <b>Day in plus</b> = kept only when the trades closed earlier that trading day are not below zero together; <b>Day guard</b> = all quarters close when the day has fallen to two thirds of a top of twice the usual one.
      It is one trade with the rest; its money counts on the trading day it closes. Rebounds, Golden Signals and Golden Breakout keep none; Golden Harvest has it off.</p>
    <div className="history-filters">
      <fieldset className="time-filter"><legend>Position</legend><div className="time-filter-buttons">{Q_POS.map(([k, t]) => btn(e.pos === k, t, () => { setEdit({ ...e, pos: k }); setMsg(""); }))}</div></fieldset>
      <fieldset className="time-filter"><legend>With it</legend><div className="time-filter-buttons">
        {btn(e.g, "Day in plus", () => { setEdit({ ...e, g: !e.g }); setMsg(""); }, e.pos === "off")}{btn(e.h, "Day guard", () => { setEdit({ ...e, h: !e.h }); setMsg(""); }, e.pos === "off")}</div></fieldset>
      {diff && <fieldset className="time-filter"><legend>From {dayText(sv?.a_change_counts_from ?? today)}, 04:00 PKT</legend><div className="time-filter-buttons">
        <input type="password" value={pw} onChange={(x) => setPw(x.target.value)} placeholder="password (as the kill switch)" autoComplete="off" aria-label="Password" />
        <button type="button" onClick={save} disabled={busy || !pw}>{busy ? "Saving…" : "Save"}</button><button type="button" onClick={() => { setEdit(null); setMsg(""); }}>Cancel</button></div></fieldset>}
    </div>
    {msg && <p className="gm-plan-note"><b>{msg}</b></p>}
  </section>;
}

// f = the page's switches and period; k = what the lines depend on beside the rows
export function PartsCard({ data, f, k, ready, label }: { data: GoldenData; f: GoldenFilters; k: string; ready: boolean; label: string }) {
  const [st, setSt] = useState<{ k: string; at: string; keys: PartsRow["k"][]; rows: PartsRow[]; err: string; busy: boolean }>({ k: "", at: "", keys: [], rows: [], err: "", busy: false }), [seen, setSeen] = useState(false);
  const box = useRef<HTMLElement | null>(null), wk = useRef<Worker | null>(null), last = useRef({ k: "", at: 0 }), D = useRef({ data, f }), tm = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { D.current = { data, f }; });
  useEffect(() => {
    const el = box.current; if (!el || seen) return;
    const o = new IntersectionObserver((x) => { if (x.some((y) => y.isIntersecting)) { setSeen(true); o.disconnect(); } }, { rootMargin: "300px" }); o.observe(el);
    return () => o.disconnect();
  }, [seen]);
  useEffect(() => () => { wk.current?.terminate(); if (tm.current) clearTimeout(tm.current); }, []);
  useEffect(() => {
    if (!ready || !seen) return;
    const go = () => {
      tm.current = null; wk.current?.terminate();
      const w = new Worker(new URL("./parts.worker.ts", import.meta.url), { type: "module" }), id = `${k}|${Date.now()}`; wk.current = w; last.current = { k, at: Date.now() };
      setSt((o) => ({ ...o, busy: true, err: "" }));
      const rows: PartsRow[] = [];
      w.onmessage = (e: MessageEvent<PartsOut>) => {
        const m = e.data; if (m.id !== id) return; if (m.row) rows.push(m.row);
        const end = !!m.err || (m.keys.length > 0 && rows.length === m.keys.length);
        // (newer rows: the lines before stay until the new ones are complete)
        setSt((o) => (o.k === k && !end && o.rows.length ? o : { k, at: new Date().toISOString(), keys: m.keys, rows: m.err ? o.k === k ? o.rows : [] : [...rows], err: m.err ?? "", busy: !end }));
        if (end) { w.terminate(); if (wk.current === w) wk.current = null; }
      };
      w.postMessage({ id, data: D.current.data, f: { ...D.current.f, lp: null, qz: undefined } } satisfies PartsMsg);
    };
    if (tm.current) clearTimeout(tm.current);
    const wait = last.current.k === k ? Math.max(0, 180000 - (Date.now() - last.current.at)) : 800;
    tm.current = setTimeout(go, wait);
  }, [k, ready, seen, data]);
  const R = st.k === k ? st.rows : [], page = R[0], O = R.slice(1), weeks = [...new Set(R.flatMap((r) => r.weeks.map((x) => x[0])))].sort().reverse(), days = [...new Set(R.flatMap((r) => r.days.map((x) => x[0])))].sort().reverse(), w1 = R.map((r) => new Map(r.weeks)), d1 = R.map((r) => new Map(r.days));
  const line = (x: PartsRow["low"]) => (x ? `${usd0(x.usd)} on ${x.day.slice(5)}` : "none");
  const table = (keys: string[], M: Map<string, number>[], head: string) => <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>{head}</th>{R.map((r) => <th key={r.k}>{r.label}</th>)}</tr></thead>
    <tbody>{keys.map((d) => <tr key={d}><td>{d}</td>{M.map((m, i) => { const v = m.get(d) ?? 0, p = M[0].get(d) ?? 0; return <td key={i} className={cls(v)}>{usd0(v)}{i && Math.abs(p - v) >= 0.5 ? <small className="gm-wd"> page {sg0(p - v)}</small> : null}</td>; })}</tr>)}</tbody></table></div>;
  return <section className="table-card gm-parts" ref={box}>
    <div className="table-title"><h2>The page without parts 1 and 2 (worked out beside it)</h2><span className="tv-title-right">28 Dec note · {label} · Golden Map, lot used, after cost{st.at && page ? ` · worked out ${st.at.slice(11, 16)} UTC` : ""}</span></div>
    <p className="gm-plan-note">Part 1 = the Move-day targets 28 and 12 (on from the open of Mon 28 Dec, before 25 and 9). Part 2 = hold a quarter (the switch above). Each line is the whole page worked out again with that part off, its skips too.</p>
    {!page ? <p className="gm-plan-note">{st.err ? `Could not be worked out in this browser: ${st.err}` : "Working out the lines (a few seconds)…"}</p> : <>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Line</th><th>Total</th><th>The parts make</th><th>Trades</th><th>Losing days</th><th>Worst day</th></tr></thead>
        <tbody>{R.map((r, i) => <tr key={r.k} className={i ? "" : "gm-book-all"}><td><b>{r.label}</b></td><td className={cls(r.total)}><b>{usd0(r.total)}</b></td><td className={i ? cls(page.total - r.total) : ""}>{i ? <>{sg0(page.total - r.total)}<small className="gm-wd"> {partsChanged(page, r).toLocaleString("en-US")} trades differ</small></> : "—"}</td><td>{r.n.toLocaleString("en-US")}</td><td>{r.losing}</td><td className="negative">{line(r.low)}</td></tr>)}</tbody></table></div>
      {st.busy && R.length < st.keys.length && <p className="gm-plan-note">Working out the next line…</p>}
      {O.length > 0 && <><details className="gm-plan-note"><summary>By week of the entry</summary>{table(weeks, w1, "Week of")}</details>
        <details className="gm-plan-note"><summary>By trading day (a quarter on the day it closes)</summary>{table(days, d1, "Trading day")}</details></>}
    </>}
  </section>;
}
