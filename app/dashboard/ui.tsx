"use client";
// Golden Dashboard: small shared pieces (money, times, the width of a box, CSV download, tiles)
import { useEffect, useState, type ReactNode } from "react";

export * from "./ui-text";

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
