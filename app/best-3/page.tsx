"use client";

// Best 3: for each Golden strategy (Bounce, Break, Rebound, Reclaim) the three charts (M1 .. H4) that made the most, and the
// best three strategy + chart pairs of all four - a pie (share of the three) and a bar chart (every chart), with the Golden
// Gate Updated filters (days on the trading day, charts, session, side), which trades (with the rules / as traded / paper too),
// which exit (Run, Strike, Split, Guard, Selected) and before / after the $17 cost. Data = the Golden Gate Updated script rows.

import { useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import { ALL_TFS, COST, DAY_OPTIONS, EMPTY_GOLDEN, PKT, PLAYS, SESSION_LABELS, TF_GROUPS, computeGolden, loadGolden, pktToday, tfLabel, usd, type DayMode, type GoldenData, type Row, type Session } from "../golden-demos/engine";

type Exit = "run" | "strike" | "split" | "guard" | "sel";
const EXITS: [Exit, string][] = [["run", "Golden Run"], ["strike", "Golden Strike"], ["split", "Golden Split"], ["guard", "Golden Guard (M1-M6)"], ["sel", "Selected exit"]];
type Which = "rules" | "traded" | "paper";
const WHICH: [Which, string][] = [["rules", "Taken with the rules"], ["traded", "As traded (no rules)"], ["paper", "Every result (paper too)"]];
const SHORT = ["Bounce", "Break", "Rebound", "Reclaim"];
// categorical slots 1-3 (validated set, dark steps): the top three keep their colour in the pie and in the bars
const SLOT = ["#338ced", "#e76624", "#00a888"];
const POS = "#4f6a63", NEG = "#8a4a4b", SURFACE = "#0e161a", INK = "#c4d0cd", INK2 = "#8fa19c", GRID = "#253238";

type Cell = { play: number; tf: string; n: number; wins: number; total: number };

const valueOf = (r: Row, exit: Exit): number | null => {
  const x = r.rl;
  if (!x) return null;
  return exit === "run" ? x.pl : exit === "strike" ? x.sk : exit === "split" ? x.sp : exit === "guard" ? x.gd : r.sel ?? null;
};

export default function Best3Page() {
  const [data, setData] = useState<GoldenData>(EMPTY_GOLDEN);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState(() => new Date(Date.now() + PKT - 7 * 86400000).toISOString().slice(0, 10));
  const [dTo, setDTo] = useState(pktToday);
  const [tf, setTf] = useState<string[]>([]);
  const [session, setSession] = useState<"all" | Session>("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [which, setWhich] = useState<Which>("rules");
  const [exit, setExit] = useState<Exit>("run");
  const [cost, setCost] = useState(true);
  const toggleTf = (v: string) => setTf((cur) => (v === "all" ? [] : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);
  useEffect(() => {
    let alive = true;
    loadGolden(supabase).then((d) => { if (alive) { setData(d); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const cells = useMemo(() => {
    const g = computeGolden(data, { days, dFrom, dTo, tf, session, side, res: "all", strat: -1, demo: false, loading });
    const out: Cell[][] = [];
    for (let p = 0; p < 4; p++) {
      const m = new Map<string, Cell>();
      for (const r of g.scriptRows(p)) {
        const x = r.rl;
        if (!x || x.pl == null) continue;
        if (which === "rules" ? !x.inR : which === "traded" ? !x.raw : false) continue;
        const v0 = valueOf(r, exit);
        if (v0 == null) continue;
        const v = cost ? v0 - COST : v0;
        const c = m.get(r.tf) ?? { play: p, tf: r.tf, n: 0, wins: 0, total: 0 };
        c.n++; c.total += v; if (v > 0) c.wins++;
        m.set(r.tf, c);
      }
      out.push(ALL_TFS.filter((t) => m.has(t)).map((t) => m.get(t)!));
    }
    return out;
  }, [data, days, dFrom, dTo, tf, session, side, which, exit, cost, loading]);

  const top3 = (xs: Cell[]) => [...xs].sort((a, b) => b.total - a.total).slice(0, 3);
  const all = cells.flat();
  const best = top3(all);
  const exitName = EXITS.find(([k]) => k === exit)![1];
  const basis = `${WHICH.find(([k]) => k === which)![1]} · ${exitName} · 1 lot${cost ? " · after the $17 cost" : " · before cost"}`;

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GATE · SCRIPT</p><h1>Best <span>3</span></h1>
      <p className="subhead">The three charts that made the most for each strategy, and the best three strategy + chart pairs of all four. Pie = how the profit of the three splits; bars = every chart of the strategy (the three best in colour). Every filter below changes all of it. Data: the Golden Gate Updated script rows (XAUUSD), days on the trading day (to 17:00 New York).</p></div></section>

    <section className="history-filters m1-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Days (trading day)</legend><div className="time-filter-buttons">
        {DAY_OPTIONS.map((d) => <button key={d.value} type="button" className={days === d.value ? "active" : ""} aria-pressed={days === d.value} onClick={() => setDays(d.value)}>{days === d.value ? "✓ " : ""}{d.label}</button>)}
        {days === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Charts</legend><div className="time-filter-buttons">
        {["all", ...ALL_TFS].map((v) => { const on = v === "all" ? tf.length === 0 : tf.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleTf(v)}>{on ? "✓ " : ""}{v === "all" ? "All" : tfLabel(v)}</button>; })}
        {TF_GROUPS.map(([label, gr]) => { const on = tf.length === gr.length && gr.every((x) => tf.includes(x)); return <button key={label} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => setTf(on ? [] : gr)}>{on ? "✓ " : ""}{label}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Session · side</legend><div className="time-filter-buttons">
        {(["all", "asian", "london", "newyork"] as const).map((s) => <button key={s} type="button" className={session === s ? "active" : ""} aria-pressed={session === s} onClick={() => setSession(s)}>{session === s ? "✓ " : ""}{s === "all" ? "All sessions" : SESSION_LABELS[s]}</button>)}
        {(["all", "buy", "sell"] as const).map((s) => <button key={s} type="button" className={side === s ? "active" : ""} aria-pressed={side === s} onClick={() => setSide(s)}>{side === s ? "✓ " : ""}{s === "all" ? "Buy + sell" : s === "buy" ? "Buy" : "Sell"}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Trades</legend><div className="time-filter-buttons">
        {WHICH.map(([k, l]) => <button key={k} type="button" className={which === k ? "active" : ""} aria-pressed={which === k} onClick={() => setWhich(k)}>{which === k ? "✓ " : ""}{l}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Exit · cost</legend><div className="time-filter-buttons">
        {EXITS.map(([k, l]) => <button key={k} type="button" className={exit === k ? "active" : ""} aria-pressed={exit === k} onClick={() => setExit(k)}>{exit === k ? "✓ " : ""}{l}</button>)}
        <button type="button" className={cost ? "active" : ""} aria-pressed={cost} onClick={() => setCost(!cost)}>{cost ? "✓ " : ""}After $17 cost</button>
      </div></fieldset>
    </section>

    {loading ? <p className="notice">Loading the Golden Gate rows…</p> : <>
      <Block title="Best 3 of all four strategies" sub={basis} top={best.map((c) => ({ name: `${SHORT[c.play]} ${tfLabel(c.tf)}`, c }))}
        bars={[...all].sort((a, b) => b.total - a.total).slice(0, 12).map((c) => ({ name: `${SHORT[c.play]} ${tfLabel(c.tf)}`, c }))} barsNote="the 12 best pairs" />
      {PLAYS.map((p, i) => <Block key={p} title={`${p}: best 3 charts`} sub={basis} top={top3(cells[i]).map((c) => ({ name: tfLabel(c.tf), c }))}
        bars={cells[i].map((c) => ({ name: tfLabel(c.tf), c }))} barsNote="every chart, M1 to H4" />)}
    </>}
  </main>;
}

type Item = { name: string; c: Cell };

function Block({ title, sub, top, bars, barsNote }: { title: string; sub: string; top: Item[]; bars: Item[]; barsNote: string }) {
  const color = (it: Item) => { const k = top.findIndex((t) => t.c === it.c); return k >= 0 ? SLOT[k] : it.c.total >= 0 ? POS : NEG; };
  const wr = (c: Cell) => (c.n ? `${Math.round((c.wins / c.n) * 100)}%` : "—");
  return <section className="table-card">
    <div className="table-title"><h2>{title}</h2><span className="tv-title-right">{sub}</span></div>
    {!bars.length ? <p className="notice">No trades with these filters.</p> : <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start", padding: "8px 0" }}>
        <Pie items={top} />
        <Bars items={bars} color={color} note={barsNote} />
      </div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>#</th><th>Pair</th><th>Trades</th><th>Win rate</th><th>Total</th><th>Per trade</th></tr></thead>
        <tbody>{[...bars].sort((a, b) => b.c.total - a.c.total).map((it, k) => <tr key={it.name}>
          <td>{k < 3 && top.some((t) => t.c === it.c) ? <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: color(it), marginRight: 6 }} aria-hidden /> : null}{k + 1}</td>
          <td><b>{it.name}</b></td><td>{it.c.n}</td><td>{wr(it.c)}</td><td className={it.c.total > 0 ? "positive" : it.c.total < 0 ? "negative" : ""}><b>{usd(it.c.total)}</b></td><td>{usd(it.c.n ? it.c.total / it.c.n : 0)}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}

// pie of the best three (share of their combined profit); only profits can share a whole
function Pie({ items }: { items: Item[] }) {
  const pos = items.filter((i) => i.c.total > 0), sum = pos.reduce((s, i) => s + i.c.total, 0);
  const R = 90, C = 100;
  let a0 = -Math.PI / 2;
  const arcs = pos.map((it, k) => {
    const a1 = a0 + (it.c.total / sum) * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
    const d = pos.length === 1 ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} Z`
      : `M ${C} ${C} L ${C + R * Math.cos(a0)} ${C + R * Math.sin(a0)} A ${R} ${R} 0 ${large} 1 ${C + R * Math.cos(a1)} ${C + R * Math.sin(a1)} Z`;
    a0 = a1;
    return { d, it, k };
  });
  return <figure style={{ margin: 0, minWidth: 260 }}>
    <svg viewBox="0 0 200 200" width={200} height={200} role="img" aria-label={`Pie: ${pos.map((p) => `${p.name} ${Math.round((p.c.total / sum) * 100)}%`).join(", ")}`}>
      {sum > 0 ? arcs.map(({ d, it, k }) => <path key={it.name} d={d} fill={SLOT[k]} stroke={SURFACE} strokeWidth={2}><title>{`${it.name}: ${usd(it.c.total)} (${Math.round((it.c.total / sum) * 100)}% of the three) · ${it.c.n} trades`}</title></path>)
        : <circle cx={C} cy={C} r={R} fill="none" stroke={GRID} strokeWidth={2} />}
    </svg>
    <figcaption style={{ color: INK, fontSize: 13, display: "grid", gap: 4, marginTop: 6 }}>
      {items.map((it, k) => <span key={it.name}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: SLOT[k], marginRight: 6 }} aria-hidden />
        <b>#{k + 1} {it.name}</b> · {usd(it.c.total)}{it.c.total > 0 && sum > 0 ? ` · ${Math.round((it.c.total / sum) * 100)}%` : " · not in the pie (no profit)"}</span>)}
      {!items.length && <span>No trades.</span>}
    </figcaption>
  </figure>;
}

// column chart on one zero baseline; rounded end away from the baseline, square at it
function Bars({ items, color, note }: { items: Item[]; color: (it: Item) => string; note: string }) {
  const W = Math.max(320, items.length * 46 + 70), H = 240, L = 62, T = 14, B = 34, ph = H - T - B;
  const max = Math.max(0, ...items.map((i) => i.c.total)), min = Math.min(0, ...items.map((i) => i.c.total));
  const span = max - min || 1, y = (v: number) => T + ((max - v) / span) * ph, bw = Math.min(30, (W - L - 10) / items.length - 8);
  const ticks = [max, (max + min) / 2, min].filter((v, k, a) => a.indexOf(v) === k);
  const bar = (x: number, v: number) => {
    const y0 = y(0), y1 = y(v), h = Math.abs(y1 - y0), r = Math.min(4, h / 2, bw / 2);
    if (h < 0.5) return `M ${x} ${y0} h ${bw}`;
    return v >= 0 ? `M ${x} ${y0} V ${y1 + r} Q ${x} ${y1} ${x + r} ${y1} H ${x + bw - r} Q ${x + bw} ${y1} ${x + bw} ${y1 + r} V ${y0} Z`
      : `M ${x} ${y0} V ${y1 - r} Q ${x} ${y1} ${x + r} ${y1} H ${x + bw - r} Q ${x + bw} ${y1} ${x + bw} ${y1 - r} V ${y0} Z`;
  };
  const short = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v) >= 1000 ? `${Math.round(Math.abs(v) / 1000)}k` : Math.round(Math.abs(v))}`;
  return <figure style={{ margin: 0, flex: "1 1 420px", overflowX: "auto" }}>
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Bar chart, ${note}`}>
      {ticks.map((v) => <g key={v}><line x1={L} x2={W - 4} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} /><text x={L - 6} y={y(v) + 4} textAnchor="end" fill={INK2} fontSize={11}>{short(v)}</text></g>)}
      <line x1={L} x2={W - 4} y1={y(0)} y2={y(0)} stroke={INK2} strokeWidth={1} />
      {items.map((it, k) => { const x = L + 6 + k * ((W - L - 10) / items.length); return <g key={it.name}>
        <path d={bar(x, it.c.total)} fill={color(it)} stroke={SURFACE} strokeWidth={1}><title>{`${it.name}: ${usd(it.c.total)} · ${it.c.n} trades · win rate ${it.c.n ? Math.round((it.c.wins / it.c.n) * 100) : 0}%`}</title></path>
        <rect x={x - 4} y={T} width={bw + 8} height={ph} fill="transparent"><title>{`${it.name}: ${usd(it.c.total)} · ${it.c.n} trades`}</title></rect>
        <text x={x + bw / 2} y={H - B + 14} textAnchor="middle" fill={INK} fontSize={11}>{it.name.length > 8 ? it.name.replace(" ", "\n").split("\n").map((s, j) => <tspan key={j} x={x + bw / 2} dy={j ? 12 : 0}>{s}</tspan>) : it.name}</text>
      </g>; })}
    </svg>
    <figcaption style={{ color: INK2, fontSize: 12 }}>Bars: {note} (the three best in colour, as in the pie). Hover a bar for its figures; the table below lists them all.</figcaption>
  </figure>;
}
