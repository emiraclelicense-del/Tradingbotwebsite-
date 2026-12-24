"use client";
// Golden Breakout (24 Dec note, C2): every breakout of the period, also the ones not taken with their points - level, side, entry,
// edge, stop, points a-f, the Golden Grid point, the exit and R - kept from 26 Oct. Above the rows: total R, share won, the longest
// losing run and the deepest fall in R (the taken breakouts that closed, in the order they closed).
import { useMemo, useState } from "react";
import { BO_LEVELS, BO_MARKS, boMarks, boStats, type BoRow } from "../golden-breakout/breakout";
import { BUY_COL, SELL_COL } from "./model";
import { Card, Tile, dayP, hmP, hmU, tone } from "./ui";

const px = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(2));
const rTxt = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)} R`);
const WHY: Record<string, string> = { trend: "trend against", points: "under 5 points", "no candle": "no candle to enter", "4 open on the side": "4 open on the side" };

export default function Breakouts({ rows, from, to, label, utc }: { rows: BoRow[] | undefined; from: number; to: number; label: string; utc: boolean }) {
  const [all, setAll] = useState(false);
  const inP = useMemo(() => (rows ?? []).filter((r) => r.t * 1000 >= from && r.t * 1000 < to), [rows, from, to]);
  const st = useMemo(() => boStats(inP), [inP]);
  if (!rows) return null;
  const shown = (all ? inP : inP.filter((r) => r.taken)).slice().reverse();
  const tm = (s: number) => { const t = s * 1000; return `${dayP(t)} ${hmP(t)}${utc ? ` (${hmU(t)} UTC)` : ""}`; };
  const open = inP.filter((r) => r.taken && r.x == null).length;
  return <Card title={<>Golden Breakout · every breakout · {label}</>} sub="New York time with DST for the rule, PKT here · points a-f on closed candles + the Golden Grid point, taken with 5 or more and the H1 trend (EMA 50 / 200) on its side · R after the $17 cost a lot">
    <div className="gd-tiles gd-tiles-4">
      <Tile label="Total R" value={<span className={tone(st.total)}>{rTxt(st.n ? st.total : null)}</span>} note={`${st.n} closed${open ? ` · ${open} open` : ""}`} />
      <Tile label="Share won" value={st.n ? `${(st.won * 100).toFixed(0)}%` : "—"} note={`${Math.round(st.won * st.n)} of ${st.n}`} />
      <Tile label="Longest losing run" value={String(st.losingRun)} note="breakouts in a row" />
      <Tile label="Deepest fall" value={st.fall < 0 ? <span className="gd-neg">{rTxt(st.fall)}</span> : "none"} note="in R, from a high of the running total" />
    </div>
    <p className="gd-sub">{inP.filter((r) => r.taken).length} taken · {inP.filter((r) => !r.taken).length} not taken{" "}
      <button type="button" className="gd-tag-btn" aria-pressed={all} onClick={() => setAll(!all)}>{all ? "Show the taken only" : "Show the ones not taken too"}</button></p>
    <div className="gd-table-wrap"><table className="gd-table"><thead><tr>
      <th>Signal (PKT)</th><th>Level</th><th>Side</th><th>Entry</th><th>Edge</th><th>Stop</th>
      {BO_MARKS.map((m, i) => <th key={m} title={m}>{"abcdef"[i]}</th>)}<th title="the Golden Grid point">Grid</th><th>Points</th><th>Exit</th><th>R</th></tr></thead>
      <tbody>{shown.length ? shown.map((r) => { const mk = boMarks(r.m);
        return <tr key={r.key} className={r.taken ? "" : "gd-dim"}>
          <td>{tm(r.t)}</td><td>{BO_LEVELS[r.lv]}</td><td><i className="gd-dot" style={{ background: r.s === 1 ? BUY_COL : SELL_COL }} />{r.s === 1 ? "buy" : "sell"}</td>
          <td>{px(r.e)}</td><td>{px(r.s === 1 ? r.up : r.lo)}</td><td title="the first stop: 0.15 day range inside the edge">{px(r.st)}</td>
          {mk.map((x, i) => <td key={i} title={BO_MARKS[i]}>{x ? "✓" : "·"}</td>)}<td>{r.gp > 0 ? "+1" : r.gp < 0 ? "−1" : "0"}</td><td><b>{r.pts}</b></td>
          <td>{!r.taken ? <small className="gd-sub">not taken: {WHY[r.why] ?? r.why}</small> : r.x == null ? <>open · stop now {px(r.sn)}</> : <>{tm(r.x)} · {r.xw === "end" ? "16:45" : "stop"} {px(r.xp)}</>}</td>
          <td><b>{r.taken ? rTxt(r.R) : "—"}</b></td></tr>; })
        : <tr><td colSpan={16} className="gd-empty">No breakout in {label.toLowerCase()}.</td></tr>}</tbody></table></div>
    <p className="gd-sub">Points: {BO_MARKS.map((m, i) => `${"abcdef"[i]}) ${m}`).join(" · ")} · Grid: +1 when taken Golden Grid trades of the 6 hours before are on the side and none against, −1 when any is against.</p>
  </Card>;
}
