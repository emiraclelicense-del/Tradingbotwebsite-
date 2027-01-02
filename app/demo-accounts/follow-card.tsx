"use client";
// 28 Dec (team note, point 10b): the four demo accounts against their pages (app/demo-accounts/follow.ts, /api/demo-compare)
import { useEffect, useState } from "react";
import { FOLLOW, type CmpSum, type CmpT, type Compare, type FollowP } from "./follow";
import { csvDownload } from "../dashboard/ui";

const us = (v: number, d = 2) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const z = (v: number, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v);
const sg = (v: number | null, d = 2) => (v == null ? "—" : `${z(v, d) > 0 ? "+" : ""}${us(z(v, d), d)}`);
const cls = (v: number | null) => (v == null || Math.abs(v) < 0.005 ? "" : v > 0 ? "positive" : "negative");
const hms = (ms: number | null) => (ms == null ? "—" : new Date(ms).toISOString().slice(11, 19));
const secs = (ms: number | null) => (ms == null ? "" : `${ms >= 0 ? "+" : "−"}${Math.abs(ms) < 120000 ? `${Math.round(Math.abs(ms) / 1000)} s` : `${(Math.abs(ms) / 60000).toFixed(1)} min`}`);
const M = ({ v }: { v: number | null }) => <span className={cls(v)}>{sg(v)}</span>;

// run = an older start of the accounts (2 Jan 2027: a fresh start is a run of its own), "" = the one that goes on now
type Follow = { list: Compare[] | null; error: string; runs: string[]; run: string };
export function useFollow(on = true, run = ""): Follow {
  const [st, set] = useState<Follow>({ list: null, error: "", runs: [], run: "" });
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const go = () => fetch(`/api/demo-compare${run ? `?run=${run}` : ""}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `error ${r.status}`); return j; })
      .then((j) => { if (alive) set({ list: j.list, error: "", runs: j.runs ?? [], run }); }).catch((e) => { if (alive) set((s) => ({ ...s, error: `Could not read the demo record: ${e instanceof Error ? e.message : e}` })); });
    go(); const id = setInterval(go, 15000);
    return () => { alive = false; clearInterval(id); };
  }, [on, run]);
  return st.run === run ? st : { ...st, list: null };   // another run asked for: its figures only when they are here
}

export const SUM_HEAD = ["Trades page", "Trades demo", "Missed", "Extra", "Result page", "Result demo", "Gap", "from price and cost", "from lot", "from missed", "from extra", "closed on one side"];
export const sumCsv = (s: CmpSum) => [s.pageN, s.demoN, s.missed, s.extra, s.page, s.demo, s.gap, s.gPrice, s.gLot, s.gMissed, s.gExtra, s.gHalf].map((v) => Math.round(v * 100) / 100);
export function SumCells({ s }: { s: CmpSum }) {
  return <><td>{s.pageN}</td><td>{s.demoN}{s.waiting ? <span className="entry-sub">{s.waiting} waiting</span> : null}</td><td>{s.missed}</td><td>{s.extra}</td>
    <td><b><M v={s.page} /></b></td><td><b><M v={s.demo} /></b></td><td><b><M v={s.gap} /></b></td><td><M v={s.gPrice} /></td><td><M v={s.gLot} /></td><td><M v={s.gMissed} /></td><td><M v={s.gExtra} /></td><td><M v={s.gHalf} /></td></>;
}

const STATE: Record<CmpT["state"], string> = { same: "both closed", "both open": "both open", "page open": "demo closed, page open", "demo open": "page closed, demo open", waiting: "waiting for the demo", missed: "MISSED", extra: "EXTRA" };
const two = (page: string, demo: string, gap?: string) => <>{page}<span className="entry-sub">demo {demo}{gap ? ` (${gap})` : ""}</span></>;
const dLong = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const before = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const px = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(2));

export default function FollowSection() {
  const [run, setRun] = useState(""), { list, error, runs } = useFollow(true, run);
  const [p, setP] = useState<FollowP>("grid"), [diff, setDiff] = useState(false);
  const c = list?.find((x) => x.p === p) ?? null;
  const trades = (c?.trades ?? []).filter((t) => !diff || t.state === "missed" || t.state === "extra" || t.state === "page open" || t.state === "demo open" || (t.dLot ?? 0) !== 0), shown = trades.slice(0, 400);
  const csvT = () => csvDownload(`demo-against-page-${p}`, ["day", "play", "chart", "side", "state", "page entry utc", "demo entry utc", "page entry", "demo entry", "entry gap", "page exit utc", "demo exit utc", "page exit", "demo exit", "exit gap", "page lot", "demo lot", "page result", "demo result", "gap", "note"],
    trades.map((t) => [t.day, t.play, t.tf, t.dir === 1 ? "buy" : "sell", STATE[t.state], ...[t.page?.t0, t.demo?.t].map((x) => (x == null ? "" : new Date(x).toISOString())), t.page?.e ?? "", t.demo ? t.demo.e.toFixed(3) : "", t.dE == null ? "" : t.dE.toFixed(3),
      ...[t.page?.x, t.demo?.x].map((x) => (x == null ? "" : new Date(x).toISOString())), t.page?.px ?? "", t.demo?.px == null ? "" : t.demo.px.toFixed(3), t.dX == null ? "" : t.dX.toFixed(3), t.page?.lot ?? "", t.demo?.lot ?? "", t.page?.v ?? "", t.demo?.v == null ? "" : t.demo.v.toFixed(2), t.gap == null ? "" : t.gap.toFixed(2), t.note]));
  const csvD = () => csvDownload(`demo-against-page-days-${p}`, ["day", ...SUM_HEAD], (c?.days ?? []).map((d) => [d.day, ...sumCsv(d)]));
  // a block of its own: the page orders its cards (globals.css), here the order is the one written
  return <div className="demo-follow">
    {error && <p className="notice">{error}</p>}
    {runs.length > 1 && <section className="history-filters" aria-label="Start of the accounts">
      <fieldset className="time-filter"><legend>Accounts started · <b>{dLong(run || runs[runs.length - 1])}</b></legend><div className="time-filter-buttons">
        {[...runs].reverse().map((r, i) => { const v = i ? r : "", on = run === v, next = runs[runs.length - i]; return <button key={r} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => setRun(v)}>{on ? "✓ " : ""}{i ? `Before: ${dLong(r)} to ${dLong(before(next))}` : `Now: since ${dLong(r)}`}</button>; })}</div></fieldset>
    </section>}
    <section className="table-card">
      <div className="table-title"><h2>Demo accounts against the pages</h2><span>from {list?.[0]?.from ?? "…"}{run ? " · an older start, not in the totals of now" : ""} · the page&apos;s Ladder line, same lots</span></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Account</th><th>Balance now</th><th>Open now</th>{SUM_HEAD.map((h) => <th key={h}>{h}</th>)}<th>If every open trade hit its stop</th><th>Account stop at</th></tr></thead>
        <tbody>{list ? list.map((x) => <tr key={x.p}><td><b>{x.name}</b><span className="entry-sub">{x.login ? `MT5 ${x.login}` : "no trade yet"}{x.feed ? "" : " · the page's line could not be read"}</span></td><td>{us(x.balance)}<span className="entry-sub">start {us(x.start, 0)} · highest {us(x.high)}</span></td>
          <td>{x.openN}{x.openN ? <span className="entry-sub">{x.openLots.toFixed(2)} lots</span> : null}</td><SumCells s={x.total} /><td><M v={x.openN ? x.atStops : 0} /></td><td>{us(x.stopLine)}<span className="entry-sub">day start {us(x.dayStart)}{x.step == null ? "" : ` · step ${x.step}`}</span></td></tr>) : <tr><td colSpan={17}>Reading…</td></tr>}</tbody>
      </table></div>
      <p className="news-source">Page = the trades of the account card&apos;s Ladder line, results after the page&apos;s cost a lot. Demo = what the account really did, with the broker&apos;s prices and costs. Gap = demo minus page = price and cost (the same trades at the same lot) + lot + missed trades + extra trades + trades closed on one side only so far.
        Missed = on the page but not in the account: the EA does not enter more than 5 minutes late, more than 5 dollars worse than the page, or past the stop or first target; a trade under 10 minutes old counts as waiting. Balance now = the start balance plus the closed demo trades; money put in or taken out at the broker is not a trade. Day start and step = the closed balance at the start of the trading day and the Ladder step it gives (Golden Breakout has a lot rule of its own).</p>
    </section>
    <section className="history-filters" aria-label="Product">
      <fieldset className="time-filter"><legend>Account · selected: <b>{FOLLOW.find((a) => a.p === p)!.name}</b></legend><div className="time-filter-buttons">
        {FOLLOW.map((a) => <button key={a.p} type="button" className={p === a.p ? "active" : ""} aria-pressed={p === a.p} onClick={() => setP(a.p)}>{p === a.p ? "✓ " : ""}{a.name}</button>)}</div></fieldset>
      <fieldset className="time-filter"><legend>Trades</legend><div className="time-filter-buttons">
        {[false, true].map((x) => <button key={String(x)} type="button" className={diff === x ? "active" : ""} aria-pressed={diff === x} onClick={() => setDiff(x)}>{diff === x ? "✓ " : ""}{x ? "Only differences" : "All trades"}</button>)}</div></fieldset>
    </section>
    <section className="table-card">
      <div className="table-title"><h2>Day by day · {c?.name ?? ""}</h2><button type="button" className="tv-export" onClick={csvD} disabled={!c?.days.length}>CSV</button></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Trading day</th>{SUM_HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{c?.days.length ? <>{c.days.map((d) => <tr key={d.day}><td>{d.day}</td><SumCells s={d} /></tr>)}<tr><td><b>All days</b></td><SumCells s={c.total} /></tr></> : <tr><td colSpan={13}>No trade yet since the start.</td></tr>}</tbody>
      </table></div>
    </section>
    <section className="table-card">
      <div className="table-title"><h2>Trade by trade · {c?.name ?? ""} ({trades.length > shown.length ? `newest ${shown.length} of ${trades.length}` : trades.length})</h2><button type="button" className="tv-export" onClick={csvT} disabled={!trades.length}>CSV</button></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Trading day</th><th>Trade</th><th>State</th><th>Entry (UTC)</th><th>Entry price</th><th>Exit (UTC)</th><th>Exit price</th><th>Lot</th><th>Result</th><th>Gap</th><th>Note</th></tr></thead>
        <tbody>{shown.length ? shown.map((t) => { const g = t.page, d = t.demo; return <tr key={`${t.key}|${d?.login ?? ""}`}><td>{t.day}</td><td>{t.play} {t.tf}<span className="entry-sub">{t.dir === 1 ? "BUY" : "SELL"}</span></td><td className={t.state === "missed" || t.state === "extra" ? "negative" : ""}>{STATE[t.state]}</td>
          <td>{two(hms(g?.t0 ?? null), hms(d?.t ?? null), secs(t.dT))}</td><td>{two(px(g?.e), px(d?.e), t.dE == null ? "" : sg(t.dE))}</td><td>{two(g && g.v == null ? "open" : hms(g?.x ?? null), d?.open ? "open" : hms(d?.x ?? null), secs(t.dTx))}</td><td>{two(px(g?.px), px(d?.px), t.dX == null ? "" : sg(t.dX))}</td>
          <td>{two(g ? g.lot.toFixed(2) : "—", d ? d.lot.toFixed(2) : "—", t.dLot ? sg(t.dLot) : "")}</td><td><M v={g?.v ?? null} /><span className="entry-sub">demo {sg(d?.v ?? null)}{d?.open && d.banked ? ` · ${sg(d.banked)} banked` : ""}</span></td><td><b><M v={t.gap} /></b></td><td>{t.note || "—"}</td></tr>; })
          : <tr><td colSpan={11}>{diff && c?.trades.length ? "No differences." : "No trade yet since the start."}</td></tr>}</tbody>
      </table></div>
      <p className="news-source">First line = the page, second line = the demo account with the gap in brackets. Price gaps in dollars an ounce, minus = worse for the demo. Closed by: stop, target, page (the page closed it), day end or account stop. A trade closed in two halves shows the average exit price and the last exit time, on both sides. A target order lies $0.09 before the page&apos;s target, so that the broker&apos;s price reaches it when the page&apos;s does.</p>
    </section>
  </div>;
}
