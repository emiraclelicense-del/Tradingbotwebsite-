"use client";
// Golden Dashboard, Switches tab (20 Dec pack, step 2): today's state of each switch, what each switch did over the live
// weeks and the six back-test years (days closed, trades skipped, what the skipped trades would have made: "net saved"), and the
// switch log (one row for every day a switch was closed). Live: the page's own switch states and versions (versions-live.ts; the
// first 20 live days take the trend switch and S1 from the team's file); back-test: The team's files.
import type { ReactNode } from "react";
import { Card, tone } from "./ui";
import { vName, type DataSrc, type SwDay, type VDay, type VersionK } from "./versions";
import type { VData } from "./versions-view";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dlong = (d: string) => { const t = new Date(`${d}T12:00:00Z`); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
const k1 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
const k0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { maximumFractionDigits: 0 })}k`;
const Pill = ({ k, children }: { k: "bad" | "good" | "warn" | "off"; children: ReactNode }) => <span className={`gd-pill gd-pill-${k}`}>{children}</span>;
const trendPill = (t: SwDay["trend"]) => (t === "up" ? <Pill k="good">Up ↑</Pill> : t === "down" ? <Pill k="bad">Down ↓</Pill> : <Pill k="off">—</Pill>);
const openPill = (closed: boolean) => (closed ? <Pill k="warn">Closed</Pill> : <Pill k="good">Open</Pill>);

// one switch over a run of days: days closed, trades skipped, net saved (= minus what the skipped trades would have made)
type Did = { days: number; n: number; saved: number | null };
function didOf(sw: SwDay[], ds: VDay[], which: "ts" | "s1" | "fed" | "cap" | "aside"): Did {
  if (which === "cap") { const xs = ds.filter((d) => d.cap); return { days: xs.length, n: xs.reduce((a, d) => a + (d.off ?? 0), 0), saved: xs.length ? -xs.reduce((a, d) => a + (d.offV ?? 0), 0) : null }; }
  if (which === "aside") { const xs = ds.filter((d) => d.aside); return { days: xs.length, n: xs.reduce((a, d) => a + (d.off ?? 0), 0), saved: xs.length ? -xs.reduce((a, d) => a + (d.offV ?? 0), 0) : null }; }
  const days = sw.filter((s) => s[which]).length, n = ds.reduce((a, d) => a + (d.sk?.[which] ?? 0), 0), v = ds.reduce((a, d) => a + (d.skv?.[which] ?? 0), 0);
  return { days, n, saved: n ? -v : null };
}

export default function Switches({ vd, ver, src, from, to, label, btYear }: { vd: VData; ver: VersionK; src: DataSrc; from: string; to: string; label: string; btYear: string }) {
  // Golden Origin has none of these switches: show what they did for Golden Shield (its safe version) and say so
  const v = ver === "origin" ? "shield" : ver;
  const live = vd.live[v], bt = vd.bt[v];
  const today = vd.swNow ?? vd.swLive[vd.swLive.length - 1], todayDay = live.find((d) => d.day === today?.day);
  const cards: { k: "ts" | "s1" | "fed" | "cap" | "aside"; name: string; what: string; where: string; daysName: string }[] = [
    { k: "ts", name: "Trend switch", what: "Against-trend Bounces and Reclaims are skipped when that group's last 20 trading days add up to a loss", where: "In Shield, Power, Balance", daysName: "Days closed" },
    { k: "s1", name: "S1", what: "M1–M6 Bounces and Reclaims against the daily EMA are skipped when their last 5 trading days add up to a loss", where: "In Shield, Power, Balance", daysName: "Days closed" },
    { k: "fed", name: "Fed day", what: "No trades over the whole Fed trading day (from 17:00 New York the evening before)", where: "In Shield, Power, Balance", daysName: "Fed days" },
    { k: "cap", name: "Weekly cap", what: "Stop for the week at −$10,000 (lot used, base lot 0.1), when ATR 14 ≥ 30; checked at each day's close", where: "In Shield, Power, Balance", daysName: "Days stopped" },
    ...(v === "shield" || v === "balance" ? [{ k: "aside" as const, name: "Stand-aside", what: "No trading the next day while the version's own 1-lot line without the rule is below its 20-day average", where: "In Shield and Balance", daysName: "Days aside" }] : []),
  ];
  // the log: the days a switch was closed (live: the period chosen; back-test: the year chosen)
  const sw = src === "live" ? vd.swLive.filter((s) => s.day >= from && s.day <= to) : vd.swBt.filter((s) => btYear === "all" || s.day.startsWith(btYear));
  const dayOf = new Map((src === "live" ? live : bt).map((d) => [d.day, d]));
  const log = sw.filter((s) => s.ts || s.s1 || s.fed || dayOf.get(s.day)?.cap || dayOf.get(s.day)?.aside).reverse();
  const SHOW = 400;
  return <div className="gd-sec">
    {ver === "origin" && <p className="gd-banner"><b>Golden Origin</b> runs none of these switches (it is today&apos;s page). The figures below are Golden Shield&apos;s; pick a version above to see its own.</p>}
    <Card title="Today" sub={today ? <>{dlong(today.day)} · read at the previous close</> : "no switch states yet"}>
      {today && <dl className="gd-swtoday">
        <div><dt>Trend side</dt><dd>{trendPill(today.trend)}{today.flip ? <small> turn flip</small> : null}</dd></div>
        <div><dt>Trend switch</dt><dd>{openPill(today.ts)}</dd></div>
        <div><dt>S1</dt><dd>{openPill(today.s1)}</dd></div>
        <div><dt>Fed day</dt><dd>{today.fed ? <Pill k="warn">Fed day</Pill> : <Pill k="off">No</Pill>}</dd></div>
        <div><dt>Weekly cap</dt><dd>{todayDay?.cap ? <Pill k="warn">Stopped</Pill> : <Pill k={today.cap ? "good" : "off"}>{today.cap ? "Open" : "Asleep"}{today.atr != null ? ` · ATR ${Math.round(today.atr)}` : ""}</Pill>}</dd></div>
        <div><dt>Stand-aside</dt><dd>{v === "power" ? <Pill k="off">Not in Power</Pill> : todayDay?.aside ? <Pill k="warn">Aside</Pill> : <Pill k="good">Trading</Pill>}</dd></div>
        <div><dt>X7</dt><dd><Pill k="off">Asleep</Pill></dd></div>
      </dl>}
    </Card>
    <Card title="What each switch did" sub={<>skipped trades at {vName(v)}&apos;s own exits · Live = the team zones since 26 Oct · 6 years = the back-test</>}>
      <div className="gd-swcards">{cards.map((c) => { const a = didOf(vd.swLive, live, c.k), b = didOf(vd.swBt, bt, c.k);
        return <article key={c.k}><h4>{c.name}</h4>
          <table><thead><tr><th /><th>Live</th><th>6 years</th></tr></thead><tbody>
            <tr><td>{c.daysName}</td><td>{a.days}</td><td>{b.days.toLocaleString("en-US")}</td></tr>
            <tr><td>Trades skipped</td><td>{a.n ? a.n.toLocaleString("en-US") : "0"}</td><td>{b.n ? b.n.toLocaleString("en-US") : "—"}</td></tr>
            <tr><td>Net saved</td><td className={a.saved == null ? "" : tone(a.saved)}>{a.saved == null ? "—" : k1(a.saved)}</td><td className={b.saved == null ? "" : tone(b.saved)}>{b.saved == null ? "—" : k0(b.saved)}</td></tr>
          </tbody></table>
          <p>{c.what}</p><p className="gd-sub">{c.where}</p></article>; })}</div>
      <p className="gd-sub gd-vnote">&quot;Net saved&quot; = what the skipped trades would have lost (+, money saved) or made (−, money given up). A switch is judged over many weeks, never on one day.</p>
    </Card>
    <Card title="Switch log" sub={<>the days a switch was closed · {src === "live" ? `live team zones · ${label}` : `back-test ${btYear === "all" ? "2021–2026" : btYear}`} · {vName(v)}</>}>
      {log.length ? <div className="gd-vtable"><table><thead><tr><th>Day</th><th>Trend</th><th>Trend switch</th><th>S1</th><th>Fed</th>{log.some((s) => dayOf.get(s.day)?.cap || dayOf.get(s.day)?.aside) ? <th>Stopped</th> : null}<th>Skipped</th><th>Would have made</th><th>Day result</th></tr></thead>
        <tbody>{log.slice(0, SHOW).map((s) => { const d = dayOf.get(s.day), stopCol = log.some((x) => dayOf.get(x.day)?.cap || dayOf.get(x.day)?.aside);
          const n = d ? d.skipped + (d.cap || d.aside ? d.off ?? 0 : 0) : 0, val = d ? d.skippedV + (d.cap || d.aside ? d.offV ?? 0 : 0) : 0;
          return <tr key={s.day}><td data-l="Day">{dlong(s.day)}{src === "bt" ? ` ${s.day.slice(0, 4)}` : ""}</td><td data-l="Trend">{trendPill(s.trend)}</td><td data-l="Trend switch">{openPill(s.ts)}</td><td data-l="S1">{openPill(s.s1)}</td>
            <td data-l="Fed">{s.fed ? <Pill k="warn">Fed day</Pill> : <Pill k="off">No</Pill>}</td>{stopCol ? <td data-l="Stopped">{d?.cap ? <Pill k="warn">Weekly cap</Pill> : d?.aside ? <Pill k="warn">Stand-aside</Pill> : ""}</td> : null}
            <td data-l="Skipped">{n}</td><td data-l="Would have made" className={n ? tone(val) : ""}>{n ? k1(val) : "—"}</td><td data-l="Day result" className={d ? tone(d.lot) : ""}>{d ? k1(d.lot) : "—"}</td></tr>; })}</tbody></table>
        {log.length > SHOW ? <p className="gd-sub gd-vnote">The newest {SHOW} of {log.length.toLocaleString("en-US")} days; pick a year to see the rest.</p> : null}</div>
        : <p className="gd-empty">No switch was closed in this period.</p>}
    </Card>
  </div>;
}
