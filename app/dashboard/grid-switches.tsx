"use client";
// Golden Dashboard, Switches tab (Kaiser 22 Dec item 6): every Golden Grid switch with its on / off, what it did today, in the period
// chosen and live since 26 Oct (trades skipped, taken or changed, and the money: Golden Map after the $17 cost, at the lot used; an
// off switch = what it would have done, paper), and the switch log (when each switch was turned on or off on the website). The
// six-year back-test files hold the versions' switches only, so the Golden Grid switches have no six-year figure.
import { SWITCH_LOG } from "../golden-demos/engine";
import { tradingDayOf } from "../trading-day";
import type { G } from "./model";
import { Card, tone } from "./ui";

const k1 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => { const t = new Date(iso); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)} UTC`; };
// what a line counts: skipped trades (default), trades taken, a lot change, an exit / label change
const TAKE = new Set([8, 9, 16]), LOT = new Set([1, 7, 18]), EXIT = new Set([12, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
const kindOf = (k: number) => (TAKE.has(k) ? "taken" : LOT.has(k) ? "lot changed" : EXIT.has(k) ? "changed" : "skipped");
type Agg = { n: number; usd: number; won: number; lost: number };

export default function GridSwitches({ g, from, to, label }: { g: G; from: string; to: string; label: string }) {
  const T = g.fourTable, today = tradingDayOf(Date.now());
  const z = (): Agg[] => T.lines.map(() => ({ n: 0, usd: 0, won: 0, lost: 0 }));
  const sumOf = (pick: (d: string) => boolean) => { const o = z(); for (const [d, a] of T.days) if (pick(d)) a.forEach((x, k) => { o[k].n += x.n; o[k].usd += x.usd; o[k].won += x.won; o[k].lost += x.lost; }); return o; };
  const tod = sumOf((d) => d === today), per = sumOf((d) => d >= from && d <= to);
  const cell = (a: Agg, k: number) => (a.n ? <><b className={tone(a.usd)}>{k1(a.usd)}</b><small> {a.n} {kindOf(k)}</small></> : <span className="gd-sub">—</span>);
  return <>
    <Card title="Golden Grid switches" sub={<>what each switch did · Golden Map after the $17 cost, at the lot used · an off switch shows what it would have done (paper) · period: {label}</>}>
      <div className="gd-vtable"><table><thead><tr><th>Switch</th><th>State</th><th>Today</th>{label !== "Today" && <th>{label}</th>}<th>Live since 26 Oct</th><th>6 years</th></tr></thead>
        <tbody>{T.lines.map((l, k) => <tr key={l}><td data-l="Switch">{l}</td>
          <td data-l="State"><span className={`gd-pill gd-pill-${T.on[k] ? "good" : "off"}`}>{T.on[k] ? "On" : "Off · paper"}</span></td>
          <td data-l="Today">{cell(tod[k], k)}</td>{label !== "Today" && <td data-l={label}>{cell(per[k], k)}</td>}<td data-l="Live">{cell(T.total[k], k)}</td><td data-l="6 years"><span className="gd-sub">—</span></td></tr>)}</tbody></table></div>
      <p className="gd-sub gd-vnote">Skipped: the skipped trades&apos; result, sign turned (a loss skipped = saved, +). Taken: what the trades it takes made. Changed: the new exit or Golden Map label minus the old. {T.nr.sc + T.nr.bt > 0 ? `${T.nr.sc + T.nr.bt} trades the second close / Bounce target replay could not reproduce are kept as they are. ` : ""}The six-year back-test files have the versions&apos; switches only (above), not these.</p>
    </Card>
    <Card title="Switch log (website)" sub="when each Golden Grid / Harvest switch was turned on or off on the website">
      <div className="gd-vtable"><table><thead><tr><th>When</th><th>Where</th><th>Switch</th><th>To</th><th>Note</th></tr></thead>
        <tbody>{[...SWITCH_LOG].reverse().map((s, i) => <tr key={i}><td data-l="When">{when(s.at)}</td><td data-l="Where">{s.where}</td><td data-l="Switch">{s.sw}</td>
          <td data-l="To"><span className={`gd-pill gd-pill-${s.to === "on" ? "good" : s.to === "off" ? "bad" : "off"}`}>{s.to}</span></td><td data-l="Note">{s.note}</td></tr>)}</tbody></table></div>
    </Card>
  </>;
}
