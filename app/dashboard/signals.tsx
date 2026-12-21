"use client";
// Golden Dashboard, section I "Golden Signals and Golden Harvest" (Kaiser 18 Dec design): Top, Core, Wide, the three tests and Golden
// Harvest side by side at their own lots (Golden Map exit), then the cuts by part of the day, play and dot for one of them.
// The same numbers in the connector (golden_dashboard section "signals").
import { useMemo, useState } from "react";
import { signalsData, type SigSource } from "./data-signals";
import { statOf, type Filters, type Prod } from "./model";
import StatTable from "./stat-table";
import { Card } from "./ui";

const SRC: [SigSource, string][] = [["signals", "All signals"], ["tests", "The three tests"], ["harvest", "Golden Harvest"]];

export default function Signals({ f, from, to, label, utc, sig, tests, hv }: { f: Filters; from: number; to: number; label: string; utc: boolean; sig?: Prod; tests: Prod | null; hv?: Prod }) {
  const D = useMemo(() => (sig && tests && hv ? signalsData(f, from, to, sig, tests, hv) : null), [f, from, to, sig, tests, hv]);
  const [src, setSrc] = useState<SigSource>("signals");
  if (!D) return <p className="gd-empty">Working out the signals…</p>;
  const ts = D.src[src], C = D.cuts(ts), grand = statOf(ts, null, f.cost).total;
  const rows = (gs: { k: string; label: string; ts: typeof ts }[]) => [...gs.filter((g) => g.ts.length).map((g) => ({ k: g.k, label: g.label, ts: g.ts })), { k: "all", label: "All", ts, total: true }];
  return <div className="gd-sec">
    <Card title="Each list, test and Golden Harvest" sub={`${label}: each at its own lots, Golden Map exit (the lists' own exit), trades by the trading day of their entry; the share column is against all signals`}>
      <StatTable name="signals-and-harvest" utc={utc} grand={D.grand} cost={f.cost} rows={D.blocks.filter((g) => g.ts.length).map((g) => ({ k: g.k, label: g.label, ts: g.ts, total: g.k === "signals" || g.k === "harvest" }))} />
    </Card>
    <div className="gd-chips" role="group" aria-label="Which trades">{SRC.map(([k, l]) => <button key={k} type="button" className={src === k ? "on" : ""} aria-pressed={src === k} onClick={() => setSrc(k)}>{l}</button>)}</div>
    {!ts.length ? <p className="gd-empty">No closed trades of {SRC.find((x) => x[0] === src)![1].toLowerCase()} in {label.toLowerCase()}.</p> : <>
      <Card title="By part of the day" sub="Early 05:00-08:59 and Community 09:00-17:59 PKT above all"><StatTable name={`${src}-by-part`} utc={utc} grand={grand} cost={f.cost} rows={rows(C.parts)} /></Card>
      <Card title="By play"><StatTable name={`${src}-by-play`} utc={utc} grand={grand} cost={f.cost} rows={rows(C.plays)} /></Card>
      <Card title="By dot" sub="The market condition of the last H1 candle closed before the entry"><StatTable name={`${src}-by-dot`} utc={utc} grand={grand} cost={f.cost} rows={rows(C.dots)} /></Card>
    </>}
  </div>;
}
