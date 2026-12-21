// Golden Dashboard: money, times and chart names as text (no React, so the connector can use them too)
import { PKT } from "../golden-demos/engine";

// Kaiser 21 Dec: the minus sign (−), and zero shown as $0 without a sign
export const usd0 = (v: number) => { const r = Math.round(Math.abs(v)); return `${v < 0 && r > 0 ? "−" : ""}$${r.toLocaleString("en-US")}`; };
export const sg0 = (v: number) => `${Math.round(v) > 0 ? "+" : ""}${usd0(v)}`;
export const tone = (v: number) => (v > 0 ? "gd-pos" : v < 0 ? "gd-neg" : "");
export const lots = (v: number) => v.toFixed(2);
export const hmP = (ms: number) => (Number.isFinite(ms) ? new Date(ms + PKT).toISOString().slice(11, 16) : "—");
export const hmU = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : "—");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayP = (ms: number) => { const d = new Date(ms + PKT); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
export const tfName = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);
// a time in PKT, with UTC beside it when chosen
export const when = (ms: number, utc: boolean) => (utc ? `${hmP(ms)} PKT · ${hmU(ms)} UTC` : `${hmP(ms)}`);

