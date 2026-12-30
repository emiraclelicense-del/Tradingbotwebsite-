"use client";
// Golden Dashboard, Switches tab: the switch cards of the product chosen (23 Dec note 6; before: the 22 Dec item 6 table),
// and the switch log (when each switch was turned on or off on the website). The six-year back-test files hold the versions'
// switches only, so these switches have no six-year figure.
import { useMemo, useState } from "react";
import { type GoldenData } from "../golden-demos/engine";
import { HV_SW, hvGolden, hvSw } from "../golden-harvest/harvest";
import { DayStateBar } from "../golden-demos/paper-lines-view";
import { ALL_FILTERS as SIG_SW } from "../golden-signals/report";
import SwitchCards from "../switch-cards/cards";
import { switchLog } from "../switch-cards/list";
import type { G, Product } from "./model";
import { isOn } from "./switch-fams";
import { nowSw, type SwChange } from "../golden-demos/switch-log";
import { Card, tone } from "./ui";

const k1 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => { const t = new Date(iso); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)} UTC`; };
// what a line counts: skipped trades (default), trades taken, a lot change, an exit / label change
const TAKE = new Set([8, 9, 16]), LOT = new Set([1, 7, 18, 49]), EXIT = new Set([12, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 33, 34, 35, 36, 37, 42, 43, 44]);
const kindOf = (k: number) => (k >= 45 && k <= 48 ? "marked" : TAKE.has(k) ? "taken" : LOT.has(k) ? "lot changed" : EXIT.has(k) ? "changed" : "skipped");
type Agg = { n: number; usd: number; won: number; lost: number };

// 23 Dec note 6: the paper lines (other settings) of a switch, as on the Golden Grid page
const PAPER_OF: Record<string, number[]> = { sc: [32, 33, 34], bt: [28, 29], rt: [36, 37], nyl: [39, 40, 41] };

// 23 Dec note 6: the switch cards of the product chosen (Golden Grid: what-ifs act on every Golden Grid figure of this
// dashboard; Golden Harvest / Golden Signals: on these cards only)
export default function GridSwitches({ g, product, data, loading, fromMs, toMs, from, to, label, sw = {}, onSw, onReset }: { g: G; product: Product; data: GoldenData; loading: boolean; fromMs: number; toMs: number; from: string; to: string; label: string; sw?: Record<string, boolean>; onSw: (k: string, v: boolean) => void; onReset: () => void }) {
  const [hsw, setHsw] = useState<Record<string, boolean>>({}), [ssw, setSsw] = useState<Record<string, boolean>>({});
  const T = g.fourTable;
  const z = (): Agg[] => T.lines.map(() => ({ n: 0, usd: 0, won: 0, lost: 0 }));
  const per = (() => { const o = z(); for (const [d, a] of T.days) if (d >= from && d <= to) a.forEach((x, k) => { o[k].n += x.n; o[k].usd += x.usd; o[k].won += x.won; o[k].lost += x.lost; }); return o; })();
  const line = (k: number, pre = "What it did") => { const a = per[k]; if (a.n && kindOf(k) === "marked") return <>{pre === "What it did" ? "On paper" : pre}: {a.n} marked ({a.lost} won / {a.won} lost), without them <b className={tone(a.usd)}>{k1(a.usd)}</b></>;
    return a.n ? <>{pre}: {a.n} {kindOf(k)}, <b className={tone(a.usd)}>{k1(a.usd)}</b>{kindOf(k) === "skipped" ? (a.usd >= 0 ? " saved" : " given up") : ""}</> : <>{pre}: 0, no trade</>; };
  // 23 Dec: the state of the day and the TG light at the top of the board (Golden Harvest: from its own trades)
  const hg = useMemo(() => (product === "harvest" && !loading ? hvGolden(data, hvSw(data)) : null), [product, loading, data]);
  const bar = <DayStateBar days={(hg ?? g).ppDays} className="swc-sub" />;
  const set = (f: (u: (o: Record<string, boolean>) => Record<string, boolean>) => void, base: object) => (k: string, v: boolean) => f((o) => { const n = { ...o }; if (v === isOn(base, k)) delete n[k]; else n[k] = v; return n; });
  if (product === "grid") return <SwitchCards p="grid" data={data} loading={loading} from={fromMs} to={toMs} label={label} chg={sw} onSw={onSw} onReset={onReset}
    note={<>{bar}<p className="swc-sub">Golden Grid what-if: every Golden Grid figure of this dashboard follows (not saved). &quot;What it did&quot; = the trades the rule itself skipped / took / changed (a loss skipped = saved, +); &quot;Switch on makes&quot; counts the knock-on on the later trades too.{T.nr.any > 0 ? ` ${T.nr.any} trades the replay could not reproduce are kept as they are.` : ""}</p></>}
    did={(l) => (l.lis.length ? <>{l.lis.map((x, i) => <span key={x}>{i ? " · " : ""}{line(x, i ? T.lines[x] : "What it did")}</span>)}</> : null)}
    paper={(k) => (PAPER_OF[k] ?? []).filter((x) => !T.on[x]).map((x) => <small key={x} className="swc-line" style={{ display: "block" }}><i>paper · </i>{line(x, T.lines[x])}</small>)} />;
  if (product === "harvest") return <SwitchCards p="harvest" data={data} loading={loading} from={fromMs} to={toMs} label={label} chg={hsw} onSw={set(setHsw, nowSw("harvest", data.swl, HV_SW))} onReset={() => setHsw({})}
    note={<>{bar}<p className="swc-sub">Starting from the Golden Harvest board; a what-if here changes these cards only (the Golden Harvest page has its own board).</p></>} />;
  return <SwitchCards p="signals" data={data} loading={loading} from={fromMs} to={toMs} label={label} chg={ssw} onSw={set(setSsw, nowSw("signals", data.swl, SIG_SW))} onReset={() => setSsw({})} />;
}

export function SwitchLog({ own }: { own?: SwChange[] }) {
  return <>
    <Card title="Switch log (website)" sub="when each Golden Grid / Harvest switch was turned on or off on the website">
      <div className="gd-vtable"><table><thead><tr><th>When</th><th>Where</th><th>Switch</th><th>To</th><th>Note</th></tr></thead>
        <tbody>{switchLog(own).reverse().map((s, i) => <tr key={i}><td data-l="When">{when(s.at)}</td><td data-l="Where">{s.where}</td><td data-l="Switch">{s.sw}</td>
          <td data-l="To"><span className={`gd-pill gd-pill-${s.to === "on" ? "good" : s.to === "off" ? "bad" : "off"}`}>{s.to}</span></td><td data-l="Note">{s.note}</td></tr>)}</tbody></table></div>
    </Card>
  </>;
}
