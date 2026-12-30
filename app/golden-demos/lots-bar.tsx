"use client";
// 24 Dec (team, compounding option): "Lots: Page / Fixed / Ladder / Weekly" at the top of the Golden Dashboard and of the Golden
// Grid, Golden Harvest and Golden Signals pages. Page = the lots as the page shows them (the default); Fixed / Ladder / Weekly =
// every figure of the page at that account line's lots (the rules of the account cards, acct-lines.ts)
import { createContext } from "react";
import type { AcctMode } from "./acct-lines";

export type LotsMode = "page" | AcctMode;
export const LOTS_MODES: [LotsMode, string][] = [["page", "Page"], ["fixed", "Fixed"], ["ladder", "Ladder"], ["weekly", "Weekly"]];
export const isLotsMode = (v: unknown): v is LotsMode => LOTS_MODES.some(([m]) => m === v);

// the page's Lots choice for the parts that read it (switch cards): lots and the account of the line (0 with Page)
export const LotsCtx = createContext<{ lots: LotsMode; acct: number }>({ lots: "page", acct: 0 });
// a dollar figure and its part of the account (with an account line)
export const pctOf = (v: number, acct: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs((v / acct) * 100).toFixed(2)}%`;

export default function LotsBar({ value, onChange, acct, name, skipped, start, className = "", dash = false }: { start?: number; value: LotsMode; onChange: (v: LotsMode) => void; acct: number; name: string; skipped?: number; className?: string; dash?: boolean }) {
  const what = value === "page"
    ? <>Page = the lots as this page shows them. Fixed, Ladder and Weekly = every figure at that line of the {name} account card (${acct.toLocaleString("en-US")} account).</>
    : <>Every figure at the <b>{LOTS_MODES.find(([m]) => m === value)![1]}</b> line of the {name} ${acct.toLocaleString("en-US")} account ({start != null ? <>the balance of its demo account line at the start of the day, ${Math.round(start).toLocaleString("en-US")}</> : "from the start of the period"}), in dollars and in % of the account{skipped ? <> · {skipped} trade{skipped === 1 ? "" : "s"} not placed (7% side limit / account stop), shown as skipped</> : null}.</>;
  // the Golden Dashboard: in its own button style, under the product choice
  if (dash) return <div className={`gd-lots ${className}`} role="group" aria-label="Lots"><span className="gd-lots-l">Lots</span>
    <div className="gd-products gd-lots-b">{LOTS_MODES.map(([m, l]) => <button key={m} type="button" className={value === m ? "on" : ""} aria-pressed={value === m} onClick={() => onChange(m)}>{l}</button>)}</div>
    <small className="gd-sub gd-lots-t">{what}</small></div>;
  return <fieldset className={`time-filter gm-timebar gm-lotsbar ${className}`} aria-label="Lots"><legend>Lots</legend>
    <div className="time-filter-buttons gm-time-buttons">
      {LOTS_MODES.map(([m, l]) => <button key={m} type="button" className={value === m ? "active" : ""} aria-pressed={value === m} onClick={() => onChange(m)}>{l}</button>)}
    </div>
    <p className="period-line">{what}</p>
  </fieldset>;
}
