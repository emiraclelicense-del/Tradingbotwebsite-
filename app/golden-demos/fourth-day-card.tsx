"use client";
// 2 Jan 2027 (team note): the lot card "Fourth day" on the pages of Golden Grid and Golden Harvest: which side is late today and the three days it
// was read from, and every trade it changed with the lot before and after (fourth-day.ts)
import { useMemo, useState } from "react";
import type { GoldenData } from "./engine";
import { cardDay, FD_SET, fdRows, lateDays, lateSide, lateWord } from "./fourth-day";
import type { STrade } from "./planner";

const PLAY = ["Bounce", "Break", "Rebound", "Reclaim"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pkt = (min: number) => { const d = new Date((min + 300) * 60000).toISOString(); return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(11, 16)}`; };
const dayOf = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const tfName = (tf: string) => { const n = Number(tf); return n >= 60 && n % 60 === 0 ? `H${n / 60}` : `M${tf}`; };
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

export default function FourthDayCard({ T, d1, on, label, line }: { T: STrade[]; d1: GoldenData["d1"]; on: boolean; label: string; line: string }) {
  const rows = useMemo(() => fdRows(T), [T]), [n, setN] = useState(20), [now] = useState(() => Date.now());
  const day = cardDay(now), late = useMemo(() => lateSide(d1, day), [d1, day]);
  if (!on && !rows.length) return null;
  return <section className="table-card gm-lotcard"><div className="table-title"><h2>Fourth day</h2><span className="tv-title-right">{label} · {line} · {rows.length.toLocaleString("en-US")} trades changed · times PKT</span></div>
    <p className="gm-plan-note gm-hv-note"><b>{dayOf(day)}: late side {late.side ? <span className={late.side > 0 ? "positive" : "negative"}>{lateWord(late.side)}</span> : "none"}</b> ({late.days.length ? lateDays(late) : "the daily prices are not read yet"}).{on ? "" : " The card is off now."} When the last {FD_SET.days} finished trading days all closed in one direction, a trade of that side entered from {hh(FD_SET.from)} up to, not including, {hh(FD_SET.to)} PKT gets its lot x{FD_SET.x}. No trade is skipped, no stop and no exit changes.</p>
    {!rows.length ? <p className="gm-plan-note">No trade changed in this period.</p> : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Entry</th><th>Trade</th><th>Lot before</th><th>Lot after</th><th>The three days before</th></tr></thead>
      <tbody>{rows.slice(0, n).map((r) => <tr key={`${r.key}|${r.s0}`}><td>{pkt(r.s0)}</td><td><b>{PLAY[r.play]} {tfName(r.tf)}</b> {r.dir === 1 ? "buy" : "sell"}{r.run ? <span className="entry-sub">open</span> : null}</td><td>{r.was.toFixed(2)}</td><td><b>{r.lot.toFixed(2)}</b></td><td>{lateDays(lateSide(d1, r.day))}</td></tr>)}</tbody></table></div>}
    {rows.length > n && <p className="gm-plan-note"><button type="button" onClick={() => setN(n + 100)}>Show more</button></p>}
  </section>;
}
