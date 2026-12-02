"use client";

import { useEffect } from "react";
import SiteNav from "../site-nav";
import { COMMON_RULES, STRATEGIES, type StrategyKey } from "../strategy-info";

const ORDER: StrategyKey[] = ["lux", "bounce", "bsched"];

// one row of the comparison: label + the value of each strategy
const ROWS: [string, string, string, string][] = [
  ["Order blocks traded", "Every fresh order block", "Only in a pot: P1, P2, P3", "P1 (with trend ADX 26-40), P2 (against ADX 21-25), P3 (against ADX 40+), P4 (with trend ADX 20-25, M5-M30)"],
  ["Sessions", "24 hours", "24 hours", "Asia P1-P4 · London P1 P3 · New York P1 P2 · pause 02:45-04:15 PKT"],
  ["News", "No pause", "No pause", "No new entries 60 min before - 30 min after FOMC / CPI / NFP and 30 min after a price shock"],
  ["Overnight / weekend", "Trades run until TP / BE / SL", "Trades run until TP / BE / SL", "Everything closed at 02:45 PKT (Closed 02:45)"],
  ["Pending limits cancelled when", "A closer order block comes / the order block is gone / TP1", "+ the pot closes (back when it opens)", "+ the pot, session or news window closes; first touch only: a blocked first touch is never traded later"],
  ["Alert id", "_tg", "_adx", "_bs"],
  ["Traded by", "GOLD EA v1.76 - live accounts M10 / M15 / M20", "Bounce Back EA (demo, magic 9966)", "Bounce Schedule EA (demo, magic 9977) - closes all at 02:45 PKT itself too"],
];

export default function StrategiesPage() {
  useEffect(() => { document.body.dataset.theme = "dark"; }, []);
  return <main className="dark-theme tv-wide">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">TRADINGVIEW · STRATEGIES</p>
      <h1>Which <span>strategy</span> does what</h1>
      <p className="subhead">The three TradingView order block scripts share one engine; they differ in which order blocks they trade and when. Example: a BUY order block with the H1 trend, ADX 22, at 13:00 PKT (London) - Touch &amp; Go trades it, Bounce Back skips it (trend too weak), Bounce Schedule calls it P4 but London does not trade P4 (in Asia it would).</p></div></section>

    <section className="table-card">
      <div className="table-wrap"><table className="entries-table tv-table tv-compare"><thead><tr><th></th>{ORDER.map((k) => <th key={k}><a href={STRATEGIES[k].href}>{STRATEGIES[k].name}</a><span className="entry-sub">{STRATEGIES[k].script}</span></th>)}</tr></thead>
        <tbody>{ROWS.map(([label, ...vals]) => <tr key={label}><td><b>{label}</b></td>{vals.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
    </section>

    <section className="tv-strategy-grid">
      {ORDER.map((k) => { const s = STRATEGIES[k]; return <article key={k} className="table-card tv-strategy-card">
        <h2>{s.name}</h2><p className="subhead">{s.summary}</p>
        <p className="tv-strategy-traded">{s.traded}</p>
        <ul>{s.rules.map((r) => <li key={r}>{r}</li>)}</ul>
        <a className="tv-strategy-link" href={s.href}>Open the {s.tab} tab →</a>
      </article>; })}
    </section>

    <section className="table-card tv-strategy-card">
      <h2>Same in every strategy</h2>
      <ul>{COMMON_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
    </section>
  </main>;
}
