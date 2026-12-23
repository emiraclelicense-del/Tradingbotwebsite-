"use client";
// Golden Replay (Kaiser 22 Dec, item 9; a tab of the Golden Dashboard, user 22 Dec): pick a trading day, play / pause / speed; each trade appears at its entry with its entry,
// stop and target lines and closes at its exit; the day's closed and open result and the "Whole day, minute by minute" line grow
// with the replay; volume profile (POC / VAH / VAL, the day before dotted) and ZigZag. Kaiser's working page (Lightweight Charts
// 4.2.3), run on the site's own data: /api/replay (days, a week's candles, a week's trades from the Golden Grid engine).
import { useEffect, useRef, useState } from "react";
import * as LC from "lightweight-charts";
import { MARKUP } from "./markup";
import { supabase } from "../supabase";
import { startReplay } from "./replay-app";
import "./replay.css";

type Days = [string, number, number, number, number, number, number, number][];
// Kaiser 22 Dec item 11: the Dukascopy ticks per minute of a week (tick_summary XAUUSD_DUKA, public read): [UTC minute, ticks]
async function ticksOf(w: string): Promise<[number, number][]> {
  const a = `${w}T00:00:00Z`, b = new Date(Date.parse(a) + 7 * 86400000).toISOString(), out: [number, number][] = [];
  for (let k = 0; k < 12; k++) {
    const { data, error } = await supabase.from("tick_summary").select("m,ticks").eq("symbol", "XAUUSD_DUKA").gte("m", a).lt("m", b).order("m").range(k * 1000, k * 1000 + 999);
    if (error || !data) break;
    for (const x of data as { m: string; ticks: number | null }[]) if (x.ticks != null) out.push([Math.floor(Date.parse(x.m) / 60000), Number(x.ticks)]);
    if (data.length < 1000) break;
  }
  return out;
}
const getJson = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };

// Kaiser 22 Dec item 8: the replay with one switch turned the other way (the Golden Grid with / without it)
const SW: [string, string][] = [["", "The Golden Grid as it is"],
  ["qa:0", "without Q1a"], ["qb:0", "without Q1b"], ["qc:0", "without Q1c"], ["qd:0", "without Q1d"], ["qe:0", "without Q1e"],
  ["sc:0", "without the second close"], ["scF:1", "with second close further against"], ["bt:0", "without the Bounce target at tide 4"],
  ["wsw:1", "with W (against the daily trend)"], ["na11:1", "with NA 11"], ["nyl:0", "without the New York lock"], ["rtc:0", "without the Rebound two-close stop"], ["t4r:0", "without Tide 4 release"], ["dtp:0", "without the Double turn pause"],
  ["bba:0", "without Bull→Bear Asia only"], ["nyr:0", "without NY first hour release"], ["a1s:0", "without the Rebound 3-zone target"], ["b24:0", "without the 24-hour Bounce lot"],
  ["s1:0", "without switch 1"], ["s3:0", "without switch 3"], ["s4:0", "without switch 4"], ["s5a:0", "without 5a Fed day"], ["s5b:0", "without 5b day after Fed"], ["s6a:0", "without 6a"], ["s2:0", "without the x1.3 lot"], ["s6b:0", "without the x1.13 lot"],
  ["v1s:1", "with V1 Shanghai volume"], ["n1:1", "with N1 New York lock"], ["gbl:1", "with the Give-back lock"]];

export default function ReplayView() {
  const root = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("Loading the days…");
  const [sw, setSw] = useState("");
  useEffect(() => {
    let dispose: (() => void) | null = null, alive = true;
    const q = sw ? `&sw=${encodeURIComponent(sw)}` : "";
    (async () => {
      try {
        setMsg("Loading the days…");
        const j = await getJson(`/api/replay?part=days${q}`) as { days: Days };
        if (!alive || !root.current) return;
        setMsg("");
        root.current.innerHTML = MARKUP;
        const span = root.current.querySelector("#span");
        if (span && j.days.length) span.textContent = `${fmt(j.days[0][0])} to ${fmt(j.days[j.days.length - 1][0])}, PKT time`;
        dispose = startReplay(root.current, {
          LC, days: j.days,
          candles: (w: string) => getJson(`/api/replay?part=candles&week=${w}`).then((x) => x.candles),
          trades: (w: string) => getJson(`/api/replay?part=trades&week=${w}${q}`).then((x) => x.trades),
          ticks: ticksOf,
        });
      } catch (e) { if (alive) setMsg(`The replay did not load: ${String(e instanceof Error ? e.message : e)}. Reload the page.`); }
    })();
    return () => { alive = false; dispose?.(); };
  }, [sw]);
  // the dashboard's light / dark switch sets body data-theme; the replay repaints when its root's data-theme changes
  useEffect(() => {
    const el = root.current; if (!el) return;
    const sync = () => { const t = document.body.dataset.theme; if (t && el.dataset.theme !== t) el.dataset.theme = t; };
    sync(); const mo = new MutationObserver(sync); mo.observe(document.body, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return <>
    <div className="gr-sw"><label>Switches <select value={sw} onChange={(e) => setSw(e.target.value)}>{SW.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {sw && <small> · the replay, the day&apos;s figures and the whole-day line follow this choice; pick &quot;as it is&quot; to compare</small>}</div>
    {msg && <p className="gr-msg">{msg}</p>}
    <div className="gr-root" ref={root} />
  </>;
}
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
