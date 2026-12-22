"use client";
// Golden Dashboard, Switches tab (user 22 Dec: the switches of each product): every switch with its state on the Golden Grid (its
// own board), Golden Signals (the lists' fixed switches, report.ts) and Golden Harvest (its own board, acting on its Golden Grid
// trades only; its signal and test trades follow the Golden Signals lists), the product chosen above marked. On Golden Harvest
// also its with / without figures of the 22 Dec changes, worked out on request (the same code as the Golden Harvest page).
import { useMemo, useState } from "react";
import { GRID_SW, type GoldenData } from "../golden-demos/engine";
import { HV_CHANGES, HV_FAMILIES, HV_SW, hvGolden, hvRecord, hvStats, hvTier, hvWithout } from "../golden-harvest/harvest";
import { ALL_FILTERS as SIG_SW, planSources } from "../golden-signals/report";
import type { Product } from "./model";
import { Card, tone } from "./ui";

// how the engine reads a switch left out: these are off unless set true, every other one is on unless set false (engine.ts)
const OFF_UNLESS_TRUE = new Set(["c1", "d2", "gbl", "n1", "q1", "s5b", "s6a", "s6b", "t4r", "v1s", "zl", "scF", "wsw", "na11"]);
const isOn = (f: object, k: string) => { const v = (f as Record<string, unknown>)[k]; return OFF_UNLESS_TRUE.has(k) ? v === true : v !== false; };
const FAMS: [string, string, [string, string][]][] = HV_FAMILIES.map(([n, w, l]) => [n, w, n === "Exit"
  ? [...l, ["sc15", "Second close · the $15 line"], ["scF", "Second close · further against"], ["btL", "Bounce target · the $7 lock"]] : l] as [string, string, [string, string][]]);
const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;

export default function ProductSwitches({ product, data, loading, gridSw = {} }: { product: Product; data: GoldenData; loading: boolean; gridSw?: Record<string, boolean> }) {
  const PRODS: [Product, string, object][] = [["grid", "Golden Grid", { ...GRID_SW, ...gridSw }], ["signals", "Golden Signals", SIG_SW], ["harvest", "Golden Harvest", HV_SW]];
  const all = FAMS.flatMap(([, , l]) => l), count = (f: object) => all.filter(([k]) => isOn(f, k)).length;
  const pill = (on: boolean) => <span className={`gd-pill gd-pill-${on ? "good" : "off"}`}>{on ? "On" : "Off"}</span>;
  return <>
    <Card title="The switches of each product" sub={<>on / off as each product runs now · {PRODS.map(([p, n, f]) => `${n} ${count(f)} of ${all.length} on`).join(" · ")}</>}>
      <div className="gd-vtable"><table><thead><tr><th>Switch</th>{PRODS.map(([p, n]) => <th key={p} className={p === product ? "gd-sw-me" : ""}>{n}{p === product ? " ●" : ""}</th>)}</tr></thead>
        <tbody>{FAMS.map(([fam, what, list]) => [
          <tr key={fam} className="gd-sw-fam"><td colSpan={4}><b>{fam}</b> <small className="gd-sub">· {what}</small></td></tr>,
          ...list.map(([k, label]) => { const st = PRODS.map(([, , f]) => isOn(f, k)), diff = st.some((x) => x !== st[0]);
            return <tr key={k}><td data-l="Switch">{label}{diff && <small className="gd-sub"> · differs</small>}</td>
              {PRODS.map(([p, n], i) => <td key={p} data-l={n} className={p === product ? "gd-sw-me" : ""}>{pill(st[i])}</td>)}</tr>; }),
        ])}</tbody></table></div>
      <p className="gd-sub gd-vnote">Golden Grid: the switches of its page. Golden Signals: the lists' own fixed set (the switches of 11 Dec; the 22 Dec quiet-day lines, second close and Bounce target change their Golden Map exit). Golden Harvest: its own board; it acts on its Golden Grid trades only, its signal and test trades follow the Golden Signals lists.</p>
    </Card>
    {product === "harvest" && <HarvestWithout data={data} loading={loading} />}
  </>;
}

// Kaiser 22 Dec item 18 on the dashboard: Harvest since 26 Oct with each change of items 14-16 undone, one at a time
function HarvestWithout({ data, loading }: { data: GoldenData; loading: boolean }) {
  const [wo, setWo] = useState<{ on: boolean; base: { profit: number; dd: number } | null; v: Record<string, { profit: number; dd: number } | null> }>({ on: false, base: null, v: {} });
  const src = useMemo(() => (loading ? null : planSources(data)), [data, loading]);
  const run = () => {
    if (!src) return;
    const tier = hvTier(src), full = hvStats(hvRecord(hvGolden(data, HV_SW, "all"), src, HV_SW), data.four, tier);
    if (!full) return;
    const base = { profit: full.st.profit, dd: full.st.eq.peak.usd }, out: Record<string, { profit: number; dd: number } | null> = {};
    setWo({ on: true, base, v: {} });
    (async () => { for (const c of HV_CHANGES) { await new Promise((r) => setTimeout(r, 30)); const R = hvWithout(data, src, HV_SW, c), h = R ? hvStats(R, data.four, tier) : null;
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
