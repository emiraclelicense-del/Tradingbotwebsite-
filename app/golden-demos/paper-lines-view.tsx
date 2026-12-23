"use client";
// 23 Dec paper lines T2 / RM / TG (the team's note): the state of the day with the TG light (top of the board), and under each
// line its trades, won and lost, the total with and without them, by state and by day. Paper only: no trade changes.
import type { PpDay } from "./engine";
import { PP_NAME, PP_WHAT, STATES, STATE_WHAT, type PpFigures, type PpKey } from "./paper-lines";
import { tradingDayOf } from "../trading-day";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v < 0 ? "-" : "+"}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const cls = (v: number) => (v > 0.5 ? "positive" : v < -0.5 ? "negative" : "");
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 1000) / 10}%`);
const labTxt = (l: number | null) => (l == null ? "not known" : l > 0 ? "up" : l < 0 ? "down" : "equal");

// the state of a trading day and its TG light, read once at its start
export function DayStateBar({ days, day = tradingDayOf(Date.now()), className = "gm-plan-what" }: { days: Record<string, PpDay>; day?: string; className?: string }) {
  const s = days[day];
  if (!s) return <p className={className}><b>State of the day</b> · {dayName(day)}: not read yet</p>;
  const h4 = s.e20 == null || s.e50 == null ? "H4 not known" : `H4 EMA 20 ${s.e20.toFixed(2)} ${s.h4 && s.h4 > 0 ? "over" : s.h4 && s.h4 < 0 ? "under" : "on"} EMA 50 ${s.e50.toFixed(2)}`;
  return <p className={className} title="read once at the start of the trading day (17:00 New York); it changes no trade">
    <b>State of the day</b> · {dayName(day)}: <b>{s.state ?? "not known"}</b>{s.state ? ` (${STATE_WHAT[s.state]})` : ""} · daily label {labTxt(s.lab)} · {h4}
    {" · "}<b className={s.tg.on ? "negative" : ""}>TG light {s.tg.on ? "ON" : "off"}</b> ({pct(s.tg.pct)} of {s.tg.n} taken trades of the last 3 trading days reached the first target){" · "}<i>paper only</i></p>;
}

// one paper line: its figures for the period, by state and by day (the TG line also with the three readings of each day)
export function PaperLineTables({ P, k, on = false }: { P: PpFigures; k: PpKey; on?: boolean }) {
  const L = P.lines[k], T = L.total, withT = P.total.usd, without = withT - T.usd;
  const stRows = [...STATES, "not known"].map((st) => ({ st, d: P.days.filter((x) => (x.state ?? "not known") === st).length, a: L.states.get(st), all: P.stateTotal.get(st) })).filter((x) => x.d || x.a);
  return <details className="gm-nyl"><summary>{PP_NAME[k]}: every day with and without, and by state · {T.n.toLocaleString("en-US")} {T.n === 1 ? "trade" : "trades"} marked{on ? " (on: a what-if)" : " (paper)"}</summary>
    <p className="gm-swline">{PP_WHAT[k]} · Golden Map at the lot used, after the $17 cost · marked {T.n} ({T.won} won / {T.lost} lost), their total <b className={cls(T.usd)}>{sg0(T.usd)}</b> · the period with them {usd0(withT)}, without them <b>{usd0(without)}</b> (change {sg0(-T.usd)})</p>
    <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>State</th><th>Days</th><th>Trades marked</th><th>Won / lost</th><th>Their total</th><th>Total with</th><th>Without</th></tr></thead>
      <tbody>{stRows.map((x) => { const a = x.a ?? { n: 0, won: 0, lost: 0, usd: 0 }, w = x.all?.usd ?? 0; return <tr key={x.st}><td>{x.st}</td><td>{x.d}</td><td>{a.n}</td><td>{a.won} / {a.lost}</td><td className={cls(a.usd)}>{sg0(a.usd)}</td><td className={cls(w)}>{usd0(w)}</td><td className={cls(w - a.usd)}>{usd0(w - a.usd)}</td></tr>; })}</tbody></table></div>
    <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>State</th>{k === "tg" || k === "all" ? <><th>TG light</th><th>First target, last 3 days</th></> : <th>Label</th>}<th>Trades marked</th><th>Won / lost</th><th>Their total</th><th>Day with</th><th>Without</th></tr></thead>
      <tbody>{P.days.map((x) => { const a = L.days.get(x.day) ?? { n: 0, won: 0, lost: 0, usd: 0 };
        return <tr key={x.day}><td>{dayName(x.day)}</td><td>{x.state ?? "—"}</td>{k === "tg" || k === "all" ? <><td className={x.tg.on ? "negative" : ""}>{x.tg.on ? "ON" : "off"}</td><td>{pct(x.tg.pct)} of {x.tg.n}</td></> : <td>{labTxt(x.lab)}</td>}
          <td>{a.n || "—"}</td><td>{a.n ? `${a.won} / ${a.lost}` : "—"}</td><td className={cls(a.usd)}>{a.n ? sg0(a.usd) : "—"}</td><td className={cls(x.total)}>{usd0(x.total)}</td><td className={cls(x.total - a.usd)}>{usd0(x.total - a.usd)}</td></tr>; })}</tbody></table></div>
  </details>;
}
