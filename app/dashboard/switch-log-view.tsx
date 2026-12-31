"use client";
// Golden Dashboard, Switches tab: when each switch was turned on or off on the website up to 30 Dec 2026 (the changes since then stand in
// the switch log of the board itself, switch-cards/switch-board.tsx)
import { SWITCH_LOG } from "../golden-demos/engine";
import { Card } from "./ui";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => { const t = new Date(iso); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)} UTC`; };
export default function SwitchLog() {
  const L = [...SWITCH_LOG].sort((a, b) => b.at.localeCompare(a.at));
  return <Card title="Older switch log" sub="when each switch was turned on or off on the website up to 30 December 2026. The pages count the switches as they are now on all days since 26 October 2026">
    <div className="gd-vtable"><table><thead><tr><th>When</th><th>Where</th><th>Switch</th><th>To</th><th>Note</th></tr></thead>
      <tbody>{L.map((s, i) => <tr key={i}><td data-l="When">{when(s.at)}</td><td data-l="Where">{s.where}</td><td data-l="Switch">{s.sw}</td>
        <td data-l="To"><span className={`gd-pill gd-pill-${s.to === "on" ? "good" : s.to === "off" ? "bad" : "off"}`}>{s.to}</span></td><td data-l="Note">{s.note}</td></tr>)}</tbody></table></div>
  </Card>;
}
