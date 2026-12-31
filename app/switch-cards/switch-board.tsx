"use client";
// 30 Dec (team note, points 2 to 5): the short board of a product: its cards with one ON / OFF each, the parts behind a tap, the closed list
// "Switched off", and on every one of them the figures if on and if off: today, since 26 October 2026 and the years before. The figures come
// from the server (/api/switch-stats, worked out by scripts/switch-snap.ts); only a login of the server's list can change a switch (/api/switches).
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { pastSum, weeksOf, type BoardOut, type CardOut, type PartOut, type PastYear, type StatDetail, type StatRow } from "./stat-file";
import "./switch-board.css";

type P3 = BoardOut["p"];
const NAME: Record<P3, string> = { grid: "Golden Grid", harvest: "Golden Harvest", signals: "Golden Signals" }, PLAY = ["Bounce", "Break", "Rebound", "Reclaim", "Breakout"], PKT = 5 * 3600000;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const n0 = (v: number) => Math.abs(Math.round(v)).toLocaleString("en-US"), usd = (v: number | null) => (v == null ? "" : `${Math.round(v) < 0 ? "−" : ""}$${n0(v)}`), sgn = (v: number | null) => (v == null ? "" : Math.round(v) === 0 ? "$0" : `${v < 0 ? "−" : "+"}$${n0(v)}`);
const tone = (v: number | null) => (v == null || Math.round(v) === 0 ? "" : v > 0 ? "swb-pos" : "swb-neg");
const many = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;
const pkt = (ms: number) => { const t = new Date(ms + PKT), p2 = (x: number) => String(x).padStart(2, "0"); return `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())} PKT`; };
const dayT = (d: string, y = false) => { const t = new Date(`${d}T12:00:00Z`); return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}${y ? ` ${t.getUTCFullYear()}` : ""}`; };
const since = (s: string) => (!s ? "since before 28 Dec 2026" : s.length === 10 ? `since ${dayT(s).slice(4)}` : Date.parse(s) > Date.now() ? `from ${pkt(Date.parse(s))}` : `since ${pkt(Date.parse(s))}`);
const words = (v: number | null) => (v == null ? "" : Math.round(v) === 0 ? "ON changed nothing" : v > 0 ? `ON saved $${n0(v)}` : `ON cost $${n0(v)}`);
const auth = async (): Promise<Record<string, string>> => { try { const t = (await supabase.auth.getSession()).data.session?.access_token; return t ? { Authorization: `Bearer ${t}` } : {}; } catch { return {}; } };
type Sort = "board" | "today" | "since" | "past";
type Ask = { label: string; on: boolean; body: Record<string, unknown>; quarter: boolean };
type RowK = "today" | "since" | "past";

export default function SwitchBoard({ p, eurOld, onChanged }: { p: P3; eurOld?: string | null; onChanged?: () => void }) {
  const [B, setB] = useState<BoardOut | null>(null), [err, setErr] = useState(""), [sort, setSort] = useState<Sort>("board"), [ask, setAsk] = useState<Ask | null>(null), [busy, setBusy] = useState(false), [say, setSay] = useState("");
  const read = useCallback(async () => {
    try { const r = await fetch(`/api/switch-stats?p=${p}`, { cache: "no-store", headers: await auth() }); if (!r.ok) throw new Error(String(r.status)); setB((await r.json()) as BoardOut); setErr(""); } catch { setErr("The switches could not be read. Trying again."); }
  }, [p]);
  useEffect(() => { setB(null); void read(); const id = setInterval(() => { if (document.visibilityState === "visible") void read(); }, 60000); return () => clearInterval(id); }, [read]);
  const change = async () => {
    if (!ask || busy) return; setBusy(true);
    try { const r = await fetch("/api/switches", { method: "POST", headers: { ...(await auth()), "Content-Type": "application/json" }, body: JSON.stringify({ p, on: ask.on, ...ask.body }) }), a = (await r.json()) as { error?: string; at?: string };
      setSay(r.ok ? `${ask.label} is ${ask.on ? "ON" : "OFF"}. ${ask.quarter ? `From the next trading day the pages count it on ${ask.on ? "every" : "no"} day since 26 October 2026 and the demo account follows it.` : `The pages count it on ${ask.on ? "every" : "no"} day since 26 October 2026, the demo account for new trades from ${pkt(Date.parse(a.at ?? ""))}.`}` : `Not changed: ${a.error ?? "the server did not answer"}`); if (r.ok) { await read(); onChanged?.(); } } catch { setSay("Not changed: the server did not answer."); }
    setBusy(false); setAsk(null);
  };
  if (!B) return <section className="swb"><p className="swb-sub" role="status">{err || "Reading the switches…"}</p></section>;
  const S = B.stats?.items ?? {}, pastV = (l: PastYear[] | null) => (l ? pastSum(l).diff : null);
  const worth = (key: string, past: PastYear[] | null) => { const x = S[key]; return sort === "past" ? pastV(past) : x ? x[sort === "today" ? "today" : "since"].on.usd - x[sort === "today" ? "today" : "since"].off.usd : null; };
  const order = <T,>(l: T[], key: (x: T) => string, past: (x: T) => PastYear[] | null) => (sort === "board" ? l : [...l].sort((a, b) => (worth(key(b), past(b)) ?? -Infinity) - (worth(key(a), past(a)) ?? -Infinity)));
  const btns = (now: boolean, label: string, body: Record<string, unknown>, fix?: string, quarter = false) => <span className="swb-btns">{[true, false].map((v) => <button key={String(v)} type="button" className={now === v ? (v ? "on" : "off") : ""} aria-pressed={now === v} disabled={!B.may || (v && !!fix)} title={!B.may ? "Only the owner's login can change it" : v && fix ? fix : undefined}
    onClick={() => { if ((quarter && B.next ? B.next.on : now) !== v) { setSay(""); setAsk({ label, on: v, body, quarter }); } }}>{v ? "ON" : "OFF"}</button>)}</span>;
  const quarterNext = (k: string) => (k === "quarter" && B.next ? <p className="swb-note">{B.next.on ? "ON" : "OFF"} from the trading day of {dayT(B.next.from)}.</p> : null);
  const partEl = (x: PartOut) => <div key={x.k} className="swb-part"><div className="swb-h"><b>{x.label}</b>{btns(x.now, x.label, { part: x.k }, x.fix, x.k === "quarter")}</div>
    <p className="swb-sub">{x.now ? "ON" : "OFF"} {since(x.since)} · {x.what}</p>{x.fix && !x.now && <p className="swb-sub">{x.fix}</p>}{quarterNext(x.k)}<Stats p={p} k={`p:${x.k}`} s={S[`p:${x.k}`]} past={x.past} />{x.tests && <p className="swb-sub">{x.tests}</p>}</div>;
  const cardEl = (c: CardOut) => { const one = c.parts.length === 1 ? c.parts[0] : null, on = c.parts.filter((x) => x.now).length;
    return <article key={c.k} className={`swb-card${c.now ? "" : " swb-is-off"}`}><div className="swb-h"><h4>{c.label}</h4>{btns(c.now, c.label, { card: c.k }, one?.fix, c.k === "quarter")}</div>
      <p className="swb-sub">{c.now ? "ON" : "OFF"} {since(c.since)}{one ? ` · ${one.what}` : ` · ${c.parts.length} parts${c.now && on < c.parts.length ? `, ${on} of them on` : ""}`}</p>
      {(c.k === "rw" || c.k === "rws") && eurOld && c.now && <p className="swb-note" role="status">Not working right now: {eurOld}</p>}
      {quarterNext(c.k)}<Stats p={p} k={`c:${c.k}`} s={S[`c:${c.k}`]} past={c.past} />
      {c.tests && <p className="swb-sub">{c.tests}</p>}
      {!one && <details className="swb-parts"><summary>The {c.parts.length} parts, each with its own ON / OFF and figures</summary>{c.parts.map(partEl)}</details>}</article>; };
  return <section className="swb" aria-label={`${NAME[p]} switches`}>
    <header className="swb-top"><h3>{NAME[p]} switches <small>{B.cards.filter((c) => c.now).length} cards on</small></h3>
      <label className="swb-sort">Sort by <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="board">the board&apos;s order</option><option value="today">today</option><option value="since">since 26 October 2026</option><option value="past">the years before</option></select></label></header>
    <p className="swb-sub">If ON and if OFF = the product with only this one card or part changed, worked out from the start of the period both times. A card = all its parts off together, so it is not the sum of its parts. Today and since 26 October: at the lots of the account card (Ladder). A switch that is ON counts on the pages on all days since 26 October 2026, one that is OFF on no day; on the demo accounts a change counts for new trades only.{B.stats ? ` Worked out ${pkt(Date.parse(B.stats.at))}.` : ""} Tap a row for its days, a day for its trades.{B.may ? "" : " Only the owner's login can turn a switch on or off."}</p>
    {say && <p className="swb-note" role="status">{say}</p>}{err && <p className="swb-note" role="status">{err}</p>}
    <div className="swb-grid">{order(B.cards, (c) => `c:${c.k}`, (c) => c.past).map(cardEl)}</div>
    <details className="swb-off"><summary>Switched off · {B.off.length}</summary><div className="swb-grid">{order(B.off, (x) => `p:${x.k}`, (x) => x.past).map((x) => <article key={x.k} className="swb-card swb-is-off">{partEl(x)}</article>)}</div></details>
    <details className="swb-off"><summary>Switch log · {B.log.length}</summary><p className="swb-sub">From these times on the demo accounts follow a change, for new trades. The pages count the switches as they are now on all days since 26 October 2026.</p><ul className="swb-log">{B.log.map((l) => <li key={`${l.at}${l.what}${l.on}`}><b>{l.what}</b> {l.on ? "ON" : "OFF"} · {pkt(Date.parse(l.at))}{l.from ? ` · counts from the trading day of ${dayT(l.from)}` : ""}{l.note ? <small> · {l.note}</small> : null}</li>)}</ul></details>
    {B.may && p === "grid" && <PastUpload at={B.pastAt} done={read} />}
    {ask && <Box name={NAME[p]} ask={ask} busy={busy} yes={change} no={() => setAsk(null)} />}
  </section>;
}

function Box({ name, ask, busy, yes, no }: { name: string; ask: Ask; busy: boolean; yes: () => void; no: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="swb-box" onCancel={(e) => { e.preventDefault(); if (!busy) no(); }}><h4>{ask.label}: {ask.on ? "ON" : "OFF"}</h4>
    <p>The pages of {name} work out every day since 26 October 2026 with this. The demo account follows it for new trades only. Change it?{ask.quarter ? " (Hold a quarter counts from the next trading day.)" : ""}</p>
    <div className="swb-box-b"><button type="button" onClick={no} disabled={busy}>No</button><button type="button" className="yes" onClick={yes} disabled={busy}>{busy ? "Changing…" : "Yes, change it"}</button></div></dialog>;
}

const did = (r: StatRow) => { const l = [r.skipped ? `${many(r.skipped, "trade")} skipped` : "", r.taken ? `${r.taken.toLocaleString("en-US")} taken` : "", r.changed ? `${r.changed.toLocaleString("en-US")} changed` : ""].filter(Boolean).join(", "), n = r.skipped + r.taken + r.changed;
  return n ? `Did something on ${many(r.days, "day")}: helped ${r.helped}, hurt ${r.hurt} · ${l}, ${r.won.toLocaleString("en-US")} of them ${r.won === 1 ? "a winner" : "winners"}` : "Did nothing in this time"; };
function Stats({ p, k, s, past }: { p: P3; k: string; s?: { today: StatRow; since: StatRow; at: string }; past: PastYear[] | null }) {
  const [open, setOpen] = useState<RowK | null>(null), sum = past ? pastSum(past) : null;
  const row = (r: RowK, name: string, sub: string, on: number | null, off: number | null, diff: number | null, text: string, line: string) => <Fragment key={r}>
    <tr className="swb-r" onClick={() => setOpen(open === r ? null : r)}><th scope="row"><button type="button" aria-expanded={open === r}>{name}</button><small>{sub}</small></th><td data-l="If ON" className={tone(on)}>{usd(on)}</td><td data-l="If OFF" className={tone(off)}>{usd(off)}</td><td data-l="ON minus OFF" className={tone(diff)}><b>{sgn(diff)}</b></td><td className={`swb-w ${tone(diff)}`}>{text}</td></tr>
    {line && <tr className="swb-l"><td colSpan={5}>{line}</td></tr>}
    {open === r && <tr className="swb-d"><td colSpan={5}>{r === "past" ? <Years l={past} /> : <Days p={p} k={k} r={r} at={s?.at ?? ""} />}</td></tr>}</Fragment>;
  const live = (r: "today" | "since", name: string) => { const x = s?.[r]; if (!x) return row(r, name, "team zones", null, null, null, "being worked out", ""); const d = x.on.usd - x.off.usd;
    return row(r, name, "team zones", x.on.usd, x.off.usd, d, words(d), `${did(x)} · losing days ${x.on.losing} if on, ${x.off.losing} if off · deepest fall ${usd(x.on.fall)} if on, ${usd(x.off.fall)} if off`); };
  const opt = (v: number | null, t: (n: string) => string) => (v == null ? "" : t(v.toLocaleString("en-US")));
  const pastLine = sum ? [`${many(sum.years, "year")} in the file: helped ${sum.helped}, hurt ${sum.hurt}`, opt(sum.skipped, (n) => `${n} trades skipped`) + opt(sum.won, (n) => `, ${n} of them winners`), sum.losingOn != null && sum.losingOff != null ? `losing days ${sum.losingOn.toLocaleString("en-US")} if on, ${sum.losingOff.toLocaleString("en-US")} if off` : "", sum.fallOn != null && sum.fallOff != null ? `deepest fall in one year ${usd(-sum.fallOn)} if on, ${usd(-sum.fallOff)} if off` : ""].filter(Boolean).join(" · ") : "";
  return <div className="swb-tw"><table className="swb-t"><thead><tr><th /><th>Result if ON</th><th>Result if OFF</th><th>ON minus OFF</th><th /></tr></thead><tbody>
    {live("today", "Today")}{live("since", "Since 26 October 2026")}
    {row("past", "2007 to 25 October 2026", "computer zones · page lots, not the account", sum?.on ?? null, sum?.off ?? null, sum?.diff ?? null, sum ? words(sum.diff) : "not in yet", pastLine)}</tbody></table></div>;
}

function Days({ p, k, r, at }: { p: P3; k: string; r: "today" | "since"; at: string }) {
  const [D, setD] = useState<StatDetail | null | undefined>(undefined), [week, setWeek] = useState(false), [day, setDay] = useState(""), [all, setAll] = useState(false);
  useEffect(() => { let on = true; fetch(`/api/switch-stats?p=${p}&k=${encodeURIComponent(k)}`, { cache: "no-store" }).then(async (x) => (x.ok ? ((await x.json()) as StatDetail) : null)).then((x) => { if (on) setD(x); }, () => { if (on) setD(null); }); return () => { on = false; }; }, [p, k, at]);
  if (D === undefined) return <p className="swb-sub">Reading…</p>; if (!D) return <p className="swb-sub">Not worked out yet.</p>;
  const l = D[r]; if (!l.length) return <p className="swb-sub">No day on which it did something.</p>;
  const cut = all ? l : l.slice(0, 15), head = (a: string) => <thead><tr><th>{a}</th><th>If ON</th><th>If OFF</th><th>ON minus OFF</th><th>Trades</th></tr></thead>;
  return <div className="swb-days">{r === "since" && <div className="swb-tabs">{[false, true].map((w) => <button key={String(w)} type="button" aria-pressed={week === w} className={week === w ? "on" : ""} onClick={() => setWeek(w)}>{w ? "Weeks" : "Days"}</button>)}</div>}
    {week && r === "since" ? <table>{head("Week from")}<tbody>{weeksOf(l).map((w) => <tr key={w.day}><td>{dayT(w.day)}</td><td>{usd(w.on)}</td><td>{usd(w.off)}</td><td className={tone(w.on - w.off)}>{sgn(w.on - w.off)}</td><td>{w.n.toLocaleString("en-US")}</td></tr>)}</tbody></table>
      : <><table>{head("Trading day")}<tbody>{cut.map((d) => <Fragment key={d.day}><tr className="swb-r" onClick={() => setDay(day === d.day ? "" : d.day)}><td><button type="button" aria-expanded={day === d.day}>{dayT(d.day)}</button></td><td>{usd(d.on)}</td><td>{usd(d.off)}</td><td className={tone(d.on - d.off)}>{sgn(d.on - d.off)}</td><td>{d.trades.length}</td></tr>
        {day === d.day && <tr className="swb-d"><td colSpan={5}><table><thead><tr><th>Entry PKT</th><th>Trade</th><th>What it did</th><th>If ON</th><th>If OFF</th></tr></thead><tbody>{d.trades.map((t, i) => <tr key={i}><td>{pkt(t.t * 60000).slice(-9, -4)}</td><td>{t.dir > 0 ? "BUY" : "SELL"} {PLAY[t.play] ?? ""} {Number(t.tf) >= 60 ? `H${Number(t.tf) / 60}` : t.tf ? `M${t.tf}` : ""}</td><td>{t.what}{t.what === "changed" && t.lotOn !== t.lotOff ? <small> lot {t.lotOff} → {t.lotOn}</small> : null}</td>
          <td className={tone(t.on)}>{t.what === "skipped" ? "—" : t.on == null ? "open" : usd(t.on)}</td><td className={tone(t.off)}>{t.what === "taken" ? "—" : t.off == null ? "open" : usd(t.off)}</td></tr>)}</tbody></table></td></tr>}</Fragment>)}</tbody></table>
        {!all && l.length > cut.length && <button type="button" className="swb-more" onClick={() => setAll(true)}>All {l.length} days</button>}</>}</div>;
}
function Years({ l }: { l: PastYear[] | null }) {
  if (!l) return <p className="swb-sub">Not in yet: this one is not in the file of the past years.</p>;
  const v = (x: number | null) => (x == null ? "" : x.toLocaleString("en-US"));
  return <div className="swb-days"><table><thead><tr><th>Year</th><th>If ON</th><th>If OFF</th><th>ON minus OFF</th><th>Skipped</th><th>Winners</th><th>Losing days on / off</th><th>Deepest fall on / off</th></tr></thead><tbody>{l.map((y) => <tr key={y.year}><td>{y.year}{y.to !== "whole year" && <small> to {y.to}</small>}</td><td>{usd(y.on)}</td><td>{usd(y.off)}</td><td className={tone(y.diff)}>{sgn(y.diff)}</td><td>{v(y.skipped)}</td><td>{v(y.won)}</td>
    <td>{y.losingOn == null ? "" : `${v(y.losingOn)} / ${v(y.losingOff)}`}</td><td>{y.fallOn == null ? "" : `${usd(-y.fallOn)} / ${usd(y.fallOff == null ? null : -y.fallOff)}`}</td></tr>)}</tbody></table>
    <p className="swb-sub">With the Side stop, without the 7% side limit. The base is not the same for every switch, so compare ON minus OFF and not the results themselves. A year that is not here is left out on purpose.</p></div>;
}

function PastUpload({ at, done }: { at: string | null; done: () => void }) {
  const [t, setT] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const send = async (text: string, check: boolean) => { setBusy(true); try { const r = await fetch(`/api/switch-stats${check ? "?check=1" : ""}`, { method: "POST", headers: await auth(), body: text }), a = (await r.json()) as { error?: string; rows?: number; keys?: number; years?: number };
    if (!r.ok) { setT(""); setMsg(a.error ?? "The file could not be used."); } else if (check) { setT(text); setMsg(`${a.rows} rows, ${a.keys} switches, ${a.years} years. Put it in place of the file in use?`); } else { setT(""); setMsg("The new file is in use."); done(); } } catch { setMsg("The server did not answer."); } setBusy(false); };
  return <details className="swb-off"><summary>File of the past years</summary><p className="swb-sub">{at ? `In use since ${pkt(Date.parse(at))}.` : "No file yet."} A newer past_years_switches.csv takes its place after you confirm.</p>
    <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) await send(await f.text(), true); }} />{msg && <p className="swb-note" role="status">{msg}</p>}
    {t && <span className="swb-box-b"><button type="button" disabled={busy} onClick={() => { setT(""); setMsg(""); }}>No</button><button type="button" className="yes" disabled={busy} onClick={() => send(t, false)}>Yes, use it</button></span>}</details>;
}
