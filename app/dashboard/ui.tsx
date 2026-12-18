"use client";
// Golden Dashboard: small shared pieces (money, times, the width of a box, CSV download, tiles)
import { useEffect, useState, type ReactNode } from "react";
import { PKT } from "../golden-demos/engine";

export const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
export const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
export const tone = (v: number) => (v > 0 ? "gd-pos" : v < 0 ? "gd-neg" : "");
export const lots = (v: number) => v.toFixed(2);
export const hmP = (ms: number) => (Number.isFinite(ms) ? new Date(ms + PKT).toISOString().slice(11, 16) : "—");
export const hmU = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : "—");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayP = (ms: number) => { const d = new Date(ms + PKT); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
export const tfName = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);
// a time in PKT, with UTC beside it when chosen
export const when = (ms: number, utc: boolean) => (utc ? `${hmP(ms)} PKT · ${hmU(ms)} UTC` : `${hmP(ms)}`);

// the width of a box (a callback ref, so a box that appears later is measured too)
export function useWidth<T extends HTMLElement>(fallback = 320) {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => { if (!el) return; setW(Math.max(260, Math.floor(el.getBoundingClientRect().width))); const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.floor(e.contentRect.width)))); ro.observe(el); return () => ro.disconnect(); }, [el]);
  return [setEl, w] as const;
}

export function csvDownload(name: string, head: string[], rows: (string | number | null)[][]) {
  const q = (v: string | number | null) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob([[head, ...rows].map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const CsvButton = ({ onClick }: { onClick: () => void }) => <button type="button" className="gd-csv" onClick={onClick} title="Download this table (CSV)">CSV ↓</button>;

// a tile: label, value, note on the shared row lines of its row (grid-template-rows: subgrid)
export const Tile = ({ label, value, note, tip, cls = "" }: { label: string; value: ReactNode; note?: ReactNode; tip?: string; cls?: string }) =>
  <article className={`gd-tile ${cls}`} title={tip}><span className="gd-tile-l">{label}{tip ? <i className="gd-info" aria-hidden>ⓘ</i> : null}</span><strong className="gd-tile-v">{value}</strong><small className="gd-tile-n">{note ?? ""}</small></article>;

export const Card = ({ title, sub, right, children, cls = "" }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; cls?: string }) =>
  <section className={`gd-card ${cls}`}><header className="gd-card-h"><div><h3>{title}</h3>{sub ? <p className="gd-sub">{sub}</p> : null}</div>{right}</header>{children}</section>;
