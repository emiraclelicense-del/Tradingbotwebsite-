"use client";
// 2 Jan 2027 (team note, file 2): the card "Room rule" on the Golden Harvest page: the Ladder line of the $50,000 account card, its stop line, the room
// now and the factor of the next lot, and every trade the rule made smaller or did not place, newest first (room.ts)
import { useMemo, useState } from "react";
import { acctLine, HV_SPEC } from "./acct-lines";
import type { FourData } from "./four";
import type { PTrade } from "./planner";
import { roomRows, ROOM_SET, roomWord } from "./room";

const PLAY = ["Bounce", "Break", "Rebound", "Reclaim", "Golden Breakout"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pkt = (min: number) => { const d = new Date((min + 300) * 60000).toISOString(); return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(11, 16)}`; };
const LV = ["day level", "New York level", "4-hour level"];
const tfName = (key: string, play: number) => { const tf = key.split("|")[2] ?? ""; if (play === 4) return LV[Number(tf)] ?? ""; const n = Number(tf); return !n ? "" : n >= 60 && n % 60 === 0 ? `H${n / 60}` : `M${tf}`; };
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export default function RoomCard({ trades, four, on, sized, label }: { trades: PTrade[]; four: FourData | null | undefined; on: boolean; sized: boolean; label: string }) {
  const L = useMemo(() => (trades.some((t) => t.rm) ? acctLine(trades, HV_SPEC, "ladder", four) : null), [trades, four]), rows = useMemo(() => (L ? roomRows(L) : []), [L]), [n, setN] = useState(20);
  if (!on && !L) return null;
  const R = L?.room ?? null, out = rows.filter((r) => r.why).length;
  return <section className="table-card gm-lotcard"><div className="table-title"><h2>Room rule</h2><span className="tv-title-right">{label} · the Ladder line of the $50,000 account card · {rows.length - out} trades with a smaller lot, {out} not placed · times PKT</span></div>
    {R ? <p className="gm-plan-note gm-hv-note"><b>Stop line {usd(R.line)} · room now {R.room.toFixed(2)}% ({usd(R.usd)}) · lot factor <span className={R.f < 1 ? "negative" : "positive"}>{R.f.toFixed(3)}</span>{R.f < 1 ? `, ${roomWord(R.f)}` : ""}</b> (closed balance {usd(R.bal)}, equity {usd(R.eq)}, highest closed balance {usd(R.hi)}; open trades at their stops {usd(R.open)} of {usd(Math.max(0, ((R.room - ROOM_SET.keep) / 100) * R.hi))}).</p>
      : <p className="gm-plan-note gm-hv-note"><b>{on ? "No trade in this period yet." : "The rule is off now: the 7% side limit and the stop line 10% under the highest closed balance hold."}</b></p>}
    <p className="gm-plan-note">Stop line = the higher of {usd(ROOM_SET.floor)} and {ROOM_SET.pct * 100}% under the highest closed balance. Room = the lower of closed balance and equity, less the stop line, in % of the highest closed balance. From {ROOM_SET.full}% room on every lot is full, under it x (room / {ROOM_SET.full})^{ROOM_SET.pow}, and a lot under 0.01 is not placed (a Golden Breakout is placed with 0.01). All open trades with the new one may lose at most the room less {ROOM_SET.keep}% at their stops, in place of the 7% side limit.{sized ? ` Every lot of this line is x ${ROOM_SET.size} while the rule is on.` : ""} The demo account reads its own balance, equity and highest closed balance, so its lot can differ.</p>
    {!rows.length ? <p className="gm-plan-note">No lot was made smaller and no trade was left out in this period.</p> : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Entry</th><th>Trade</th><th>Room</th><th>Factor</th><th>Lot before</th><th>Lot</th><th>Open trades + this one at the stops</th><th>Limit</th></tr></thead>
      <tbody>{rows.slice(0, n).map((r) => <tr key={`${r.key}|${r.s0}`}><td>{pkt(r.s0)}</td><td><b>{PLAY[r.play]} {tfName(r.key, r.play)}</b> {r.dir === 1 ? "buy" : "sell"}</td><td>{r.room.toFixed(2)}%<span className="entry-sub">{usd(r.usd)}</span></td><td>{r.f.toFixed(3)}</td><td>{r.was.toFixed(2)}</td>
        <td>{r.why ? <><b className="negative">not placed</b><span className="entry-sub">{r.why}</span></> : <b>{r.lot.toFixed(2)}</b>}</td><td>{usd(r.open)} + {usd(r.own)}<span className="entry-sub">= {usd(r.open + r.own)}</span></td><td>{usd(r.limit)}</td></tr>)}</tbody></table></div>}
    {rows.length > n && <p className="gm-plan-note"><button type="button" onClick={() => setN(n + 100)}>Show more</button></p>}
  </section>;
}
