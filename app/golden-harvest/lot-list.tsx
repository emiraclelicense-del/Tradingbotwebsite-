"use client";
// 2 Jan 2027 (team note): the four lot cards of Golden Harvest and Golden Grid, trade by trade: what each card read at the entry, the lots open on that side with
// the limit of the day, and the factor each card gave (lot-cards.ts)
import { useMemo, useState } from "react";
import { ageText, GRID_LIMITS, LOT_KEYS, LOT_NAME, LOT_SET, lotRows, type LotKey } from "../golden-demos/lot-cards";
import type { STrade } from "../golden-demos/planner";

const PLAY = ["Bounce", "Break", "Rebound", "Reclaim"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pkt = (min: number) => { const d = new Date((min + 300) * 60000).toISOString(); return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(11, 16)}`; };
const tfName = (tf: string) => { const n = Number(tf); return n >= 60 && n % 60 === 0 ? `H${n / 60}` : `M${tf}`; };
const fx = (v: number | undefined) => (v == null ? "—" : `x${Math.round(v * 1e4) / 1e4}`);
const usd = (v: number) => `$${v.toLocaleString("en-US")}`;

export default function LotList({ T, on, label, line, grid = false }: { grid?: boolean; T: STrade[]; on: Partial<Record<LotKey, boolean>>; label: string; line: string }) {
  const rows = useMemo(() => lotRows(T), [T]), [n, setN] = useState(30), L = grid ? GRID_LIMITS : LOT_SET.limits;
  const any = LOT_KEYS.some((k) => on[k]); if (!any && !rows.length) return null;
  return <section className="table-card gm-lotcard"><div className="table-title"><h2>Lot cards with a guard, trade by trade</h2><span className="tv-title-right">{label} · {line} · {rows.length.toLocaleString("en-US")} trades · times PKT</span></div>
    <p className="gm-plan-note gm-hv-note">A lot is raised only while fewer lots are open on that side than the limit: {L.map(([b, k], i) => `${k} lots ${i === 0 ? `under ${usd(L[1][0])}` : i < L.length - 1 ? `from ${usd(b)}` : `from ${usd(b)} up`}`).join(", ")} (the closed balance at the start of the trading day). Without room every raise is x1, a smaller lot stays. {LOT_KEYS.filter((k) => !on[k]).length ? `Off now: ${LOT_KEYS.filter((k) => !on[k]).map((k) => LOT_NAME[k]).join(", ")}.` : ""}</p>
    {!rows.length ? <p className="gm-plan-note">No trade in this period.</p> : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Entry</th><th>Trade</th><th>Place in 24 hours</th><th>Breakouts open</th><th>4-hour turn</th><th>Lots open / limit</th><th>24-hour lot</th><th>Three breakouts</th><th>4-hour MACD</th><th>With room</th><th>Lot</th></tr></thead>
      <tbody>{rows.slice(0, n).map((r) => <tr key={`${r.key}|${r.s0}`}><td>{pkt(r.s0)}</td><td><b>{PLAY[r.play]} {tfName(r.tf)}</b> {r.dir === 1 ? "buy" : "sell"}{r.run ? <span className="entry-sub">open</span> : null}</td><td>{r.p == null ? "—" : r.p.toFixed(2)}</td><td>{r.n}</td>
        <td>{r.s ? <>{r.s > 0 ? "up" : "down"}<span className="entry-sub">{ageText(r.age)} before</span></> : "—"}</td><td>{r.open.toFixed(2)} / {r.limit}<span className="entry-sub">{r.open < r.limit ? "room" : "no room"}</span></td>
        <td>{fx(r.f.r24)}</td><td>{r.f.bo3 == null ? "—" : r.f.bo3 > 1 ? `x${LOT_SET.bo3.x} in all` : "no room"}</td><td>{fx(r.f.m4l)}</td><td>{fx(r.f.gx)}</td><td><b>{r.lot.toFixed(2)}</b></td></tr>)}</tbody></table></div>}
    {rows.length > n && <p className="gm-plan-note"><button type="button" onClick={() => setN(n + 100)}>Show more</button></p>}
  </section>;
}
