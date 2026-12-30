"use client";
// Golden Dashboard, Golden Grid versions (20 Dec pack): the version row with the Live / Back-test toggle, the total card with
// its nine figures, "Versions side by side", the balance and the weeks per version, and the Back-test view (year by year, the
// $100,000 account card) from the team's files (/api/golden-versions).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MultiLines } from "./charts";
import { Card, sg0, tone, usd0 } from "./ui";
import { BT_YEARS, VERSIONS, accountOf, dailyOf, summaryOf, switchesOf, vName, vStat, type DataSrc, type SwDay, type VDay, type VStat, type VersionK, type VersionsFile } from "./versions";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dname = (d: string) => (d ? `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}` : "");
const dnameY = (d: string) => (d ? `${dname(d)} ${d.slice(0, 4)}` : "");
const k0 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { maximumFractionDigits: 0 })}k`;
const k1 = (v: number) => `${v < 0 ? "−" : "+"}$${Math.abs(v / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
export const LIVE_FILE_END = "2026-12-18";

// the team's files, read once per visit
let filesP: Promise<VersionsFile | null> | null = null;
export function useVersionsFile() {
  const [f, setF] = useState<VersionsFile | null | undefined>(undefined);
  useEffect(() => {
    filesP ??= fetch("/api/golden-versions").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let alive = true; filesP.then((x) => { if (alive) setF(x); }); return () => { alive = false; };
  }, []);
  return f;
}
export function useVersionsData(file: VersionsFile | null | undefined) {
  return useMemo(() => (file ? { live: dailyOf(file.liveDaily), bt: dailyOf(file.btDaily), btSum: summaryOf(file.btSummary), acct: accountOf(file.account),
    swLive: switchesOf(file.liveSwitches), swBt: switchesOf(file.btSwitches) } : null), [file]);
}
// liveOpen: trades still running under a version's own exit; liveFile: The team's own live days (kept for the checks)
export type VData = NonNullable<ReturnType<typeof useVersionsData>> & { liveOpen?: number; liveFile?: Record<VersionK, VDay[]>; swNow?: SwDay | null };

// ---- the version row (under the product buttons, Golden Grid only) ----
export function VersionRow({ ver, setVer, src, setSrc }: { ver: VersionK; setVer: (v: VersionK) => void; src: DataSrc; setSrc: (s: DataSrc) => void }) {
  return <div className="gd-vrow" role="group" aria-label="Version">
    <p className="gd-vrow-k">Version <span className="gd-new">NEW</span></p>
    <div className="gd-vrow-vs">{VERSIONS.map((v) => <button key={v.k} type="button" className={ver === v.k ? "on" : ""} aria-pressed={ver === v.k} onClick={() => setVer(v.k)}><b>{v.name}</b><small>{v.sub}</small></button>)}</div>
    <div className="gd-vrow-src">
      <button type="button" className={src === "live" ? "on" : ""} aria-pressed={src === "live"} onClick={() => setSrc("live")}><b><span className="gd-long">Live · team zones</span><span className="gd-short">Live</span></b><small>since 26 Oct</small></button>
      <button type="button" className={src === "bt" ? "on" : ""} aria-pressed={src === "bt"} onClick={() => setSrc("bt")}><b><span className="gd-long">Back-test · engine zones</span><span className="gd-short">Back-test</span></b><small>2021–2026</small></button>
    </div>
  </div>;
}
export function YearRow({ year, setYear }: { year: string; setYear: (y: string) => void }) {
  return <div className="gd-period gd-years" role="group" aria-label="Back-test year">{[...BT_YEARS, "all"].map((y) => <button key={y} type="button" className={year === y ? "on" : ""} aria-pressed={year === y} onClick={() => setYear(y)}>{y === "all" ? "All" : y}</button>)}</div>;
}

// ---- the total card: title left, total right, then nine figures three by three ----
export type Fig = { k: string; v: ReactNode; cls?: string; note?: ReactNode };
export function NineCard({ title, total, small, figs }: { title: ReactNode; total: number | null; small: ReactNode; figs: Fig[] }) {
  return <section className="gd-nine" aria-label="Total result">
    <div className="gd-nine-top"><span className="gd-nine-t">{title}</span><span className="gd-nine-r"><b className={`gd-nine-v ${total == null ? "" : tone(total)}`}>{total == null ? "—" : sg0(total)}</b><small>{small}</small></span></div>
    <dl className="gd-nine-grid">{figs.map((x) => <div key={x.k}><dt>{x.k}</dt><dd><span className={x.cls ?? ""}>{x.v}</span>{x.note ? <small>{x.note}</small> : null}</dd></div>)}</dl>
  </section>;
}
export function nineFigs(s: VStat, fallOpen: Fig["v"], fallOpenNote?: ReactNode): Fig[] {
  return [
    { k: "Trades", v: s.n.toLocaleString("en-US") },
    { k: "Won", v: s.won.toLocaleString("en-US"), cls: "gd-pos" },
    { k: "Lost", v: s.lost.toLocaleString("en-US"), cls: "gd-neg" },
    { k: "Win rate", v: pct(s.winRate) },
    { k: "Losing days", v: `${s.losingDays} of ${s.days}` },
    { k: "Worst day", v: s.worstDay && s.worstDay.usd < 0 ? usd0(s.worstDay.usd) : "none", cls: s.worstDay && s.worstDay.usd < 0 ? "gd-neg" : "", note: s.worstDay && s.worstDay.usd < 0 ? dnameY(s.worstDay.day) : undefined },
    { k: "Weakest week", v: s.weakestWeek ? sg0(s.weakestWeek.usd) : "—", cls: s.weakestWeek ? tone(s.weakestWeek.usd) : "", note: s.weakestWeek ? `week of ${dnameY(s.weakestWeek.wk)}` : undefined },
    { k: "Fall · day closes", v: s.fall < 0 ? usd0(s.fall) : "none", cls: s.fall < 0 ? "gd-neg" : "" },
    { k: "Fall · open trades", v: fallOpen, cls: typeof fallOpen === "string" && fallOpen.startsWith("−") ? "gd-neg" : "", note: fallOpenNote },
  ];
}

// ---- Versions side by side ----
type SideRow = { k: VersionK; lot: VStat; one: VStat; fallOpen?: number | null; src?: string };
function SideBySide({ rows, sub, note }: { rows: SideRow[]; sub: ReactNode; note?: ReactNode }) {
  const [one, setOne] = useState(false);
  return <Card title={<>Versions side by side <span className="gd-new">NEW</span></>} sub={sub}
    right={<span className="gd-seg2" role="group" aria-label="Lot"><button type="button" className={!one ? "on" : ""} aria-pressed={!one} onClick={() => setOne(false)}>Lot used</button><button type="button" className={one ? "on" : ""} aria-pressed={one} onClick={() => setOne(true)}>1 lot</button></span>}>
    <div className="gd-vtable"><table><thead><tr><th>Version</th><th>Total · {one ? "1 lot" : "lot used"}</th><th>Total · {one ? "lot used" : "1 lot"}</th><th>Trades</th><th>Win rate</th><th>Losing days</th><th>Worst day</th><th>Weakest week</th><th>Fall · closes</th><th>Fall · open</th></tr></thead>
      <tbody>{rows.map((r) => { const s = one ? r.one : r.lot, o = one ? r.lot : r.one, v = VERSIONS.find((x) => x.k === r.k)!;
        return <tr key={r.k}><td data-l="Version"><i className="gd-vdot" style={{ background: v.col }} />{v.name}{r.src ? <small className="gd-vsrc">{r.src}</small> : null}</td>
          <td data-l={`Total · ${one ? "1 lot" : "lot used"}`} className={`gd-strong ${tone(s.total)}`}>{sg0(s.total)}</td><td data-l={`Total · ${one ? "lot used" : "1 lot"}`}>{sg0(o.total)}</td>
          <td data-l="Trades">{s.n.toLocaleString("en-US")}</td><td data-l="Win rate">{pct(s.winRate)}</td><td data-l="Losing days">{s.losingDays} of {s.days}</td>
          <td data-l="Worst day" className={s.worstDay && s.worstDay.usd < 0 ? "gd-neg" : ""}>{s.worstDay && s.worstDay.usd < 0 ? usd0(s.worstDay.usd) : "none"}</td>
          <td data-l="Weakest week" className={s.weakestWeek ? tone(s.weakestWeek.usd) : ""}>{s.weakestWeek ? sg0(s.weakestWeek.usd) : "—"}</td>
          <td data-l="Fall · closes" className={s.fall < 0 ? "gd-neg" : ""}>{s.fall < 0 ? usd0(s.fall) : "none"}</td>
          <td data-l="Fall · open" className={r.fallOpen != null && r.fallOpen < 0 && !one ? "gd-neg" : ""}>{r.fallOpen != null && !one ? usd0(r.fallOpen) : "—"}</td></tr>; })}</tbody></table></div>
    {note ? <p className="gd-sub gd-vnote">{note}</p> : null}
  </Card>;
}

// ---- the balance (running total) per version and every week per version ----
function BalanceByVersion({ stats, title, sub, yearAxis = false }: { stats: [VersionK, VStat][]; title: string; sub: ReactNode; yearAxis?: boolean }) {
  const days = [...new Set(stats.flatMap(([, s]) => s.run.map((x) => x.day)))].sort();
  const series = stats.map(([k, s]) => { const v = VERSIONS.find((x) => x.k === k)!, m = new Map(s.run.map((x) => [x.day, x.cum])); let last: number | null = null;
    return { name: v.name, col: v.col, dash: v.dash, vals: days.map((d) => { const x = m.get(d); if (x != null) last = x; return d < s.first ? null : last; }) }; });
  return <Card title={title} sub={sub}><MultiLines labels={days.map((d) => (yearAxis ? dnameY(d) : dname(d)))} axis={yearAxis ? days.map((d) => d.slice(0, 4)) : undefined} series={series} label={title} fmt={k1} /></Card>;
}
function WeeksByVersion({ stats }: { stats: [VersionK, VStat][] }) {
  const weeks = [...new Set(stats.flatMap(([, s]) => [...s.weeks.keys()]))].sort();
  return <Card title="Every week" sub="by version · at the lot used">
    <div className="gd-vtable"><table><thead><tr><th>Week</th>{stats.map(([k]) => <th key={k}>{vName(k)}</th>)}</tr></thead>
      <tbody>{weeks.map((w) => <tr key={w}><td data-l="Week">Week of {dname(w)}</td>{stats.map(([k, s]) => { const v = s.weeks.get(w); return <td key={k} data-l={vName(k)} className={v == null ? "" : tone(v)}>{v == null ? "—" : k1(v)}</td>; })}</tr>)}
        <tr className="gd-vtot"><td data-l="Week">{weeks.length} weeks</td>{stats.map(([k, s]) => <td key={k} data-l={vName(k)} className={tone(s.total)}>{k1(s.total)}</td>)}</tr></tbody></table></div>
  </Card>;
}

// ---- Live: the versions beside the page (Golden Origin = the page's own trades; the others worked out by the page from the same
// trades, versions-live.ts; the team's file only while the page is still reading) ----
export function LiveVersions({ vd, origin, originFall, from, to, label }: { vd: VData; origin: { lot: VDay[]; one: VDay[] }; originFall: number | null; from: string; to: string; label: string }) {
  const inP = (d: VDay) => d.day >= from && d.day <= to;
  const fileDays = (k: VersionK) => vd.live[k].filter(inP), own = !!vd.liveFile;
  const oLot = vStat(origin.lot, false), oOne = vStat(origin.one, true);
  const rows: SideRow[] = [{ k: "origin", lot: oLot, one: oOne, fallOpen: originFall, src: "this page" },
    ...(["shield", "power", "balance"] as VersionK[]).map((k) => ({ k, lot: vStat(fileDays(k), false), one: vStat(fileDays(k), true), src: own ? "this page" : "The team's file" }))];
  const pastFile = !own && to > LIVE_FILE_END;
  return <>
    <SideBySide rows={rows} sub={<>same zones · same period · {label}</>}
      note={<>Golden Origin is this page&apos;s own record. {own ? <>Golden Shield, Power and Balance are worked out by the page from the same trades with the rules of the team&apos;s 20 Dec pack (the trend switch and S1 of the first 20 live days, 26 Oct – 20 Nov, from the team&apos;s file).{vd.liveOpen ? ` ${vd.liveOpen} trade${vd.liveOpen === 1 ? " is" : "s are"} still running under Golden Power's own exits and count when closed.` : ""}</>
        : <>Golden Shield, Power and Balance are the team&apos;s calculation of the live days (to {dname(LIVE_FILE_END)}){pastFile ? ", so their days after that are not in yet" : ""}, while the page reads its own.</>} Golden Balance is Golden Power with the stand-aside rule (worked out only): the two are the same line until that rule first acts. <b>Fall</b> = the deepest fall of the running total: <b>closes</b> from one day&apos;s close to the next, <b>open</b> with the open trades marked every minute (the page&apos;s own figure).</>} />
    <BalanceByVersion stats={rows.map((r) => [r.k, r.lot])} title="Balance, day by day" sub="running total per version · lot used" />
    <WeeksByVersion stats={rows.map((r) => [r.k, r.lot])} />
  </>;
}
// a live version other than Golden Origin: its own total card, then the same cards
export function LiveVersionView({ vd, ver, origin, originFall, from, to, label }: { vd: VData; ver: VersionK; origin: { lot: VDay[]; one: VDay[] }; originFall: number | null; from: string; to: string; label: string }) {
  const ds = vd.live[ver].filter((d) => d.day >= from && d.day <= to), s = vStat(ds, false), s1 = vStat(ds, true);
  return <div className="gd-sec">
    <p className="gd-banner"><b>{vName(ver)} · live.</b> {vd.liveFile ? <>Worked out by the page from Golden Origin&apos;s own trades with this version&apos;s rules (the team&apos;s 20 Dec pack).</>
      : <>The team&apos;s calculation of the live days, 26 Oct – {dname(LIVE_FILE_END)}, while the page reads its own.{to > LIVE_FILE_END ? " Days after 18 Dec are not in yet." : ""}</>}</p>
    <NineCard title={<>Total result · {vName(ver)} · {label}</>} total={ds.length ? s.total : null} small={<>after $17 a lot · lot used · 1 lot {sg0(s1.total)}</>} figs={nineFigs(s, "—", "not worked out for this version yet")} />
    <LiveVersions vd={vd} origin={origin} originFall={originFall} from={from} to={to} label={label} />
  </div>;
}

// ---- Back-test (engine zones 2021-2026, the team's files) ----
export function BacktestView({ vd, ver, year }: { vd: VData; ver: VersionK; year: string }) {
  const inY = (d: VDay) => year === "all" || d.day.startsWith(year);
  const stats = VERSIONS.map((v) => { const ds = vd.bt[v.k].filter(inY); return [v.k, vStat(ds, false), vStat(ds, true)] as const; });
  const [, s, s1] = stats.find((x) => x[0] === ver)!;
  const label = year === "all" ? `${dnameY(s.first)} – ${dnameY(s.last)}` : year;
  const sums = (k: VersionK) => vd.btSum[k];
  const periods = sums("origin").map((x) => x.period).filter((p) => !p.includes("+"));
  const plabel = (p: string) => (/^\d{4}$/.test(p) ? p : /last 8/i.test(p) ? "Last 8 weeks (engine zones)" : /six years/i.test(p) ? "All six years" : /^Jan-/.test(p) ? `Jan – ${p.slice(4)} 2026` : p);
  return <div className="gd-sec">
    <p className="gd-banner"><b>Back-test.</b> The same rules on zones marked by the team&apos;s engine, {dnameY(stats[0][1].first)} – {dnameY(stats[0][1].last)}. It shows how each version would have handled the past years; the page&apos;s own record is the Live view.</p>
    <NineCard title={<>Total result · {vName(ver)} · back-test {year === "all" ? "all years" : year}</>} total={s.days ? s.total : null} small={<>after $17 a lot · lot used · 1 lot {sg0(s1.total)}</>} figs={nineFigs(s, "—", "not in the back-test files")} />
    <SideBySide rows={stats.map(([k, a, b]) => ({ k, lot: a, one: b }))} sub={<>{label} · after cost</>} />
    {periods.length > 0 && <Card title="Year by year" sub="$ thousands · lot used · the team's summary file">
      <div className="gd-vtable"><table><thead><tr><th>Period</th>{VERSIONS.map((v) => <th key={v.k}>{v.name}</th>)}</tr></thead>
        <tbody>{periods.map((p) => <tr key={p} className={/six years/i.test(p) ? "gd-vtot" : ""}><td data-l="Period">{plabel(p)}</td>{VERSIONS.map((v) => { const x = sums(v.k).find((y) => y.period === p); return <td key={v.k} data-l={v.name} className={x ? tone(x.lot) : ""}>{x ? k0(x.lot) : "—"}</td>; })}</tr>)}</tbody></table></div>
    </Card>}
    <BalanceByVersion stats={stats.map(([k, a]) => [k, a])} title={`Balance, ${year === "all" ? `${s.first.slice(0, 4)} – ${s.last.slice(0, 4)}` : year}`} sub="running total per version · lot used" yearAxis={year === "all"} />
    {VERSIONS.some((v) => vd.acct[v.k].length) && <Card title="A $100,000 account" sub="0.05 lot per $100,000, growing weekly · the team's file">
      <div className="gd-acct">{VERSIONS.map((v) => <article key={v.k}><h4><i className="gd-vdot" style={{ background: v.col }} />{v.name}</h4>
        {vd.acct[v.k].map((a) => <div key={a.start} className="gd-acct-run"><p className="gd-acct-from">From {dnameY(a.start)}<b>${Math.round(a.end / 1000).toLocaleString("en-US")}k</b></p>
          <dl><div><dt>Lowest</dt><dd>${Math.round(a.lowest / 1000)}k</dd></div><div><dt>Fall</dt><dd className="gd-neg">{a.fallPct}%</dd></div><div><dt>Worst week</dt><dd className="gd-neg">{a.worstWeekPct}%</dd></div></dl></div>)}
      </article>)}</div>
    </Card>}
  </div>;
}
