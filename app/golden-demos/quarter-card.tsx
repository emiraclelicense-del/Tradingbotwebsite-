"use client";
// 28 Dec note, parts 2 and 3: Hold a quarter on paper - every form with and without since 26 October, at the page's lots and on the
// Ladder line (figures: quarter.ts). Worked out form by form after the page's own figures are shown; it changes nothing on the page
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GoldenData } from "./engine";
import { boOpens, quarterCard, type QCard, type QForm, type QIn } from "./quarter";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "positive" : v < 0 ? "negative" : "");
const wd = (w: { day: string; usd: number } | null) => (w ? `${usd0(w.usd)} on ${w.day.slice(5)}` : "none");
const utc = (m: number) => new Date(m * 60000).toISOString().slice(5, 16).replace("T", " ");

// k = what the figures depend on; make = the page's closed trades since 26 October (null = none yet)
export default function QuarterCard({ name, k, data, ready, make, forms, lots, note, position }: { name: string; k: string; data: GoldenData; ready: boolean; make: () => QIn | null; forms: QForm[]; lots: string; note?: ReactNode; position?: ReactNode }) {
  const [st, setSt] = useState<{ k: string; C: QCard[] }>({ k: "", C: [] });
  const mk = useRef(make), fr = useRef(forms); useEffect(() => { mk.current = make; fr.current = forms; });
  useEffect(() => {
    if (!ready) return;
    let stop = false; const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      await wait(1500); if (stop) return;
      const x = mk.current(); if (!x?.T.length) return;
      const bo = boOpens(data), C: QCard[] = [];
      for (const f of [null, ...fr.current]) { await wait(60); if (stop) return; C.push(quarterCard(x, data.four, data.d1, bo, f)); setSt({ k, C: [...C] }); }
    })();
    return () => { stop = true; };
  }, [k, ready, data]);
  const C = st.k === k ? st.C : [], off = C[0], F = C.slice(1), done = C.length === forms.length + 1;
  const days = off ? [...new Set(C.flatMap((c) => [...c.sum.days.keys()]))].sort().reverse() : [];
  return <section className="table-card gm-parts">
    <div className="table-title"><h2>Hold a quarter, every form · {name}</h2><span className="tv-title-right">28 Dec parts 2 and 3 · since 26 Oct · closed trades, after cost · {lots}</span></div>
    <p className="gm-plan-note">{position ?? <>Position: <b>OFF</b>, all forms only worked out: no trade, stop, lot or total of this page changes.</>} At the first target a quarter of the lot is not closed; its stop is the entry from the next minute; it leaves after 6 hours (at the latest Friday 16:55 New York), or at the day&apos;s end (16:45 New York). <b>Day in plus</b> = kept only when the trades closed earlier that trading day are not below zero together. <b>Day guard</b> = all quarters close when the day has fallen to two thirds of a top of twice the usual one. {note}</p>
    {!off ? <p className="gm-plan-note">Working out the quarters (a few seconds)…</p> : <>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Form</th><th>Quarters</th><th>Adds</th><th>Total</th><th>Losing days</th><th>Worst day</th><th>Ladder total</th><th>Ladder losing days · worst day</th><th>Ladder: deepest fall with open trades</th></tr></thead>
        <tbody>{C.map((c, i) => <tr key={c.k} className={i ? "" : "gm-book-all"}><td><b>{c.sum.label}</b></td><td>{i ? <>{c.sum.n.toLocaleString("en-US")}<small className="gm-wd"> back at the entry {c.sum.entry}{c.sum.stopped ? ` · Day guard ${c.sum.stopped}` : ""}</small></> : "—"}</td>
          <td className={cls(c.sum.add)}>{i ? <b>{sg0(c.sum.add)}</b> : "—"}</td><td className={cls(c.sum.total)}>{usd0(c.sum.total)}</td><td>{c.sum.losing}</td><td className="negative">{wd(c.sum.worst)}</td>
          <td className={cls(c.line?.total)}>{c.line ? <>{usd0(c.line.total)}{i && off.line ? <small className="gm-wd"> {sg0(c.line.total - off.line.total)}</small> : null}</> : "—"}</td><td>{c.line ? `${c.line.losing} · ${wd(c.line.worst)}` : "—"}</td>
          <td className="negative">{c.line ? <>{usd0(c.line.fall.usd)}<small className="gm-wd"> {c.line.fall.t.slice(5, 16).replace("T", " ")} UTC</small></> : "—"}</td></tr>)}</tbody></table></div>
      {!done && <p className="gm-plan-note">Working out the next form…</p>}
      <details className="gm-plan-note"><summary>By week of the entry (what the quarter adds)</summary>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Week of</th>{F.map((c) => <th key={c.k}>{c.sum.label}</th>)}</tr></thead>
          <tbody>{off.sum.weeks.map((w, i) => ({ w, i })).reverse().map(({ w, i }) => <tr key={w.week}><td>{w.week}</td>{F.map((c) => { const x = c.sum.weeks[i]; return <td key={c.k} className={cls(x?.add)}>{x ? <>{sg0(x.add)}<small className="gm-wd"> {x.n}</small></> : "—"}</td>; })}</tr>)}</tbody></table></div></details>
      <details className="gm-plan-note"><summary>By trading day (the result of the day, a quarter on the day it closes)</summary>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Trading day</th>{C.map((c) => <th key={c.k}>{c.sum.label}</th>)}</tr></thead>
          <tbody>{days.map((d) => <tr key={d}><td>{d}</td>{C.map((c) => { const v = c.sum.days.get(d) ?? 0; return <td key={c.k} className={cls(v)}>{usd0(v)}</td>; })}</tr>)}</tbody></table></div></details>
      {F.some((c) => c.run?.guards.length) && <details className="gm-plan-note"><summary>Minutes in which the Day guard closed the quarters</summary>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Form</th><th>UTC</th><th>Price</th><th>Top of the day</th><th>Usual top</th><th>Day then</th><th>Quarters · lots</th></tr></thead>
          <tbody>{F.flatMap((c) => (c.run?.guards ?? []).map((g) => <tr key={c.k + g.m}><td>{c.sum.label}</td><td>{utc(g.m)}</td><td>{g.px.toFixed(2)}</td><td>{usd0(g.top)}<small className="gm-wd"> {utc(g.topM)}</small></td><td>{usd0(g.usual)}</td><td>{usd0(g.now)}</td><td>{g.n} · {g.lots.toFixed(2)}</td></tr>))}</tbody></table></div></details>}
    </>}
  </section>;
}
