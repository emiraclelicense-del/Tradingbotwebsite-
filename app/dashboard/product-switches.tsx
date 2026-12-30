"use client";
// Golden Dashboard, Switches tab (user 22 Dec: the switches of each product): every switch with its state on the Golden Grid (its
// own board), Golden Signals (the lists' fixed switches, report.ts) and Golden Harvest (its own board, acting on its Golden Grid
// trades only; its signal and test trades follow the Golden Signals lists), the product chosen above marked. On Golden Harvest
// also its with / without figures of the 22 Dec changes, worked out on request (the same code as the Golden Harvest page).
import { useMemo, useState } from "react";
import type { GoldenData } from "../golden-demos/engine";
import { HV_CHANGES, hvSw, hvGolden, hvRecord, hvStats, hvTier, hvWithout } from "../golden-harvest/harvest";
import { planSources } from "../golden-signals/report";
import type { Product } from "./model";
import { BOARD_PRODUCTS, board, boardLines, type BoardFam, type BoardState } from "../switch-cards/board";
import type { CardProduct } from "../switch-cards/list";
import { Card, tone } from "./ui";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;

const PILL: Record<BoardState, [string, string]> = { on: ["good", "On"], off: ["off", "Off"], paper: ["warn", "Paper"], "not used": ["off", "not used"] };
const NAME: Record<CardProduct, string> = { grid: "Golden Grid", signals: "Golden Signals", harvest: "Golden Harvest" };
const PROD_OF: Record<CardProduct, Product> = { grid: "grid", signals: "signals", harvest: "harvest" };

export default function ProductSwitches({ product, data, loading, gridSw = {} }: { product: Product; data: GoldenData; loading: boolean; gridSw?: Record<string, boolean> }) {
  // 23 Dec open list A1-A2: the board's layout after the clean-up (switch-cards/board.ts), the same rows as the connector
  const B = useMemo(() => board(gridSw, data.qsw, data.swl), [gridSw, data.qsw, data.swl]), all = boardLines(B);
  const count = (p: CardProduct) => all.filter((l) => l.state[p] === "on").length;
  const pill = (s: BoardState) => <span className={`gd-pill gd-pill-${PILL[s][0]}`}>{PILL[s][1]}</span>;
  const rowsOf = (fm: BoardFam) => fm.cards.flatMap((c) => [
    ...(c.title ? [<tr key={`t${c.title}`} className="gd-sw-card"><td colSpan={4}><i>{c.title}</i> <small className="gd-sub">· one card</small></td></tr>] : []),
    ...c.lines.map((l) => { const diff = BOARD_PRODUCTS.some((p) => l.state[p] !== l.state.grid);
      return <tr key={l.k}><td data-l="Switch" style={c.title ? { paddingLeft: "1.4em" } : undefined}>{l.label}{diff && <small className="gd-sub"> · differs</small>}
        {l.parts.length > 0 && <small className="gd-sub" style={{ display: "block" }}>one switch for {l.parts.join(" + ")}</small>}
        {l.paper.map((x) => <small key={x} className="gd-sub" style={{ display: "block" }}><i>paper · </i>{x}</small>)}</td>
        {BOARD_PRODUCTS.map((p) => <td key={p} data-l={NAME[p]} className={PROD_OF[p] === product ? "gd-sw-me" : ""}>{pill(l.state[p])}{l.note?.[p] && <small className="gd-sub" style={{ display: "block" }}>{l.note[p]}</small>}</td>)}</tr>; }),
  ]);
  const head = <thead><tr><th>Switch</th>{BOARD_PRODUCTS.map((p) => <th key={p} className={PROD_OF[p] === product ? "gd-sw-me" : ""}>{NAME[p]}{PROD_OF[p] === product ? " ●" : ""}</th>)}</tr></thead>;
  const famRow = (fm: BoardFam) => <tr key={fm.fam} className="gd-sw-fam"><td colSpan={4}><b>{fm.fam}</b> <small className="gd-sub">· {fm.what}</small></td></tr>;
  const open = B.filter((f) => !f.fold), folded = B.filter((f) => f.fold);
  return <>
    <Card title="The switches of each product" sub={<>on / off / paper as each product runs now, in the board&apos;s groups after the clean-up · {BOARD_PRODUCTS.map((p) => `${NAME[p]} ${count(p)} of ${all.length} on`).join(" · ")}</>}>
      <div className="gd-vtable"><table className="gd-sw-tbl">{head}<tbody>{open.flatMap((fm) => [famRow(fm), ...rowsOf(fm)])}</tbody></table></div>
      {folded.map((fm) => <details key={fm.fam} className="gd-sw-fold"><summary><b>{fm.fam}</b> <small className="gd-sub">· {fm.what} · {fm.cards.length} switches · click to open</small></summary>
        <div className="gd-vtable"><table className="gd-sw-tbl">{head}<tbody>{rowsOf(fm)}</tbody></table></div></details>)}
      <p className="gd-sub gd-vnote">Golden Grid: the switches of its page. Golden Signals: the lists&apos; own fixed set. Golden Harvest: its own board; it acts on its Golden Grid trades only, its signal and test trades follow the Golden Signals lists. Paper = worked out and shown, not traded. The figures of each switch (On, Off, what it did, Switch on makes) are on the switch cards above.</p>
    </Card>
    {product === "harvest" && <HarvestWithout data={data} loading={loading} />}
  </>;
}

// 22 Dec item 18 on the dashboard: Harvest since 26 Oct with each change of items 14-16 undone, one at a time
function HarvestWithout({ data, loading }: { data: GoldenData; loading: boolean }) {
  const [wo, setWo] = useState<{ on: boolean; base: { profit: number; dd: number } | null; v: Record<string, { profit: number; dd: number } | null> }>({ on: false, base: null, v: {} });
  const src = useMemo(() => (loading ? null : planSources(data)), [data, loading]);
  const run = () => {
    if (!src) return;
    const hs = hvSw(data), tier = hvTier(src), full = hvStats(hvRecord(hvGolden(data, hs, "all"), src, hs), data.four, tier);
    if (!full) return;
    const base = { profit: full.st.profit, dd: full.st.eq.peak.usd }, out: Record<string, { profit: number; dd: number } | null> = {};
    setWo({ on: true, base, v: {} });
    (async () => { for (const c of HV_CHANGES) { await new Promise((r) => setTimeout(r, 30)); const R = hvWithout(data, src, hs, c), h = R ? hvStats(R, data.four, tier) : null;
      out[c.k] = h ? { profit: h.st.profit, dd: h.st.eq.peak.usd } : null; setWo({ on: true, base, v: { ...out } }); } })();
  };
  const B = wo.base;
  return <Card title="Golden Harvest · with / without each 22 Dec change" sub="since 26 Oct · its lot plan, after cost · one change undone at a time, the rest as on its board"
    right={<button type="button" className="gd-csv" onClick={run} disabled={!src}>{wo.on ? "Work out again" : "Work out"}</button>}>
    {!wo.on || !B ? <p className="gd-sub">Press Work out (about a second a line).</p>
      : <div className="gd-vtable"><table><thead><tr><th>Change</th><th>With (now)</th><th>Without</th><th>The change makes</th><th>Drawdown with / without</th></tr></thead>
        <tbody>{HV_CHANGES.map((c) => { const w = wo.v[c.k]; return <tr key={c.k}><td data-l="Change">{c.label}</td><td data-l="With" className={tone(B.profit)}>{usd0(B.profit)}</td>
          <td data-l="Without">{c.k in wo.v ? (w ? <span className={tone(w.profit)}>{usd0(w.profit)}</span> : "off on the board") : "working out…"}</td>
          <td data-l="Makes">{w ? <b className={tone(B.profit - w.profit)}>{sg0(B.profit - w.profit)}</b> : "—"}</td>
          <td data-l="Drawdown">{w ? `${usd0(B.dd)} / ${usd0(w.dd)}` : "—"}</td></tr>; })}</tbody></table></div>}
  </Card>;
}
