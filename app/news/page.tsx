"use client";

import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// News: the economic calendar of every currency (table news_events); a star marks the US releases that move gold the most.
// - filled by itself by /api/news-sync from ForexFactory's weekly feed (source "feed"); every week is kept, the next week
//   appears when the calendar publishes it (Sunday)
// - the admin (same login as the Dashboard) can add news by hand (source "manual"), and add the actual figure / a note to any row
// Times in New York time (default) or Pakistan time (PKT), with the other one next to it; days follow the chosen time.

type Ev = { id: string; title: string; country: string; impact: string; at: string; week_start: string; forecast: string; previous: string; actual: string | null; note: string | null; source: string | null };
type When = "this" | "next" | "previous" | "upcoming" | "all" | "custom";
const WHEN: [When, string][] = [["this", "This week"], ["next", "Next week"], ["upcoming", "Coming up"], ["previous", "Previous weeks"], ["all", "All"], ["custom", "Date range"]];
const IMPACTS = ["High", "Medium", "Low", "Holiday"];
// the US releases that move gold the most (a ★ on the row)
const GOLD_KEYS = /FOMC|Federal Funds|Fed Chair|Powell|Non-Farm|NFP|Unemployment Rate|Average Hourly|CPI|PCE|PPI|GDP|Retail Sales|ISM|Jobless Claims|JOLTS|ADP|Consumer Sentiment|Inflation Expectations|Treasury|Fed /i;
const PKT = 5 * 3600000;
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const NY_HM = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekStartOf = (ms: number) => { const d = new Date(`${NY.format(new Date(ms))}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const pktDay = (iso: string) => new Date(Date.parse(iso) + PKT).toISOString().slice(0, 10);
const nyDay = (iso: string) => NY.format(new Date(iso));
// a New York date + time ("2026-12-16", "08:30") -> UTC ISO (summer / winter time by itself)
const nyToIso = (ymd: string, hm: string) => {
  const want = Date.parse(`${ymd}T${hm}:00Z`);
  let t = want;
  for (let i = 0; i < 2; i++) { const shown = Date.parse(`${NY.format(new Date(t))}T${NY_HM.format(new Date(t))}:00Z`); t += want - shown; }
  return new Date(t).toISOString();
};
type Zone = "ny" | "pkt";
const pktTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const nyTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const dayOf = (z: Zone, iso: string) => (z === "ny" ? nyDay(iso) : pktDay(iso));
const timeOf = (z: Zone, iso: string) => (z === "ny" ? nyTime(iso) : pktTime(iso));
const ZONE_NAME: Record<Zone, string> = { ny: "New York", pkt: "PKT" };
const dayTitle = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const weekText = (ymd: string) => `${new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })} – ${new Date(`${addDays(ymd, 6)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })}`;
const tone = (impact: string) => (impact === "High" ? "loss" : impact === "Medium" ? "be" : impact === "Holiday" ? "tf" : "open");
const until = (ms: number) => { const m = Math.round(ms / 60000); if (m < 60) return `in ${m} min`; const h = Math.floor(m / 60); return h < 48 ? `in ${h} h ${m % 60} min` : `in ${Math.floor(h / 24)} days`; };
// the star = a key US release for gold
const isKey = (e: { country: string; title: string }) => e.country === "USD" && GOLD_KEYS.test(e.title);
const COLS = "id,title,country,impact,at,week_start,forecast,previous,actual,note,source";
const BASE_COLS = "id,title,country,impact,at,week_start,forecast,previous";   // before the manual-news columns exist

export default function NewsPage() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needSql, setNeedSql] = useState(false);
  const [when, setWhen] = useState<When>("this");
  const [impacts, setImpacts] = useState<string[]>(["High", "Medium"]);   // gold movers by default; empty = all
  const [keyOnly, setKeyOnly] = useState(false);
  const [cur, setCur] = useState("all");
  const [q, setQ] = useState("");
  const [zone, setZone] = useState<Zone>("ny");
  const [dFrom, setDFrom] = useState(() => NY.format(new Date(Date.now() - 7 * 86400000)));
  const [dTo, setDTo] = useState(() => NY.format(new Date()));
  const [now, setNow] = useState(() => Date.now());
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Ev | null>(null);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { document.body.dataset.theme = "dark"; const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let alive = true;
    async function load() {
      const rows: Ev[] = [];
      let cols = COLS;
      for (let off = 0; ; off += 1000) {
        const r = await supabase.from("news_events").select(cols).order("at", { ascending: true }).order("id", { ascending: true }).range(off, off + 999);
        if (r.error && cols === COLS && /column/i.test(r.error.message)) { cols = BASE_COLS; setNeedSql(true); off -= 1000; continue; }
        if (r.error) { setError(/does not exist|schema cache/i.test(r.error.message) ? "The news table is not set up yet: run the News block of supabase-schema.sql in the Supabase SQL Editor." : "Could not load the news."); break; }
        rows.push(...((r.data ?? []) as unknown as Ev[]));
        if ((r.data ?? []).length < 1000) break;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!alive) return;
      setIsAdmin(Boolean(session)); setEvents(rows); setLoading(false);
    }
    // show what is stored, then let the website read the newest calendar (at most every 30 minutes) and show again
    if (reload) { load(); return () => { alive = false; }; }
    load().then(() => fetch("/api/news-sync", { method: "POST" })).catch(() => undefined).then(() => (alive ? load() : undefined));
    return () => { alive = false; };
  }, [reload]);

  const thisWeek = weekStartOf(now), nextWeek = addDays(thisWeek, 7);
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return events.filter((e) => {
      const ms = Date.parse(e.at), day = dayOf(zone, e.at);
      if (cur !== "all" && e.country !== cur) return false;
      if (when === "this" && e.week_start !== thisWeek) return false;
      if (when === "next" && e.week_start !== nextWeek) return false;
      if (when === "previous" && e.week_start >= thisWeek) return false;
      if (when === "upcoming" && ms < now) return false;
      if (when === "custom" && ((dFrom && day < dFrom) || (dTo && day > dTo))) return false;
      if (impacts.length && !impacts.includes(e.impact)) return false;
      if (keyOnly && !isKey(e)) return false;
      return !w || e.title.toLowerCase().includes(w) || (e.note ?? "").toLowerCase().includes(w);
    }).sort((a, b) => (when === "previous" ? Date.parse(b.at) - Date.parse(a.at) : Date.parse(a.at) - Date.parse(b.at)) || a.id.localeCompare(b.id));
  }, [events, when, cur, impacts, keyOnly, q, dFrom, dTo, thisWeek, nextWeek, now, zone]);
  const days = useMemo(() => { const m = new Map<string, Ev[]>(); for (const e of shown) { const d = dayOf(zone, e.at); m.set(d, [...(m.get(d) ?? []), e]); } return [...m.entries()]; }, [shown, zone]);
  const nextHigh = useMemo(() => events.filter((e) => e.country === "USD" && e.impact === "High" && Date.parse(e.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0], [events, now]);
  const weeksKept = useMemo(() => new Set(events.map((e) => e.week_start)).size, [events]);
  const currencies = useMemo(() => [...new Set(events.map((e) => e.country))].sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b))), [events]);
  const count = (imp: string) => shown.filter((e) => e.impact === imp).length;
  const toggleImpact = (v: string) => setImpacts((c) => (v === "all" ? [] : c.includes(v) ? c.filter((x) => x !== v) : [...c, v]));

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: String(data.get("email")), password: String(data.get("password")) });
    if (loginError) { setError(loginError.message); return; }
    setIsAdmin(true); setLoginOpen(false); setError("");
  }
  async function signOut() { await supabase.auth.signOut(); setIsAdmin(false); setShowForm(false); setEditing(null); }

  // a row from the calendar: only the actual figure and the note can be changed (the calendar keeps the rest up to date)
  const isManual = (e: Ev | null) => !e || e.source === "manual";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget), v = (k: string) => String(data.get(k) ?? "").trim();
    setSaving(true);
    let res;
    if (editing && !isManual(editing)) {
      res = await supabase.from("news_events").update({ actual: v("actual"), note: v("note") }).eq("id", editing.id);
    } else {
      if (!v("title") || !v("date") || !v("time")) { setSaving(false); setError("Title, date and time are needed."); return; }
      const at = nyToIso(v("date"), v("time"));
      const row = { title: v("title"), country: v("country") || "USD", impact: v("impact") || "High", at, week_start: weekStartOf(Date.parse(at)), forecast: v("forecast"), previous: v("previous"), actual: v("actual"), note: v("note"), source: "manual" };
      res = editing ? await supabase.from("news_events").update(row).eq("id", editing.id) : await supabase.from("news_events").insert({ id: `manual|${crypto.randomUUID()}`, ...row });
    }
    setSaving(false);
    if (res.error) { setError(/column|permission|policy/i.test(res.error.message) ? `${res.error.message} - run the News block of supabase-schema.sql again in the Supabase SQL Editor (it adds the manual news).` : res.error.message); return; }
    setShowForm(false); setEditing(null); setError(""); setReload((n) => n + 1);
  }
  async function remove(e: Ev) {
    if (!confirm(`Delete "${e.title}"?`)) return;
    const { error: deleteError } = await supabase.from("news_events").delete().eq("id", e.id);
    if (deleteError) { setError(deleteError.message); return; }
    setReload((n) => n + 1);
  }
  function startEdit(e: Ev) { setEditing(e); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" }); }

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><div className="hero-top"><p className="eyebrow">ECONOMIC CALENDAR · ALL PAIRS · ★ KEY FOR GOLD</p><div className="hero-actions">
      <button className="primary" onClick={() => isAdmin ? (setEditing(null), setShowForm((x) => !x)) : setLoginOpen(true)}>{isAdmin ? (showForm ? "Close form" : "+ Add news") : "Admin Login"}</button>
    </div></div><h1>Market <span>News</span></h1>
      <p className="subhead">Every currency's releases (USD first: gold moves on them; ★ = key for gold), with impact, forecast, previous and actual, in New York time or Pakistan time. Updated by itself every week (previous weeks are kept, next week appears on Sunday); news can also be added by hand.</p></div></section>

    {error && <p className="notice">{error}</p>}
    {needSql && <p className="notice">To add news by hand and fill the actual figures, run the News block of supabase-schema.sql again in the Supabase SQL Editor.</p>}
    {loginOpen && <section className="login-card"><h2>Admin sign in</h2><form onSubmit={signIn}><input name="email" type="email" placeholder="Email" required /><input name="password" type="password" placeholder="Password" required /><button className="primary">Sign in</button></form></section>}
    {isAdmin && <button className="signout" onClick={signOut}>Sign out of admin</button>}

    {isAdmin && showForm && <section className="form-card research-form news-form">
      <h2>{editing ? (isManual(editing) ? "Edit news" : `Actual / note: ${editing.title}`) : "Add news"}</h2>
      <form key={editing?.id ?? "new"} onSubmit={save}>
        {isManual(editing) && <>
          <label className="research-wide">News title<input name="title" defaultValue={editing?.title} placeholder="e.g. Fed Chair Powell Speaks" required /></label>
          <label>Date (New York)<input name="date" type="date" defaultValue={editing ? nyDay(editing.at) : NY.format(new Date())} required /></label>
          <label>Time (New York)<input name="time" type="time" defaultValue={editing ? NY_HM.format(new Date(editing.at)) : "08:30"} required /></label>
          <label>Currency<select name="country" defaultValue={editing?.country ?? "USD"}>{[...new Set(["USD", ...currencies])].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Impact<select name="impact" defaultValue={editing?.impact ?? "High"}>{IMPACTS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Forecast<input name="forecast" defaultValue={editing?.forecast} placeholder="e.g. 0.3%" /></label>
          <label>Previous<input name="previous" defaultValue={editing?.previous} placeholder="e.g. 0.2%" /></label>
        </>}
        <label>Actual<input name="actual" defaultValue={editing?.actual ?? ""} placeholder="e.g. 0.4%" /></label>
        <label className="research-wide">Note (what gold did, why it matters)<textarea name="note" defaultValue={editing?.note ?? ""} rows={3} placeholder="e.g. Gold +$25 in 15 minutes after the release" /></label>
        <div className="research-actions"><button className="primary submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add news"}</button><button type="button" className="research-cancel" onClick={() => { setEditing(null); setShowForm(false); }}>Cancel</button></div>
      </form>
    </section>}

    <section className="stats news-stats" aria-label="Summary">
      <article><span>Next high-impact USD news</span><strong>{nextHigh ? nextHigh.title : loading ? "…" : "none listed yet"}</strong>{nextHigh && <span>{dayTitle(dayOf(zone, nextHigh.at))}, {timeOf(zone, nextHigh.at)} {ZONE_NAME[zone]} · {until(Date.parse(nextHigh.at) - now)}</span>}</article>
      <article><span>Shown</span><strong>{shown.length}</strong><span>{count("High")} high · {count("Medium")} medium · {count("Low")} low · {shown.filter(isKey).length} ★</span></article>
      <article><span>This week</span><strong>{weekText(thisWeek)}</strong><span>{weeksKept} week{weeksKept === 1 ? "" : "s"} kept</span></article>
    </section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {WHEN.map(([v, label]) => <button key={v} type="button" className={when === v ? "active" : ""} aria-pressed={when === v} onClick={() => setWhen(v)}>{label}</button>)}
        {when === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Impact (pick several)</legend><div className="time-filter-buttons">
        {["all", ...IMPACTS].map((v) => { const on = v === "all" ? impacts.length === 0 : impacts.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleImpact(v)}>{v === "all" ? "All" : v}</button>; })}
        <button type="button" className={keyOnly ? "active" : ""} aria-pressed={keyOnly} onClick={() => setKeyOnly((x) => !x)} title="FOMC / Fed, NFP, CPI, PCE, PPI, GDP, Retail Sales, ISM, Jobless Claims ...">★ Key for gold only</button>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Currency</legend><div className="time-filter-buttons">
        {["all", ...currencies].map((v) => <button key={v} type="button" className={cur === v ? "active" : ""} aria-pressed={cur === v} onClick={() => setCur(v)}>{v === "all" ? "All" : v}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Show times in</legend><div className="time-filter-buttons">
        {(["ny", "pkt"] as const).map((v) => <button key={v} type="button" className={zone === v ? "active" : ""} aria-pressed={zone === v} onClick={() => setZone(v)}>{v === "ny" ? "New York time" : "Pakistan time"}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Search</legend><input className="news-search" type="search" placeholder="e.g. CPI, FOMC, Non-Farm" value={q} onChange={(e) => setQ(e.target.value)} /></fieldset>
    </section>

    <section className="table-card"><div className="table-title"><div><p className="eyebrow">CALENDAR</p><h2>{WHEN.find(([v]) => v === when)?.[1]}{when === "this" ? ` · ${weekText(thisWeek)}` : when === "next" ? ` · ${weekText(nextWeek)}` : ""}</h2></div><span>{shown.length} events</span></div>
      <div className="table-wrap"><table className="news-table"><thead><tr><th>Time ({ZONE_NAME[zone]})</th><th>{zone === "ny" ? "PKT" : "New York"}</th><th>Currency</th><th>Impact</th><th>Event</th><th>Actual</th><th>Forecast</th><th>Previous</th><th></th>{isAdmin && <th></th>}</tr></thead>
        <tbody>{days.length === 0 ? <tr><td className="empty" colSpan={isAdmin ? 10 : 9}>{loading ? "Loading…" : when === "next" ? "Next week's calendar is not published yet - it appears on Sunday." : "No news for these filters."}</td></tr>
          : days.map(([d, evs]) => <Fragment key={d}><tr className="news-day"><td colSpan={isAdmin ? 10 : 9}>{dayTitle(d)}</td></tr>
            {evs.map((e) => { const ms = Date.parse(e.at), past = ms <= now, key = isKey(e);
              return <tr key={e.id} className={`${past ? "news-past" : ""}${e.impact === "High" ? " news-high" : ""}`}><td><b>{timeOf(zone, e.at)}</b></td><td>{timeOf(zone === "ny" ? "pkt" : "ny", e.at)}</td>
                <td><b>{e.country}</b></td><td><span className={`pill ${tone(e.impact)}`}>{e.impact || "—"}</span></td>
                <td>{key && <span className="news-key" title="Key release for gold">★ </span>}{e.title}{e.source === "manual" && <span className="news-manual">added by hand</span>}{e.note && <span className="entry-sub">{e.note}</span>}</td>
                <td><b>{e.actual || "—"}</b></td><td>{e.forecast || "—"}</td><td>{e.previous || "—"}</td>
                <td className="news-when">{past ? "released" : until(ms - now)}</td>
                {isAdmin && <td className="news-admin"><button className="edit" onClick={() => startEdit(e)}>{isManual(e) ? "Edit" : "Actual"}</button>{isManual(e) && <button className="delete" onClick={() => remove(e)} aria-label={`Delete ${e.title}`}>×</button>}</td>}</tr>; })}</Fragment>)}
        </tbody></table></div>
      <p className="news-source">Source: ForexFactory economic calendar (weekly feed, no actual figures - the admin can add them) and the news added by hand. ★ = key release for gold (Fed / FOMC, jobs, inflation, growth). Times in {zone === "ny" ? "New York time (summer / winter time by itself)" : "Pakistan time"}.</p>
    </section>
  </main>;
}
