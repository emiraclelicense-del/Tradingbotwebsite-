"use client";
// Golden Dashboard: small charts drawn for the width they have (bars, lines, a calendar), each with its numbers on hover / tap
import { useState, type ReactNode } from "react";
import { sg0, tone, useWidth } from "./ui";

export type BarItem = { k: string; label: string; v: number; tip?: ReactNode; col?: string; mark?: number | null; markTip?: string };
// one bar per item from a zero line: green = profit, red = loss (or the item's own colour); mark = a second value drawn as a tick
export function Bars({ items, height = 160, label, fmt = sg0, avg, onPick }: { items: BarItem[]; height?: number; label: string; fmt?: (v: number) => string; avg?: number; onPick?: (k: string) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (!items.length) return <div ref={ref}><p className="gd-empty">No trades in this period.</p></div>;
  const P = 4, B = 18, vals = items.flatMap((x) => [x.v, x.mark ?? 0]), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals, avg ?? 0), sp = hi - lo || 1;
  const bw = (W - 2 * P) / items.length, Y = (v: number) => P + ((hi - v) / sp) * (height - B - 2 * P), cur = hv == null ? null : items[hv];
  const every = Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(W / 64))));
  return <div ref={ref}>
    <p className="gd-caption">{cur ? <><b>{cur.label}</b> · <b className={tone(cur.v)}>{fmt(cur.v)}</b>{cur.mark != null ? <> · {cur.markTip ?? "mark"} <b className={tone(cur.mark)}>{fmt(cur.mark)}</b></> : null}{cur.tip ? <> · {cur.tip}</> : null}{onPick ? <> · <button type="button" className="gd-link" onClick={() => onPick(cur.k)}>Open the day →</button></> : null}</> : <>Hover or tap a bar{avg != null ? <> · average {fmt(avg)}</> : null}</>}</p>
    <svg width={W} height={height} role="img" aria-label={label} onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      {avg != null && <line x1={P} x2={W - P} y1={Y(avg)} y2={Y(avg)} className="gd-avg" />}
      {items.map((x, i) => { const y0 = Y(0), y1 = Y(x.v), w = Math.max(1, bw - (bw > 5 ? 2 : 0));
        return <g key={x.k} onPointerEnter={() => setHv(i)} onClick={() => setHv(i)}>
          <rect x={P + i * bw} y={0} width={bw} height={height - B} fill="transparent" />
          <rect x={P + i * bw} y={Math.min(y0, y1)} width={w} height={Math.max(1, Math.abs(y1 - y0))} rx={w > 6 ? 2 : 0} fill={x.col} className={x.col ? "" : x.v >= 0 ? "gd-bar-pos" : "gd-bar-neg"} opacity={hv == null || hv === i ? 1 : 0.55} />
          {x.mark != null && <line x1={P + i * bw} x2={P + i * bw + w} y1={Y(x.mark)} y2={Y(x.mark)} className="gd-tick" />}
          {i % every === 0 && <text x={P + i * bw + w / 2} y={height - 4} className="gd-axis" textAnchor={i === 0 ? "start" : "middle"}>{x.label.length > 9 ? x.label.slice(0, 9) : x.label}</text>}
        </g>; })}
    </svg>
  </div>;
}

// grouped bars: two series side by side per item (e.g. buy and sell by week)
export function Bars2({ items, names, cols, height = 160, label, fmt = sg0 }: { items: { k: string; label: string; a: number; b: number }[]; names: [string, string]; cols: [string, string]; height?: number; label: string; fmt?: (v: number) => string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (!items.length) return <div ref={ref}><p className="gd-empty">No trades in this period.</p></div>;
  const P = 4, B = 18, vals = items.flatMap((x) => [x.a, x.b]), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), sp = hi - lo || 1;
  const gw = (W - 2 * P) / items.length, bw = Math.max(1, gw / 2 - 2), Y = (v: number) => P + ((hi - v) / sp) * (height - B - 2 * P), cur = hv == null ? null : items[hv];
  return <div ref={ref}>
    <p className="gd-caption"><span className="gd-key"><i className="gd-sq" style={{ background: cols[0] }} />{names[0]}</span><span className="gd-key"><i className="gd-sq" style={{ background: cols[1] }} />{names[1]}</span>
      {cur ? <> · <b>{cur.label}</b> · {names[0]} <b className={tone(cur.a)}>{fmt(cur.a)}</b> · {names[1]} <b className={tone(cur.b)}>{fmt(cur.b)}</b></> : null}</p>
    <svg width={W} height={height} role="img" aria-label={label} onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      {items.map((x, i) => <g key={x.k} onPointerEnter={() => setHv(i)} onClick={() => setHv(i)} opacity={hv == null || hv === i ? 1 : 0.55}>
        <rect x={P + i * gw} y={0} width={gw} height={height - B} fill="transparent" />
        {[x.a, x.b].map((v, j) => <rect key={j} x={P + i * gw + j * (bw + 2) + 1} y={Math.min(Y(0), Y(v))} width={bw} height={Math.max(1, Math.abs(Y(v) - Y(0)))} rx={bw > 6 ? 2 : 0} fill={cols[j]} />)}
        <text x={P + i * gw + gw / 2} y={height - 4} className="gd-axis" textAnchor="middle">{gw > 40 ? x.label : ""}</text>
      </g>)}
    </svg>
  </div>;
}

// a line (or two) over days, with the points marked and a crosshair
export type LinePt = { k: string; label: string; a: number; b?: number | null; bad?: boolean; tip?: ReactNode };
export function Lines({ pts, names, height = 200, label, small = false }: { pts: LinePt[]; names: [string, string?]; height?: number; label: string; small?: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (pts.length < 2) return <div ref={ref}><p className="gd-empty">{pts.length ? "One day only." : "No trades in this period."}</p></div>;
  const P = 6, B = small ? 4 : 18, vals = pts.flatMap((x) => [x.a, x.b ?? x.a]), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), sp = hi - lo || 1;
  const X = (i: number) => P + (i / (pts.length - 1)) * (W - 2 * P), Y = (v: number) => P + ((hi - v) / sp) * (height - B - 2 * P);
  const k = hv ?? pts.length - 1, cur = pts[k], every = Math.max(1, Math.ceil(pts.length / Math.max(1, Math.floor(W / 70))));
  return <div ref={ref}>
    {!small && <p className="gd-caption"><b>{cur.label}</b> · {names[0]} <b className={tone(cur.a)}>{sg0(cur.a)}</b>{cur.b != null && names[1] ? <> · {names[1]} <b className={tone(cur.b)}>{sg0(cur.b)}</b></> : null}{cur.tip ? <> · {cur.tip}</> : null}</p>}
    <svg width={W} height={height} role="img" aria-label={label} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - b.left - P) / (W - 2 * P)) * (pts.length - 1))))); }} onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      {pts.some((x) => x.b != null) && <polyline points={pts.map((x, i) => `${X(i).toFixed(1)},${Y(x.b ?? x.a).toFixed(1)}`).join(" ")} className="gd-line2" />}
      <polyline points={pts.map((x, i) => `${X(i).toFixed(1)},${Y(x.a).toFixed(1)}`).join(" ")} className="gd-line" />
      {pts.map((x, i) => (x.bad ? <circle key={x.k} cx={X(i)} cy={Y(x.a)} r={small ? 2.5 : 4} className="gd-bad" /> : null))}
      {!small && pts.map((x, i) => (i % every === 0 ? <text key={`t${x.k}`} x={X(i)} y={height - 4} className="gd-axis" textAnchor={i === 0 ? "start" : "middle"}>{x.label}</text> : null))}
      {hv != null && <><line x1={X(k)} x2={X(k)} y1={P} y2={height - B} className="gd-cross" /><circle cx={X(k)} cy={Y(cur.a)} r={4} className="gd-dotm" /></>}
    </svg>
    {small && <p className="gd-caption">{hv != null ? <>{cur.label} · <b className={tone(cur.a)}>{sg0(cur.a)}</b></> : null}</p>}
  </div>;
}

// the trading days as a calendar (Monday - Friday, named by the date the day ends on)
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function Calendar({ days, onDay }: { days: Map<string, number>; onDay?: (d: string) => void }) {
  const [hv, setHv] = useState<string | null>(null);
  const ks = [...days.keys()].sort();
  if (!ks.length) return <p className="gd-empty">No trades in this period.</p>;
  const mx = Math.max(1, ...[...days.values()].map((v) => Math.abs(v)));
  const months = [...new Set(ks.map((d) => d.slice(0, 7)))];
  return <div className="gd-cal-wrap">
    <p className="gd-caption">{hv ? <><b>{hv}</b> · <b className={tone(days.get(hv) ?? 0)}>{sg0(days.get(hv) ?? 0)}</b></> : "Hover or tap a day"}</p>
    <div className="gd-cal-months">{months.map((m) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)) - 1, n = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      const cells: (string | null)[] = []; const first = new Date(Date.UTC(y, mo, 1)).getUTCDay();
      for (let k = 0; k < (first === 0 || first === 6 ? 0 : first - 1); k++) cells.push(null);
      for (let d = 1; d <= n; d++) { const wd = new Date(Date.UTC(y, mo, d)).getUTCDay(); if (wd === 0 || wd === 6) continue; cells.push(`${m}-${String(d).padStart(2, "0")}`); }
      return <div key={m} className="gd-cal"><b>{MON[mo]} {y}</b><div className="gd-cal-grid">{["M", "T", "W", "T", "F"].map((x, i) => <span key={i} className="gd-cal-h">{x}</span>)}
        {cells.map((d, i) => { if (!d) return <span key={`e${i}`} />; const v = days.get(d);
          return <button key={d} type="button" className={`gd-cal-d ${v == null ? "none" : v >= 0 ? "pos" : "neg"}`} style={v == null ? undefined : { ["--a" as string]: String(0.25 + 0.75 * Math.min(1, Math.abs(v) / mx)) }}
            onPointerEnter={() => setHv(d)} onFocus={() => setHv(d)} onClick={() => { setHv(d); onDay?.(d); }} aria-label={`${d}${v == null ? ", no trades" : `, ${sg0(v)}`}`}>{Number(d.slice(8))}</button>; })}</div></div>; })}</div>
  </div>;
}

// several lines over the same days (one per version), hover / tap shows every line's value at that day
export type Series = { name: string; col: string; dash?: boolean; vals: (number | null)[] };
// axis = the text under the chart (one tick where it changes, e.g. the year); labels = the day shown on hover
export function MultiLines({ labels, axis, series, height = 240, label, fmt = sg0, zero = true }: { labels: string[]; axis?: string[]; series: Series[]; height?: number; label: string; fmt?: (v: number) => string; zero?: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (labels.length < 2) return <div ref={ref}><p className="gd-empty">{labels.length ? "One day only." : "No days in this period."}</p></div>;
  const P = 6, B = 18, L = 46, vals = series.flatMap((s) => s.vals.filter((v): v is number => v != null)), v0 = Math.min(...vals), v1 = Math.max(...vals), pad = zero ? 0 : (v1 - v0) * 0.06 || 1,
    lo = zero ? Math.min(0, v0) : v0 - pad, hi = zero ? Math.max(0, v1) : v1 + pad, sp = hi - lo || 1;   // zero = false: the axis fits the values (prices)
  const X = (i: number) => L + (i / (labels.length - 1)) * (W - L - P), Y = (v: number) => P + ((hi - v) / sp) * (height - B - 2 * P);
  const k = hv ?? labels.length - 1, every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(W / 80))));
  const ticks = [lo, lo + sp / 2, hi].map((v) => Math.round(v));
  const pick = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left; setHv(Math.max(0, Math.min(labels.length - 1, Math.round(((x - L) / (W - L - P)) * (labels.length - 1))))); };
  return <div ref={ref}>
    <p className="gd-caption">{series.map((s) => <span key={s.name} className="gd-key"><i className="gd-sq" style={{ background: s.col }} />{s.name}{s.vals[k] != null ? <> <b className={zero ? tone(s.vals[k]!) : ""}>{fmt(s.vals[k]!)}</b></> : null}</span>)}<span className="gd-key">· {labels[k]}</span></p>
    <svg width={W} height={height} role="img" aria-label={label} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHv(null)}>
      {ticks.map((v, i) => <g key={i}><line x1={L} x2={W - P} y1={Y(v)} y2={Y(v)} className="gd-grid" /><text x={L - 4} y={Y(v) + 4} className="gd-axis" textAnchor="end">{!zero ? fmt(v) : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}m` : `${Math.round(v / 1000)}k`}</text></g>)}
      {zero && <line x1={L} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />}
      {series.map((s) => { let d = ""; s.vals.forEach((v, i) => { if (v == null) return; d += `${d ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; });
        return <path key={s.name} d={d} fill="none" stroke={s.col} strokeWidth={2} strokeDasharray={s.dash ? "5 4" : undefined} />; })}
      <line x1={X(k)} x2={X(k)} y1={P} y2={height - B} className="gd-cross" />
      {axis ? axis.map((l, i) => (i === 0 || l !== axis[i - 1] ? <text key={i} x={X(i)} y={height - 4} className="gd-axis" textAnchor="start">{l}</text> : null))
        : labels.map((l, i) => (i % every === 0 ? <text key={i} x={X(i)} y={height - 4} className="gd-axis" textAnchor={i === 0 ? "start" : "middle"}>{l}</text> : null))}
    </svg>
  </div>;
}
