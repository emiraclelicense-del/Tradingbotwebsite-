"use client";
// Golden Dashboard, Part 2: the standard stat block as a table (the same columns everywhere). A row under 30 trades is grey and says
// "few trades"; every row opens to its trades; the table downloads as CSV.
import { Fragment, useState } from "react";
import { FEW, SHORT, statOf, type CT, type Stat } from "./model";
import { CsvButton, csvDownload, dayP, hmP, lots, sg0, tfName, tone, usd0 } from "./ui";
import { PLAY_COL } from "./model";

export type SRow = { k: string; label: string; col?: string; ts: CT[]; total?: boolean };
const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const mins = (m: number) => (m >= 90 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m)} min`);
const day = (d: string) => { const [, m, x] = d.split("-"); return `${Number(x)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1]}`; };
const COLS: [string, (s: Stat) => string, ((s: Stat) => number)?][] = [
  ["Trades", (s) => s.n.toLocaleString("en-US")], ["Days", (s) => String(s.days)], ["Wins", (s) => s.wins.toLocaleString("en-US")], ["Losses", (s) => s.losses.toLocaleString("en-US")],
  ["Win rate", (s) => pct(s.winRate)], ["Total", (s) => sg0(s.total), (s) => s.total], ["Per trade", (s) => sg0(s.perTrade), (s) => s.perTrade], ["Per lot", (s) => sg0(s.perLot), (s) => s.perLot],
  ["Avg win", (s) => usd0(s.avgWin)], ["Avg loss", (s) => usd0(s.avgLoss)], ["Profit factor", (s) => (s.pf == null ? "—" : s.pf.toFixed(2))], ["Biggest loss", (s) => (s.biggestLoss < 0 ? usd0(s.biggestLoss) : "none"), (s) => s.biggestLoss],
  ["Closed drawdown", (s) => (s.dd < 0 ? usd0(s.dd) : "none"), (s) => s.dd], ["Worst day", (s) => (s.worstDay ? `${usd0(s.worstDay.usd)} · ${day(s.worstDay.day)}` : "none"), (s) => s.worstDay?.usd ?? 0],
  ["Losing days", (s) => `${s.losingDays} / ${s.days}`], ["Losing weeks", (s) => `${s.losingWeeks} / ${s.weeks}`], ["Share", (s) => pct(s.share)], ["Lots", (s) => lots(s.lots)],
  ["Spread + fees", (s) => usd0(s.fees)], ["First target hit", (s) => pct(s.t1Hit)], ["Avg time", (s) => mins(s.avgMin)],
];

export default function StatTable({ rows, grand, cost, name, utc }: { rows: SRow[]; grand: number; cost: boolean; name: string; utc: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const st = rows.map((r) => ({ r, s: statOf(r.ts, grand, cost) }));
  const csv = () => csvDownload(name, ["row", ...COLS.map((c) => c[0])], st.map(({ r, s }) => [r.label, ...COLS.map((c) => c[1](s))]));
  return <div>
    <div className="gd-tbar"><span className="gd-sub">Tap a row for its trades · grey = fewer than {FEW} trades</span><CsvButton onClick={csv} /></div>
    <div className="gd-table-wrap gd-sticky"><table className="gd-table gd-stat"><thead><tr><th></th>{COLS.map((c) => <th key={c[0]}>{c[0]}</th>)}</tr></thead>
      <tbody>{st.map(({ r, s }) => <Fragment key={r.k}>
        <tr className={`${s.n < FEW ? "gd-few" : ""} ${r.total ? "gd-total" : ""} gd-click`} onClick={() => setOpen(open === r.k ? null : r.k)} aria-expanded={open === r.k}>
          <td>{r.col && <i className="gd-sq" style={{ background: r.col }} />}{r.label}{s.n < FEW ? <small className="gd-fewtag"> few trades</small> : null}</td>
          {COLS.map((c) => <td key={c[0]} className={c[2] ? tone(c[2](s)) : ""}>{c[1](s)}</td>)}</tr>
        {open === r.k && <tr className="gd-open-row"><td colSpan={COLS.length + 1}><TradeList ts={r.ts} utc={utc} /></td></tr>}
      </Fragment>)}</tbody></table></div>
  </div>;
}

export function TradeList({ ts, utc }: { ts: CT[]; utc: boolean }) {
  const [n, setN] = useState(25);
  const xs = [...ts].sort((a, b) => b.t0 - a.t0);
  if (!xs.length) return <p className="gd-empty">No trades.</p>;
  return <div className="gd-tlist">
    <table className="gd-table"><thead><tr><th>Entry (PKT)</th>{utc ? <th>UTC</th> : null}<th>Play</th><th>Chart</th><th>Side</th><th>Lot</th><th>Exit (PKT)</th><th>Result</th></tr></thead>
      <tbody>{xs.slice(0, n).map((t) => <tr key={`${t.r.tk ?? t.r.key}|${t.t0}`}><td>{dayP(t.t0)} {hmP(t.t0)}</td>{utc ? <td>{new Date(t.t0).toISOString().slice(5, 16).replace("T", " ")}</td> : null}
        <td><i className="gd-sq" style={{ background: PLAY_COL[t.play] }} />{SHORT[t.play]}</td><td>{tfName(t.tf)}</td><td>{t.dir === 1 ? "buy" : "sell"}</td><td>{lots(t.lot)}</td><td>{dayP(t.x)} {hmP(t.x)}</td><td className={tone(t.v)}>{sg0(t.v)}</td></tr>)}</tbody></table>
    {xs.length > n && <button type="button" className="gd-more" onClick={(e) => { e.stopPropagation(); setN(n + 100); }}>Show more ({xs.length - n} left)</button>}
  </div>;
}
