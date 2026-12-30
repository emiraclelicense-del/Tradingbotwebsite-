"use client";
// 23 Dec note 6 (switch cards, display only): the switches of one product as cards, in the groups and order of the Golden
// Grid page: On / Off, what it did in the period, the five figures with it on and with it off, "Switch on makes" (On minus Off),
// the paper lines, and the six years. Golden Grid, Golden Harvest (its own board) or Golden Signals (a what-if only: the lists
// keep their fixed set). Two cards a row on a wide screen, one on a narrow phone.
import { Fragment, useContext, useMemo, type ReactNode } from "react";
import { LotsCtx, pctOf } from "../golden-demos/lots-bar";
import type { GoldenData } from "../golden-demos/engine";
import type { Fig } from "./compute";
import type { FlipRes } from "./flips.worker";
import { CARD_FAMILIES, LAYOUT, LINES, PP_SW, notUsed, notUsedWhy, PRODUCT_NAME, cardKeys, lineOn, lineSet, mergedKey, mergedOn, paperOf, setKey, swOf, type CardProduct, type Family, type Line } from "./list";
import { useFlips, type Flips } from "./use-flips";

const SW_LABEL = new Map(CARD_FAMILIES.flatMap(([, , l]) => l.map((s) => [s.k, s.label] as const)));

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const tone = (v: number) => (v > 0.5 ? "swc-pos" : v < -0.5 ? "swc-neg" : "");
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
const hm = (iso: string) => { const t = new Date(iso); return Number.isFinite(t.getTime()) ? `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")} UTC` : ""; };
export const DD_WHAT: Record<CardProduct, string> = {
  grid: "drawdown = with the open trades, minute by minute",
  harvest: "drawdown = with the open trades, minute by minute",
  signals: "drawdown = closed results only, in entry order",
};
const UNIT: Record<CardProduct, string> = { grid: "trades", harvest: "trades", signals: "signals" };

// one line of figures: total · trades · drawdown · worst day · losing days
export function FigLine({ f, p }: { f: Fig; p: CardProduct }) {
  // 24 Dec (compounding option): with Lots = Fixed / Ladder / Weekly each dollar figure also in % of the account
  const { acct } = useContext(LotsCtx), u = (v: number) => `${usd0(v)}${acct > 0 ? ` (${pctOf(v, acct)})` : ""}`;
  if (!f.n) return <>{usd0(0)} · no trade</>;
  return <><b className={tone(f.total)}>{u(f.total)}</b> · {f.n.toLocaleString("en-US")} {UNIT[p]} · drawdown {f.dd < -0.5 ? u(f.dd) : "none"} · worst day {f.worst ? <>{dayName(f.worst.day)} {u(f.worst.usd)}</> : "none"} · {f.losing} losing {f.losing === 1 ? "day" : "days"}</>;
}

export type SwitchCardsProps = {
  p: CardProduct; data: GoldenData; loading: boolean; from: number; to: number; label: string;
  chg: Record<string, boolean>; onSw: (k: string, v: boolean) => void; onReset: () => void;
  // the Golden Grid: what the switch did (the engine's switch line) and its paper lines, from the page
  did?: (l: Line) => ReactNode; paper?: (k: string) => ReactNode; title?: string; note?: ReactNode;
  on?: boolean;   // false: not worked out (a closed block)
};

// a line's On / Off figures and what it did (a merged line from its own worker key; a set key's "on" is that setting)
export function lineRes(F: Flips, f: object, l: Line): FlipRes | null {
  if (!l.merge) return F.res[l.k] ?? null;
  const r = F.res[mergedKey(f, l.merge)];
  if (!r) return null;
  return mergedOn(f, l.merge) ? { ...r, on: r.off, off: r.on, did: { skipped: r.did.taken, taken: r.did.skipped, changed: r.did.changed } } : r;
}
// a merged line's paper lines (today's other settings): the account with that setting and the change from now
export function MergePaper({ F, l, p, cls = "swc-line" }: { F: Flips; l: Line; p: CardProduct; cls?: string }) {
  if (!l.merge) return null;
  return <>{l.merge.paper.map(([lab, set]) => { const r = F.res[setKey(set)], d = r ? r.on.total - r.off.total : 0;
    return <small key={lab} className={cls} style={{ display: "block" }}><i>paper · </i>{lab}: {r ? <><FigLine f={r.on} p={p} /> · <b className={tone(d)}>{Math.abs(d) < 0.5 ? "$0" : sg0(d)}</b> from now</> : "working out…"}</small>; })}</>;
}

export default function SwitchCards({ p, data, loading, from, to, label, chg, onSw, onReset, did, paper, title, note, on: run = true }: SwitchCardsProps) {
  const own = data.swl, f = useMemo(() => swOf(p, chg, own), [p, chg, own]), f0 = useMemo(() => swOf(p, {}, own), [p, own]);
  // the lot switches are not used on the signals: not worked out there
  const keys = useMemo(() => cardKeys(p, f), [p, f]);
  const { lots } = useContext(LotsCtx);
  const F = useFlips(p, data, loading, f, keys, from, to, run, lots);
  const nChg = LINES.filter((l) => lineOn(f, l) !== lineOn(f0, l)).length, name = PRODUCT_NAME[p];
  const whatIf = nChg > 0 ? <span className="swc-whatif">What-if: {nChg} {nChg === 1 ? "switch" : "switches"} changed <button type="button" onClick={onReset}>Reset</button></span> : null;
  const lineEl = (l: Line, multi: boolean) => {
    const on = lineOn(f, l), pp = PP_SW.has(l.k), pap = paperOf(f, l.k) || pp, changed = on !== lineOn(f0, l), lot = notUsed(p, l.k), r = lineRes(F, f, l);
    const btn = (v: boolean, txt: string) => <button type="button" className={on === v ? "active" : ""} aria-pressed={on === v} disabled={lot} onClick={() => { for (const [k, x] of Object.entries(lineSet(l, v))) onSw(k, x); }}>{on === v ? "✓ " : ""}{txt}</button>;
    const quiet = r && !r.did.skipped && !r.did.taken && !r.did.changed && Math.abs(r.on.total - r.off.total) < 0.5;
    return <div key={l.k} className={multi ? `swc-sub-line${changed ? " swc-chg" : ""}` : undefined}>
      <div className="swc-card-h"><b>{l.label}</b>{changed ? <small className="swc-whatif-tag"> · what-if</small> : null}
        <span className="swc-btns">{btn(true, "On")}{btn(false, pap ? "Paper" : "Off")}</span></div>
      {l.merge && <p className="swc-line swc-muted">One switch for {l.merge.main.concat(l.merge.cond).map((k) => SW_LABEL.get(k) ?? k).join(" + ")}</p>}
      {pp && !lot && <p className="swc-line swc-muted">Paper only, no trade changes: from six years of back-test zones (RM and TG have not met one live day); On = a what-if</p>}
      {lot ? <p className="swc-line swc-muted">{notUsedWhy(p, l.k)}</p> : <>
        <p className="swc-line">{did?.(l) ?? (r ? (quiet ? <>Did nothing in this period: 0, no trade</> : <>What it did ({UNIT[p]}): {[r.did.skipped ? `${r.did.skipped.toLocaleString("en-US")} skipped` : "", r.did.taken ? `${r.did.taken.toLocaleString("en-US")} taken` : "", r.did.changed ? `${r.did.changed.toLocaleString("en-US")} changed` : ""].filter(Boolean).join(" · ") || "no trade"}</>) : <span className="swc-muted">What it did: working out…</span>)}</p>
        {paper?.(l.k)}<MergePaper F={F} l={l} p={p} />
        <p className={`swc-line${on ? " swc-now" : ""}`}><span className="swc-k">On</span> {r ? <FigLine f={r.on} p={p} /> : <span className="swc-muted">working out…</span>}</p>
        <p className={`swc-line${!on ? " swc-now" : ""}`}><span className="swc-k">{pap ? "Paper" : "Off"}</span> {r ? <FigLine f={r.off} p={p} /> : <span className="swc-muted">working out…</span>}</p>
        {r && <p className="swc-line swc-makes">Switch on makes <b className={tone(r.on.total - r.off.total)}>{Math.abs(r.on.total - r.off.total) < 0.5 ? "$0" : sg0(r.on.total - r.off.total)}</b>{quiet ? " · no trade" : ""}</p>}
      </>}
    </div>;
  };
  const famEl = (fm: Family) => <div className="swc-grid">{fm.cards.map((c) => <article key={c.lines[0].k} className={`swc-card${!c.title && lineOn(f, c.lines[0]) !== lineOn(f0, c.lines[0]) ? " swc-chg" : ""}`}>
    {c.title && <h5 className="swc-card-t">{c.title}</h5>}
    {c.lines.map((l) => lineEl(l, !!c.title))}
    <p className="swc-line swc-muted">6 years: not in the six-year files</p>
  </article>)}</div>;
  return <section className="swc">
    <header className="swc-head">
      <h3>{title ?? `${name} switches`}</h3>
      {whatIf}
      <p className="swc-sub">Golden Map after the $17 cost, at the lot used ({p === "grid" ? "the Golden Grid lots" : p === "harvest" ? "its lot plan, 3 % cut" : "Top, Core and Wide at the tier lot"}) · {DD_WHAT[p]} · period: {label}
        {F.at ? <> · worked out {hm(F.at)}{F.old ? " (last visit, new figures coming)" : ""}</> : null}{F.total && F.done < F.total ? <> · {F.done} of {F.total} worked out…</> : null} · 6 years: the six-year files hold the versions&apos; switches only, none of these</p>
      {F.err && <p className="swc-sub swc-neg">These figures could not be worked out in this browser: {F.err.split("\n")[0]}</p>}
      {p === "signals" && <p className="swc-sub">The signals follow their own fixed set: these buttons are a what-if only and never change the lists. A gate switch drops the signals whose Golden Grid row it skips; an exit switch changes the signal&apos;s Golden Map result.</p>}
      {note}
      <p className="swc-total">{name} now{nChg ? " (what-if)" : ""}: {F.base ? <FigLine f={F.base} p={p} /> : loading ? "loading…" : "working out…"}{whatIf}</p>
    </header>
    {LAYOUT.map((fm) => fm.fold
      ? <details key={fm.fam} className="swc-fold"><summary className="swc-fam">{fm.fam} <small>· {fm.what} · {fm.cards.length} switches · click to open</small></summary>{famEl(fm)}</details>
      : <Fragment key={fm.fam}><h4 className="swc-fam">{fm.fam} <small>· {fm.what}</small></h4>{famEl(fm)}</Fragment>)}
  </section>;
}
