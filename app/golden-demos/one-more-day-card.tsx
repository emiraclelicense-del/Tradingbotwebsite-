"use client";
// 2 Jan 2027 (team note, part B): the card "One more day for strong trades" on a product's page: what this evening asks of a trade (usual day,
// daily trend, next session) and every trade kept over 16:45 New York, newest first (one-more-day.ts)
import { useMemo, useState } from "react";
import type { GoldenData } from "./engine";
import { cardDay } from "./fourth-day";
import { keepDay, omdRows, OMD_SET, omdWhy } from "./one-more-day";
import type { STrade } from "./planner";

const PLAY = ["Bounce", "Break", "Rebound", "Reclaim", "Golden Breakout"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pkt = (min: number) => { const d = new Date((min + 300) * 60000).toISOString(); return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(11, 16)}`; };
const dayOf = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const LV = ["day level", "New York level", "4-hour level"];
const tfName = (key: string, play: number) => { const tf = key.split("|")[2] ?? ""; if (play === 4) return LV[Number(tf)] ?? ""; const n = Number(tf); return !n ? "" : n >= 60 && n % 60 === 0 ? `H${n / 60}` : `M${tf}`; };
const usd = (v: number) => `${v < 0 ? "-" : "+"}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function OneMoreDayCard({ T, d1, on, label, line, grid = false }: { grid?: boolean; T: STrade[]; d1: GoldenData["d1"]; on: boolean; label: string; line: string }) {
  const rows = useMemo(() => omdRows(T), [T]), [n, setN] = useState(20), [now] = useState(() => Date.now());
  const day = cardDay(now), K = useMemo(() => keepDay(d1, day), [d1, day]), extra = rows.reduce((a, r) => a + (r.extra ?? 0), 0), held = rows.filter((r) => r.open).length;
  if (!on && !rows.length) return null;
  return <section className="table-card gm-lotcard"><div className="table-title"><h2>One more day for strong trades</h2><span className="tv-title-right">{label} · {line} · {rows.length.toLocaleString("en-US")} trades kept{held ? `, ${held} still open` : ""} · extra time {usd(extra)} · times PKT</span></div>
    <p className="gm-plan-note gm-hv-note"><b>{dayOf(day)}: {!K ? "the daily prices are not read yet" : !K.opens ? "nothing is kept this evening (no session follows, or the day ends early)" : K.trend === 0 ? "nothing is kept this evening (the daily trend is flat)"
      : <>a <span className={K.trend > 0 ? "positive" : "negative"}>{K.trend > 0 ? "buy" : "sell"}</span> with {(OMD_SET.profit * K.dr).toFixed(2)} dollars or more in front at 16:45 New York stays</>}</b>{K ? <> (usual day {K.dr.toFixed(2)}; last finished day closed at {K.close.toFixed(2)}, the average of {OMD_SET.days} days is {K.avg.toFixed(2)}).</> : "."}{on ? "" : " The card is off now: nothing new is kept."} What stays: the open part of a trade, half of a Golden Breakout. Its stop is {OMD_SET.trail} of a usual day behind the best price since then, at the latest it leaves at 16:45 New York of the next trading day. The result of the extra time is booked on the day it leaves; the broker&apos;s interest for the night is not in these figures.</p>
    {!rows.length ? <p className="gm-plan-note">No trade was kept in this period.</p> : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Entry</th><th>Trade</th><th>Lot kept</th><th>Entry price</th><th>Price at 16:45</th><th>Stop</th><th>Left</th><th>Extra time</th></tr></thead>
      <tbody>{rows.slice(0, n).map((r) => <tr key={`${r.key}|${r.s0}`}><td>{pkt(r.s0)}</td><td><b>{PLAY[r.play]} {tfName(r.key, r.play)}</b> {r.dir === 1 ? "buy" : "sell"}</td><td>{r.lot.toFixed(2)}{r.whole - r.lot > 0.004 ? <span className="entry-sub">of {r.whole.toFixed(2)}</span> : null}</td><td>{r.e.toFixed(2)}</td><td>{r.p0.toFixed(2)}</td><td>{r.stop.toFixed(2)}</td>
        <td>{r.open ? <b>still open</b> : <>{pkt(r.m)} at {r.px.toFixed(2)}<span className="entry-sub">{omdWhy(r)}</span></>}</td><td className={r.extra == null ? "" : r.extra > 0 ? "positive" : r.extra < 0 ? "negative" : ""}>{r.extra == null ? "—" : usd(r.extra)}</td></tr>)}</tbody></table></div>}
    {rows.length > n && <p className="gm-plan-note"><button type="button" onClick={() => setN(n + 100)}>Show more</button></p>}
  </section>;
}
