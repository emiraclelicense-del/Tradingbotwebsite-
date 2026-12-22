"use client";
// Golden Dashboard, Switches tab (Kaiser 22 Dec item 6): every Golden Grid switch with its on / off, what it did today, in the period
// chosen and live since 26 Oct (trades skipped, taken or changed, and the money: Golden Map after the $17 cost, at the lot used; an
// off switch = what it would have done, paper), and the switch log (when each switch was turned on or off on the website). The
// six-year back-test files hold the versions' switches only, so the Golden Grid switches have no six-year figure.
import { GRID_SW, SWITCH_LOG } from "../golden-demos/engine";
import { tradingDayOf } from "../trading-day";
import type { G } from "./model";
import { Card, tone } from "./ui";

const k1 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => { const t = new Date(iso); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)} UTC`; };
// what a line counts: skipped trades (default), trades taken, a lot change, an exit / label change
const TAKE = new Set([8, 9, 16]), LOT = new Set([1, 7, 18]), EXIT = new Set([12, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 33, 34, 35, 36, 37, 42, 43, 44]);
const kindOf = (k: number) => (TAKE.has(k) ? "taken" : LOT.has(k) ? "lot changed" : EXIT.has(k) ? "changed" : "skipped");
type Agg = { n: number; usd: number; won: number; lost: number };
// the switch of each line (engine fourTable, FOUR_LINES 0-42); null = a paper line with no switch of its own
const LINE_SW: (string | null)[] = ["s1", "s2", "s3", "s4", "s5a", "s5b", "s6a", "s6b", "s6c", "t4r", "v1s", "n1", "q1", "dtp", "gbl", "bba", "nyr", "a1s", "b24",
  "qa", "qa4", "qb", "qc", "qd", "qe", "sc", "scF", "bt", null, null, "wsw", "na11", null, null, null, "rt", null, null, "nyl", null, null, null, "rtc", "md", "gm"];
// the Golden Grid switches with no line of their own
const MORE_SW: [string, string][] = [["v1", "Golden Flow V1 (Reclaim)"], ["sw", "New switches B / C / D / E"], ["zl", "Reclaim lot by zone size"], ["c1", "C1 trend day (Reclaim M1-M6)"],
  ["sc15", "Second close · the $15 line"], ["btL", "Bounce target · the $7 lock"]];
const DEF = GRID_SW as unknown as Record<string, boolean>;

export default function GridSwitches({ g, from, to, label, sw = {}, onSw, onReset }: { g: G; from: string; to: string; label: string; sw?: Record<string, boolean>; onSw?: (k: string, v: boolean) => void; onReset?: () => void }) {
  const nSw = Object.keys(sw).length, isOn = (k: string) => (k in sw ? sw[k] : DEF[k]);
  // a switch's on / off button (a what-if for this page: every Golden Grid figure of the dashboard follows it; not saved)
  const tog = (k: string | null, on: boolean, paper = true) => {
    const changed = k != null && k in sw, txt = on ? "On" : k == null ? "Paper" : paper ? "Off · paper" : "Off";
    if (k == null || !onSw) return <span className={`gd-pill gd-pill-${on ? "good" : "off"}`}>{txt}</span>;
    return <button type="button" className={`gd-pill gd-pill-${on ? "good" : "off"} gd-sw-tog${changed ? " gd-sw-chg" : ""}`} aria-pressed={on} title={`${on ? "Turn off" : "Turn on"}${changed ? ` (the page has it ${DEF[k] ? "on" : "off"})` : ""}`} onClick={() => onSw(k, !on)}>{txt}{changed ? " ✎" : ""}</button>;
  };
  const T = g.fourTable, today = tradingDayOf(Date.now());
  const z = (): Agg[] => T.lines.map(() => ({ n: 0, usd: 0, won: 0, lost: 0 }));
  const sumOf = (pick: (d: string) => boolean) => { const o = z(); for (const [d, a] of T.days) if (pick(d)) a.forEach((x, k) => { o[k].n += x.n; o[k].usd += x.usd; o[k].won += x.won; o[k].lost += x.lost; }); return o; };
  const tod = sumOf((d) => d === today), per = sumOf((d) => d >= from && d <= to);
  const cell = (a: Agg, k: number) => (a.n ? <><b className={tone(a.usd)}>{k1(a.usd)}</b><small> {a.n} {kindOf(k)}</small></> : <span className="gd-sub">—</span>);
  return <>
    <Card title="Golden Grid switches" sub={<>what each switch did · Golden Map after the $17 cost, at the lot used · an off switch shows what it would have done (paper) · period: {label} · click On / Off to turn a switch: every Golden Grid figure of this dashboard follows (a what-if, not saved)</>}
      right={nSw > 0 && onReset ? <button type="button" className="gd-csv" onClick={onReset}>Reset ({nSw} changed)</button> : undefined}>
      <div className="gd-vtable"><table><thead><tr><th>Switch</th><th>State</th><th>Today</th>{label !== "Today" && <th>{label}</th>}<th>Live since 26 Oct</th><th>6 years</th></tr></thead>
        <tbody>{T.lines.map((l, k) => <tr key={l}><td data-l="Switch">{l}</td>
          <td data-l="State">{tog(LINE_SW[k], T.on[k])}</td>
          <td data-l="Today">{cell(tod[k], k)}</td>{label !== "Today" && <td data-l={label}>{cell(per[k], k)}</td>}<td data-l="Live">{cell(T.total[k], k)}</td><td data-l="6 years"><span className="gd-sub">—</span></td></tr>)}</tbody></table></div>
      {onSw && <div className="gd-sw-more"><span className="gd-sub">Other switches:</span>{MORE_SW.map(([k, n]) => <span key={k} className="gd-sw-more-i">{n} {tog(k, isOn(k), false)}</span>)}</div>}
      <p className="gd-sub gd-vnote">Skipped: the skipped trades&apos; result, sign turned (a loss skipped = saved, +). Taken: what the trades it takes made. Changed: the new exit or Golden Map label minus the old. {T.nr.sc + T.nr.bt > 0 ? `${T.nr.sc + T.nr.bt} trades the second close / Bounce target replay could not reproduce are kept as they are. ` : ""}The six-year back-test files have the versions&apos; switches only (above), not these.</p>
    </Card>
    <Card title="Switch log (website)" sub="when each Golden Grid / Harvest switch was turned on or off on the website">
      <div className="gd-vtable"><table><thead><tr><th>When</th><th>Where</th><th>Switch</th><th>To</th><th>Note</th></tr></thead>
        <tbody>{[...SWITCH_LOG].reverse().map((s, i) => <tr key={i}><td data-l="When">{when(s.at)}</td><td data-l="Where">{s.where}</td><td data-l="Switch">{s.sw}</td>
          <td data-l="To"><span className={`gd-pill gd-pill-${s.to === "on" ? "good" : s.to === "off" ? "bad" : "off"}`}>{s.to}</span></td><td data-l="Note">{s.note}</td></tr>)}</tbody></table></div>
    </Card>
  </>;
}
