"use client";
// Kaiser 23 Dec note 6 (switch cards, display only): the switches of one product as cards, in the groups and order of the Golden
// Grid page: On / Off, what it did in the period, the five figures with it on and with it off, "Switch on makes" (On minus Off),
// the paper lines, and the six years. Golden Grid, Golden Harvest (its own board) or Golden Signals (a what-if only: the lists
// keep their fixed set). Two cards a row on a wide screen, one on a narrow phone.
import { Fragment, useMemo, type ReactNode } from "react";
import type { GoldenData } from "../golden-demos/engine";
import type { Fig } from "./compute";
import { CARD_FAMILIES, CARD_KEYS, LOT_KEYS, PRODUCT_NAME, onOf, paperOf, swOf, type CardProduct } from "./list";
import { useFlips } from "./use-flips";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const tone = (v: number) => (v > 0.5 ? "swc-pos" : v < -0.5 ? "swc-neg" : "");
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
const hm = (iso: string) => { const t = new Date(iso); return Number.isFinite(t.getTime()) ? `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")} UTC` : ""; };
export const DD_WHAT: Record<CardProduct, string> = {
  grid: "drawdown = closed trades only, in the order they closed",
  harvest: "drawdown = with the open trades, minute by minute",
  signals: "drawdown = closed results only, in entry order",
};
const UNIT: Record<CardProduct, string> = { grid: "trades", harvest: "trades", signals: "signals" };

// one line of figures: total · trades · drawdown · worst day · losing days
export function FigLine({ f, p }: { f: Fig; p: CardProduct }) {
  if (!f.n) return <>{usd0(0)} · no trade</>;
  return <><b className={tone(f.total)}>{usd0(f.total)}</b> · {f.n.toLocaleString("en-US")} {UNIT[p]} · drawdown {f.dd < -0.5 ? usd0(f.dd) : "none"} · worst day {f.worst ? <>{dayName(f.worst.day)} {usd0(f.worst.usd)}</> : "none"} · {f.losing} losing {f.losing === 1 ? "day" : "days"}</>;
}

export type SwitchCardsProps = {
  p: CardProduct; data: GoldenData; loading: boolean; from: number; to: number; label: string;
  chg: Record<string, boolean>; onSw: (k: string, v: boolean) => void; onReset: () => void;
  // the Golden Grid: what the switch did (the engine's switch line) and its paper lines, from the page
  did?: (k: string, li: number | null) => ReactNode; paper?: (k: string) => ReactNode; title?: string; note?: ReactNode;
  on?: boolean;   // false: not worked out (a closed block)
};

export default function SwitchCards({ p, data, loading, from, to, label, chg, onSw, onReset, did, paper, title, note, on: run = true }: SwitchCardsProps) {
  const f = useMemo(() => swOf(p, chg), [p, chg]);
  // the lot switches are not used on the signals: not worked out there
  const keys = useMemo(() => (p === "signals" ? CARD_KEYS.filter((k) => !LOT_KEYS.has(k)) : CARD_KEYS), [p]);
  const F = useFlips(p, data, loading, f, keys, from, to, run);
  const nChg = Object.keys(chg).length, name = PRODUCT_NAME[p];
  const whatIf = nChg > 0 ? <span className="swc-whatif">What-if: {nChg} {nChg === 1 ? "switch" : "switches"} changed <button type="button" onClick={onReset}>Reset</button></span> : null;
  return <section className="swc">
    <header className="swc-head">
      <h3>{title ?? `${name} switches`}</h3>
      {whatIf}
      <p className="swc-sub">Golden Map after the $17 cost, at the lot used ({p === "grid" ? "the Golden Grid lots" : p === "harvest" ? "its lot plan, 3 % cut" : "Top, Core and Wide at the tier lot"}) · {DD_WHAT[p]} · period: {label}
        {F.at ? <> · worked out {hm(F.at)}{F.old ? " (last visit, new figures coming)" : ""}</> : null}{F.total && F.done < F.total ? <> · {F.done} of {F.total} switches worked out…</> : null} · 6 years: the six-year files hold the versions&apos; switches only, none of these</p>
      {F.err && <p className="swc-sub swc-neg">These figures could not be worked out in this browser: {F.err.split("\n")[0]}</p>}
      {p === "signals" && <p className="swc-sub">The signals follow their own fixed set: these buttons are a what-if only and never change the lists. A gate switch drops the signals whose Golden Grid row it skips; an exit switch changes the signal&apos;s Golden Map result.</p>}
      {note}
      <p className="swc-total">{name} now{nChg ? " (what-if)" : ""}: {F.base ? <FigLine f={F.base} p={p} /> : loading ? "loading…" : "working out…"}{whatIf}</p>
    </header>
    {CARD_FAMILIES.map(([fam, what, list]) => <Fragment key={fam}>
      <h4 className="swc-fam">{fam} <small>· {what}</small></h4>
      <div className="swc-grid">{list.map((s) => {
        const on = onOf(f, s.k), pap = paperOf(f, s.k), changed = s.k in chg, lot = p === "signals" && LOT_KEYS.has(s.k), r = F.res[s.k];
        const btn = (v: boolean, txt: string) => <button type="button" className={on === v ? "active" : ""} aria-pressed={on === v} disabled={lot} onClick={() => onSw(s.k, v)}>{on === v ? "✓ " : ""}{txt}</button>;
        const quiet = r && !r.did.skipped && !r.did.taken && !r.did.changed && Math.abs(r.on.total - r.off.total) < 0.5;
        return <article key={s.k} className={`swc-card${changed ? " swc-chg" : ""}`}>
          <div className="swc-card-h"><b>{s.label}</b>{changed ? <small className="swc-whatif-tag"> · what-if</small> : null}
            <span className="swc-btns">{btn(true, "On")}{btn(false, pap ? "Paper" : "Off")}</span></div>
          {lot ? <p className="swc-line swc-muted">Not used on signals (each signal has its tier lot).</p> : <>
            <p className="swc-line">{did?.(s.k, s.li) ?? (r ? (quiet ? <>Did nothing in this period: 0, no trade</> : <>What it did ({UNIT[p]}): {[r.did.skipped ? `${r.did.skipped.toLocaleString("en-US")} skipped` : "", r.did.taken ? `${r.did.taken.toLocaleString("en-US")} taken` : "", r.did.changed ? `${r.did.changed.toLocaleString("en-US")} changed` : ""].filter(Boolean).join(" · ") || "no trade"}</>) : <span className="swc-muted">What it did: working out…</span>)}</p>
            {paper?.(s.k)}
            <p className={`swc-line${on ? " swc-now" : ""}`}><span className="swc-k">On</span> {r ? <FigLine f={r.on} p={p} /> : <span className="swc-muted">working out…</span>}</p>
            <p className={`swc-line${!on ? " swc-now" : ""}`}><span className="swc-k">{pap ? "Paper" : "Off"}</span> {r ? <FigLine f={r.off} p={p} /> : <span className="swc-muted">working out…</span>}</p>
            {r && <p className="swc-line swc-makes">Switch on makes <b className={tone(r.on.total - r.off.total)}>{Math.abs(r.on.total - r.off.total) < 0.5 ? "$0" : sg0(r.on.total - r.off.total)}</b>{quiet ? " · no trade" : ""}</p>}
            <p className="swc-line swc-muted">6 years: not in the six-year files</p>
          </>}
        </article>;
      })}</div>
    </Fragment>)}
  </section>;
}
