"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// News: the economic calendar (table news_events, filled by /api/news-sync from ForexFactory's weekly feed).
// Every week is kept, so the previous weeks stay; the next week appears when the calendar publishes it (Sunday).
// Times in New York time (default) or Pakistan time (PKT), with the other one next to it; days follow the chosen time.

type Ev = { id: string; title: string; country: string; impact: string; at: string; week_start: string; forecast: string; previous: string };
type When = "this" | "next" | "previous" | "upcoming" | "all" | "custom";
const WHEN: [When, string][] = [["this", "This week"], ["next", "Next week"], ["upcoming", "Coming up"], ["previous", "Previous weeks"], ["all", "All"], ["custom", "Date range"]];
const IMPACTS = ["High", "Medium", "Low", "Holiday"];
const PKT = 5 * 3600000;
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const weekStartOf = (ms: number) => { const d = new Date(`${NY.format(new Date(ms))}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const pktDay = (iso: string) => new Date(Date.parse(iso) + PKT).toISOString().slice(0, 10);
const nyDay = (iso: string) => NY.format(new Date(iso));
type Zone = "ny" | "pkt";
const dayOf = (z: Zone, iso: string) => (z === "ny" ? nyDay(iso) : pktDay(iso));
const timeOf = (z: Zone, iso: string) => (z === "ny" ? nyTime(iso) : pktTime(iso));
const ZONE_NAME: Record<Zone, string> = { ny: "New York", pkt: "PKT" };
const dayTitle = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const pktTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const nyTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
const weekText = (ymd: string) => `${new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })} – ${new Date(`${addDays(ymd, 6)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })}`;
const tone = (impact: string) => (impact === "High" ? "loss" : impact === "Medium" ? "be" : impact === "Holiday" ? "tf" : "open");
const until = (ms: number) => { const m = Math.round(ms / 60000); if (m < 60) return `in ${m} min`; const h = Math.floor(m / 60); return h < 48 ? `in ${h} h ${m % 60} min` : `in ${Math.floor(h / 24)} days`; };

export default function NewsPage() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [when, setWhen] = useState<When>("this");
  const [cur, setCur] = useState("all");
  const [impacts, setImpacts] = useState<string[]>([]);   // empty = all
  const [q, setQ] = useState("");
  const [zone, setZone] = useState<Zone>("ny");
  const [dFrom, setDFrom] = useState(() => NY.format(new Date(Date.now() - 7 * 86400000)));
  const [dTo, setDTo] = useState(() => NY.format(new Date()));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { document.body.dataset.theme = "dark"; const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let alive = true;
    async function load() {
      const rows: Ev[] = [];
      for (let off = 0; ; off += 1000) {
        const r = await supabase.from("news_events").select("id,title,country,impact,at,week_start,forecast,previous").order("at", { ascending: true }).order("id", { ascending: true }).range(off, off + 999);
        if (r.error) { setError(/does not exist|schema cache/i.test(r.error.message) ? "The news table is not set up yet: run the News block of supabase-schema.sql in the Supabase SQL Editor." : "Could not load the news."); break; }
        rows.push(...((r.data ?? []) as Ev[]));
        if ((r.data ?? []).length < 1000) break;
      }
      if (!alive) return;
      setEvents(rows); setLoading(false);
    }
    // show what is stored, then let the website read the newest calendar (at most every 30 minutes) and show again
    load().then(() => fetch("/api/news-sync", { method: "POST" })).catch(() => undefined).then(() => (alive ? load() : undefined));
    return () => { alive = false; };
  }, []);

  const thisWeek = weekStartOf(now), nextWeek = addDays(thisWeek, 7);
  const currencies = useMemo(() => [...new Set(events.map((e) => e.country))].sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b))), [events]);
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return events.filter((e) => {
      const ms = Date.parse(e.at), day = dayOf(zone, e.at);
      if (when === "this" && e.week_start !== thisWeek) return false;
      if (when === "next" && e.week_start !== nextWeek) return false;
      if (when === "previous" && e.week_start >= thisWeek) return false;
      if (when === "upcoming" && ms < now) return false;
      if (when === "custom" && ((dFrom && day < dFrom) || (dTo && day > dTo))) return false;
      if (cur !== "all" && e.country !== cur) return false;
      if (impacts.length && !impacts.includes(e.impact)) return false;
      return !w || e.title.toLowerCase().includes(w);
    }).sort((a, b) => (when === "previous" ? Date.parse(b.at) - Date.parse(a.at) : Date.parse(a.at) - Date.parse(b.at)) || a.id.localeCompare(b.id));
  }, [events, when, cur, impacts, q, dFrom, dTo, thisWeek, nextWeek, now, zone]);
  const days = useMemo(() => { const m = new Map<string, Ev[]>(); for (const e of shown) { const d = dayOf(zone, e.at); m.set(d, [...(m.get(d) ?? []), e]); } return [...m.entries()]; }, [shown, zone]);
  const nextHigh = useMemo(() => events.filter((e) => e.country === "USD" && e.impact === "High" && Date.parse(e.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0], [events, now]);
  const weeksKept = useMemo(() => new Set(events.map((e) => e.week_start)).size, [events]);
  const count = (imp: string) => shown.filter((e) => e.impact === imp).length;
  const toggleImpact = (v: string) => setImpacts((c) => (v === "all" ? [] : c.includes(v) ? c.filter((x) => x !== v) : [...c, v]));

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">ECONOMIC CALENDAR</p><h1>Market <span>News</span></h1>
      <p className="subhead">Every release of the week with its impact, forecast and previous value, in New York time or Pakistan time (the other one next to it). Updated by itself; previous weeks are kept, next week&apos;s news appears when the calendar publishes it (Sunday).</p></div></section>

    {error && <p className="notice">{error}</p>}

    <section className="stats news-stats" aria-label="Summary">
      <article><span>Next high-impact USD news</span><strong>{nextHigh ? nextHigh.title : loading ? "…" : "none listed yet"}</strong>{nextHigh && <span>{dayTitle(dayOf(zone, nextHigh.at))}, {timeOf(zone, nextHigh.at)} {ZONE_NAME[zone]} · {until(Date.parse(nextHigh.at) - now)}</span>}</article>
      <article><span>Shown</span><strong>{shown.length}</strong><span>{count("High")} high · {count("Medium")} medium · {count("Low")} low</span></article>
      <article><span>This week</span><strong>{weekText(thisWeek)}</strong><span>{weeksKept} week{weeksKept === 1 ? "" : "s"} kept</span></article>
    </section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {WHEN.map(([v, label]) => <button key={v} type="button" className={when === v ? "active" : ""} aria-pressed={when === v} onClick={() => setWhen(v)}>{label}</button>)}
        {when === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Show times in</legend><div className="time-filter-buttons">
        {(["ny", "pkt"] as const).map((v) => <button key={v} type="button" className={zone === v ? "active" : ""} aria-pressed={zone === v} onClick={() => setZone(v)}>{v === "ny" ? "New York time" : "Pakistan time"}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Impact (pick several)</legend><div className="time-filter-buttons">
        {["all", ...IMPACTS].map((v) => { const on = v === "all" ? impacts.length === 0 : impacts.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleImpact(v)}>{v === "all" ? "All" : v}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Currency</legend><div className="time-filter-buttons">
        {["all", ...currencies].map((v) => <button key={v} type="button" className={cur === v ? "active" : ""} aria-pressed={cur === v} onClick={() => setCur(v)}>{v === "all" ? "All" : v}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Search</legend><input className="news-search" type="search" placeholder="e.g. CPI, FOMC, Non-Farm" value={q} onChange={(e) => setQ(e.target.value)} /></fieldset>
    </section>

    <section className="table-card"><div className="table-title"><div><p className="eyebrow">CALENDAR</p><h2>{WHEN.find(([v]) => v === when)?.[1]}{when === "this" ? ` · ${weekText(thisWeek)}` : when === "next" ? ` · ${weekText(nextWeek)}` : ""}</h2></div><span>{shown.length} events</span></div>
      <div className="table-wrap"><table className="news-table"><thead><tr><th>Time ({ZONE_NAME[zone]})</th><th>{zone === "ny" ? "PKT" : "New York"}</th><th>Currency</th><th>Impact</th><th>Event</th><th>Forecast</th><th>Previous</th><th></th></tr></thead>
        <tbody>{days.length === 0 ? <tr><td className="empty" colSpan={8}>{loading ? "Loading…" : when === "next" ? "Next week's calendar is not published yet - it appears on Sunday." : "No news for these filters."}</td></tr>
          : days.map(([d, evs]) => <Fragment key={d}><tr className="news-day"><td colSpan={8}>{dayTitle(d)}</td></tr>
            {evs.map((e) => { const ms = Date.parse(e.at), past = ms <= now;
              return <tr key={e.id} className={`${past ? "news-past" : ""}${e.impact === "High" ? " news-high" : ""}`}><td><b>{timeOf(zone, e.at)}</b></td><td>{timeOf(zone === "ny" ? "pkt" : "ny", e.at)}</td><td><b>{e.country}</b></td>
                <td><span className={`pill ${tone(e.impact)}`}>{e.impact || "—"}</span></td><td>{e.title}</td><td>{e.forecast || "—"}</td><td>{e.previous || "—"}</td>
                <td className="news-when">{past ? "released" : until(ms - now)}</td></tr>; })}</Fragment>)}
        </tbody></table></div>
      <p className="news-source">Source: ForexFactory economic calendar (weekly feed; it has no actual figures). Times converted to {zone === "ny" ? "New York time (summer / winter time by itself)" : "Pakistan time"}.</p>
    </section>
  </main>;
}
