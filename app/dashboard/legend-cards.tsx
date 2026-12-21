"use client";
// Kaiser 21 Dec (Today design): the two reference cards at the end of the Today page, as drawn: "Chart marks and colours" (gold
// today with our trades, the same in every chart) and "Colours" (light · dark (Presentation)). The marks show the light values.
import type { ReactNode } from "react";

const I = ({ children }: { children: ReactNode }) => <svg width="34" height="24" viewBox="0 0 34 24" aria-hidden style={{ flexShrink: 0 }}>{children}</svg>;
const dash = (c: string, d = "4 3", w = 2) => <line x1="3" x2="31" y1="12" y2="12" stroke={c} strokeWidth={w} strokeDasharray={d} />;
const MARKS: [ReactNode, string, string][] = [
  [<path key="a" d="M17 4 L27 20 L7 20 Z" fill="#1F5FBF" />, "Buy entry", "#1F5FBF"],
  [<path key="b" d="M17 20 L27 4 L7 4 Z" fill="#E0702B" />, "Sell entry", "#E0702B"],
  [<circle key="c" cx="17" cy="12" r="6.5" fill="#1E8E5A" stroke="#fff" strokeWidth="2.5" />, "Closed in profit", "#1E8E5A"],
  [<circle key="d" cx="17" cy="12" r="6.5" fill="#C2362F" stroke="#fff" strokeWidth="2.5" />, "Stopped out (loss)", "#C2362F"],
  [<circle key="e" cx="17" cy="12" r="6.5" fill="#8A9692" stroke="#fff" strokeWidth="2.5" />, "Closed at entry (zero)", "#8A9692"],
  [<g key="f"><circle cx="17" cy="12" r="7" fill="#fff" stroke="#1E8E5A" strokeWidth="2" /><path d="M17,5 A7,7 0 0 0 17,19 Z" fill="#1E8E5A" /></g>, "Half closed at first target", "#1E8E5A"],
  [dash("#1F5FBF"), "Entry line", "side colour"],
  [dash("#C2362F"), "Stop line", "#C2362F"],
  [dash("#1E8E5A"), "First target line", "#1E8E5A"],
  [<line key="g" x1="3" x2="31" y1="12" y2="12" stroke="#B5820F" strokeWidth="2.5" />, "EMA 50", "#B5820F"],
  [<g key="h"><line x1="12" x2="12" y1="3" y2="21" stroke="#1E8E5A" strokeWidth="1.5" /><rect x="9" y="7" width="6" height="10" fill="#1E8E5A" /><line x1="22" x2="22" y1="3" y2="21" stroke="#C2362F" strokeWidth="1.5" /><rect x="19" y="5" width="6" height="12" fill="#C2362F" /></g>, "Candles up / down", "#1E8E5A / #C2362F"],
  [<g key="i"><rect x="1" y="5" width="32" height="14" rx="3" fill="#111816" /><text x="17" y="15.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fff">3645</text></g>, "Price now", "#111816"],
  [dash("#9AA7A3", "2 3", 1.5), "Yesterday high / low / close", "#9AA7A3"],
  [<rect key="j" x="3" y="4" width="28" height="16" rx="2" fill="#F2F6F5" />, "Community hours shading", "#F2F6F5"],
];
const COLOURS: [string, string, string][] = [
  ["Page", "#EEF3F2", "#07090A"], ["Cards", "#FFFFFF", "#111517"], ["Inner boxes", "#F7FAF9", "#171C1F"],
  ["Borders", "#DCE4E2", "#2A3136"], ["Row lines", "#E6ECEA", "#22292D"], ["Text", "#111816", "#F2F4F5"],
  ["Small print", "#5E6B67", "#B3BDC2"], ["Profit, won", "#1E8E5A", "#4CCB8B"], ["Loss, lost", "#C2362F", "#FF6B6B"],
  ["Gold buttons", "#D4A72C", "#D4A72C"], ["Gold border", "#A9811C", "#A9811C"], ["Text on gold", "#1B1405", "#1B1405"],
  ["Green band", "#E5F4EC", "#132A1F"], ["Green band text", "#1D6A46", "#5ED79A"], ["Buy", "#1F5FBF", "#5CA8FF"],
  ["Sell", "#E0702B", "#FF9A5C"],
];
const sw = (c: string) => <i className="gd-swatch" style={{ background: c }} />;

export function MarksCard() {
  return <section className="gd-card gd-big"><header className="gd-card-h"><div><h3>Chart marks and colours</h3><p className="gd-sub">gold today with our trades · the same in every chart</p></div></header>
    <div className="gd-ref3">{MARKS.map(([ic, name, hex]) => <div key={name}><I>{ic}</I><span className="gd-ref-n">{name}</span><span className="gd-ref-h">{hex}</span></div>)}</div>
    <p className="gd-sub gd-ref-note">Entry marks use the side colour (never green or red). Closed marks use the result: green profit, red loss, grey zero. White ring so they stand out on candles.</p>
  </section>;
}
export function ColoursCard() {
  return <section className="gd-card gd-big"><header className="gd-card-h"><div><h3>Colours</h3><p className="gd-sub">light · dark (Presentation)</p></div></header>
    <div className="gd-ref3">{COLOURS.map(([name, l, d]) => <div key={name}>{sw(l)}{sw(d)}<span className="gd-ref-n">{name}</span><span className="gd-ref-h">{l} · {d}</span></div>)}</div>
    <p className="gd-sub gd-ref-note">Profit is always green and loss always red, also in dark. Zero has no colour. Font Plus Jakarta Sans 400–800; numbers tabular, right-aligned; text left-aligned.</p>
  </section>;
}
