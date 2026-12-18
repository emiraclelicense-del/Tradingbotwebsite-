"use client";
// Kaiser 18 Dec reply, item 5: the Golden Grid demo account, $100,000, weekly compounding, on the Golden Grid page. Figures from the
// start of the period shown (the page's time / chart / session / side filters and switches), Golden Map exit, after the $17 cost.
import { useMemo, useState } from "react";
import type { FourData } from "./four";
import type { Row } from "./engine";
import { GRID_ACCT, gridAccount } from "./planner";

const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
const PKT = 5 * 3600000, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => { const t = Date.parse(iso); if (!Number.isFinite(t)) return ""; const u = new Date(t), p = new Date(t + PKT);
  return `${u.getUTCDate()} ${MON[u.getUTCMonth()]} ${u.toISOString().slice(11, 16)} UTC · ${p.toISOString().slice(11, 16)} PKT`; };
const dayTxt = (ymd: string) => (ymd ? `${Number(ymd.slice(8, 10))} ${MON[Number(ymd.slice(5, 7)) - 1]}` : "");

export default function GridAccount({ rows, lotOf, four, period, loading }: { rows: Row[]; lotOf: (r: Row) => number; four: FourData | null | undefined; period: string; loading: boolean }) {
  const [open, setOpen] = useState(false);
  const [perLot, setPerLot] = useState(GRID_ACCT.perLot);
  const [comp, setComp] = useState(true);
  const [cap, setCap] = useState(0);
  const a = useMemo(() => (open && !loading ? gridAccount(rows, lotOf, four, { perLot, comp, cap }) : null), [open, loading, rows, lotOf, four, perLot, comp, cap]);
  const stopLine = a ? Math.max(GRID_ACCT.floor, (1 - GRID_ACCT.stopPct) * (a.acct + a.eq.cHi)) : 0;
  return <section className="table-card gm-acct">
    <div className="table-title"><h2>Golden Grid demo account · $100,000 · weekly compounding</h2>
      <button type="button" className="gm-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "▴ Hide" : "▾ Show"}</button>
      <span className="tv-title-right">from the start of the period ({period}) · Golden Map exit · after the $17 cost a lot · equity = closed balance + open trades at the worst price inside each minute</span></div>
    {open && (!a ? <p className="gm-plan-note">{loading ? "Loading…" : "No trades in the period."}</p> : <>
      <div className="gm-plan-boxes gm-acct-body">
        <article><h3>Settings</h3><dl>
          <div><dt>Average lot for each $100,000</dt><dd><input type="number" min={0.01} step={0.01} value={perLot} onChange={(e) => setPerLot(Math.max(0.01, Number(e.target.value) || GRID_ACCT.perLot))} style={{ width: 70 }} /></dd></div>
          <div><dt>Multiplier now</dt><dd>{(a.k * (a.weeks.length ? a.weeks[a.weeks.length - 1].start : a.acct) / a.acct).toFixed(4)} (base {a.k.toFixed(4)} = {perLot.toFixed(2)} / {GRID_ACCT.avgLot})</dd></div>
          <div><dt>Compounding (each week)</dt><dd><button type="button" className={`gm-link${comp ? " positive" : ""}`} aria-pressed={comp} onClick={() => setComp(!comp)}>{comp ? "on" : "off"}</button></dd></div>
          <div><dt>Lot cap a trade</dt><dd><input type="number" min={0} step={0.01} value={cap} onChange={(e) => setCap(Math.max(0, Number(e.target.value) || 0))} style={{ width: 70 }} /> {cap > 0 ? `· ${a.capped} capped` : "off"}</dd></div>
        </dl><small className="gm-sub">Every week start (Sunday 17:00 New York = Monday 03:00 PKT): multiplier = {a.k.toFixed(4)} x closed balance / $100,000, kept for the week; each trade&apos;s lot = its Golden Grid lot x the multiplier, rounded down to 0.01 (at least 0.01).</small></article>
        <article><h3>Account stop (on equity)</h3><dl>
          <div><dt>Hard floor</dt><dd>{usd0(GRID_ACCT.floor)}</dd></div>
          <div><dt>15% below the highest closed balance</dt><dd>{usd0((1 - GRID_ACCT.stopPct) * (a.acct + a.eq.cHi))}</dd></div>
          <div><dt>Stop line now</dt><dd>{usd0(stopLine)} · {usd0(a.end - stopLine)} away</dd></div>
          <div><dt>Closest to the stop</dt><dd className={a.eq.stopNear.usd <= 0 ? "negative" : ""}>{a.eq.stopNear.usd <= 0 ? "REACHED" : `${usd0(a.eq.stopNear.usd)} above`} · {when(a.eq.stopNear.t)}</dd></div>
          <div><dt>Lowest equity</dt><dd>{usd0(a.acct + a.eq.lowest)} · {when(a.eq.lowestT)}</dd></div>
        </dl><small className="gm-sub">At the stop: close the open trades, open no new ones, send an alert; only Kaiser restarts it. {a.eq.stopHit ? `Reached ${when(a.eq.stopHit)} (the figures here run on).` : "Not reached in this period."}</small></article>
        <article><h3>Result</h3><dl>
          <div><dt>End balance</dt><dd className={cls(a.profit)}>{usd0(a.end)}</dd></div>
          <div><dt>Profit after cost</dt><dd className={cls(a.profit)}>{sg0(a.profit)} ({((a.profit / a.acct) * 100).toFixed(1)}%)</dd></div>
          <div><dt>Trades · lots</dt><dd>{a.n.toLocaleString("en-US")} · {a.lots.toFixed(2)} ({(a.lots / Math.max(1, a.n)).toFixed(3)} a trade)</dd></div>
          <div><dt>Worst day</dt><dd className={a.worstDay && a.worstDay.usd < 0 ? "negative" : ""}>{a.worstDay ? `${sg0(a.worstDay.usd)} · ${dayTxt(a.worstDay.day)}` : "—"}</dd></div>
          <div><dt>Deepest fall below the highest closed balance</dt><dd className={a.eq.belowPct.pct < 0 ? "negative" : ""}>{a.eq.belowPct.pct < 0 ? `${(a.eq.belowPct.pct * 100).toFixed(2)}% (${usd0(a.eq.belowPct.usd)}) · ${when(a.eq.belowPct.t)}` : "none"}</dd></div>
          <div><dt>Same, inside the minute</dt><dd className={a.eq.belowInPct.pct < 0 ? "negative" : ""}>{a.eq.belowInPct.pct < 0 ? `${(a.eq.belowInPct.pct * 100).toFixed(2)}% (${usd0(a.eq.belowInPct.usd)})` : "none"}</dd></div>
          <div><dt>Losing days</dt><dd>{a.losingDays} of {a.days}</dd></div>
          <div><dt>Most lots open at once</dt><dd>{a.eq.mostLots.toFixed(2)}</dd></div>
        </dl></article>
      </div>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Week of</th><th>Balance at the start</th><th>Multiplier</th><th>Trades</th><th>Lots</th><th>Profit</th><th>Worst day</th></tr></thead>
        <tbody>{a.weeks.map((w) => <tr key={w.week}><td><b>{dayTxt(w.week)}</b></td><td>{usd0(w.start)}</td><td>{w.mult.toFixed(4)}</td><td>{w.n}</td><td>{w.lots.toFixed(2)}</td><td className={cls(w.usd)}>{sg0(w.usd)}</td>
          <td className={cls(w.worst)}>{sg0(w.worst)}<small className="gm-wd"> {dayTxt(w.worstDay)}</small></td></tr>)}
          <tr className="gm-book-all"><td><b>END</b></td><td>{usd0(a.end)}</td><td></td><td>{a.n}</td><td>{a.lots.toFixed(2)}</td><td className={cls(a.profit)}>{sg0(a.profit)}</td><td className={a.worstDay ? cls(a.worstDay.usd) : ""}>{a.worstDay ? sg0(a.worstDay.usd) : ""}</td></tr></tbody></table></div>
      <p className="gm-plan-note">Past weeks only; the next fall can be deeper. The account stop here is a check (the first minute it would be reached); the EA does the real stop.</p>
    </>)}
  </section>;
}
