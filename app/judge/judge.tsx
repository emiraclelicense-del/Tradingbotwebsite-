"use client";
// The Golden Judge (team note, 29 Dec 2026): the strip on the live chart, the small form at the top of the dashboard and the section of
// its own. An indicator only: it opens, closes and skips no trade. Only a visitor the server lets in (users.txt) gets anything from
// /api/judge; for every other one none of this is drawn and the page asks no second time.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { beep, notify } from "../dashboard/live-alerts";
import { supabase } from "../supabase";
import type { JudgeData, Judged, Reading, Tally, Word } from "./types";
import { STRENGTH, WORDS, endOf, inside, nowOf, p0, p2, pkt, usd, type M1, type Now } from "./view";
import "./judge.css";

const token = async () => { try { return (await supabase.auth.getSession()).data.session?.access_token ?? ""; } catch { return ""; } };
const ask = async (q: string) => { const t = await token(); return fetch(`/api/judge${q}`, { cache: "no-store", headers: t ? { Authorization: `Bearer ${t}` } : {} }); };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
const kept = <T,>(k: string, v: T): T => { try { const x = localStorage.getItem(k); return x ? (JSON.parse(x) as T) : v; } catch { return v; } };

/** today's readings for a visitor that may see them, else null: read every 15 s while the tab is shown */
// undefined = not asked yet (its line at the top keeps its place meanwhile), null = not for this visitor
export function useJudge(): JudgeData | null | undefined {
  const [j, setJ] = useState<JudgeData | null | undefined>(undefined);
  useEffect(() => {
    let stop = false, no = false, busy = false;
    const read = async () => {
      if (busy || no || document.visibilityState !== "visible") return; busy = true;
      try { const r = await ask(""); if (stop) return; if (!r || r.status === 404 || r.status === 401) { no = true; setJ(null); } else if (r.ok) setJ(await r.json() as JudgeData); } catch { /* the next time */ } finally { busy = false; }
    };
    void read(); const id = setInterval(read, 15000), seen = () => { if (document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", seen); const { data } = supabase.auth.onAuthStateChange((e) => { if (e === "SIGNED_IN" || e === "SIGNED_OUT" || e === "TOKEN_REFRESHED") { no = false; void read(); } });
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", seen); data.subscription.unsubscribe(); };
  }, []);
  return j;
}

const PATHS: Record<Word, string> = { BULLISH: "M12 3 L21 13 H15 V21 H9 V13 H3 Z", BEARISH: "M12 21 L3 11 H9 V3 H15 V11 H21 Z", RANGING: "M2 12 L8 6 V10 H16 V6 L22 12 L16 18 V14 H8 V18 Z", "NO JUDGMENT": "M5 10 H19 V14 H5 Z" };
const Arrow = ({ w }: { w: Word }) => <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[w]} fill="currentColor" /></svg>;
const Dots = ({ k }: { k: number }) => <span className="gj-dots" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} className={k >= i ? "on" : ""} />)}</span>;
const range = (a: number | null, b: number | null) => (a == null || b == null ? "—" : `${p0(a)} – ${p0(b)}`);

const useClock = () => { const [ms, set] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => set(Date.now()), 5000); return () => clearInterval(id); }, []); return ms; };

function Cells({ j, n }: { j: JudgeData; n: Now }) {
  const { x, w } = n, S = j.shown, side = n.side && w.dir ? n.side : "";
  return <div className={`gj gj-${w.tone}`} aria-live="polite"><div className="gj-cells">
    <div><small>He sees gold going</small><b className="gj-c"><Arrow w={x.word} />{w.name}</b>
      {x.word === "NO JUDGMENT" ? <small>{x.missing ? `missing: ${x.missing}` : "data is missing"}</small> : w.dir ? <small><Dots k={x.strength} /> {STRENGTH[x.strength]}, right in {x.right_4h}%</small> : <small>calm, about ${p0(x.next4)} in 4 hours, usual ${p0(x.usual4)}</small>}</div>
    <div><small>Next hour, until {pkt(n.end)}</small><b>{range(x.low_1h, x.high_1h)}</b><small>{x.low_1h == null ? "no zone without gold's own data" : `${n.big ? "about " : ""}${inside(S, x, "1h")}% close inside`}</small></div>
    <div><small>Next hours, until {pkt(n.e4)}</small><b>{range(x.low_4h, x.high_4h)}</b><small>{x.low_4h == null ? "—" : `${n.big ? "about " : ""}${inside(S, x, "4h")}% close inside`}</small></div>
    <div><small>Market now</small><b>{n.market}</b><small>{usd(n.move)} in 6 hours</small></div></div>
    <div className="gj-foot">
      {n.stale && <b className="gj-bad">{n.stale} since {pkt(x.t)}{j.status?.problem ? ` · ${j.status.problem}` : ""}</b>}
      {x.release && <span className="gj-news"><b>{x.release} at {x.release_pkt}</b>{n.big ? ", wider box, side is a coin" : ""}</span>}
      {j.status?.calendar === false && <span className="gj-bad">No news calendar: boxes without news</span>}
      {w.dir !== 0 && x.high_1h != null && x.low_1h != null && <span>{side === "failed" ? <><b className="gj-bad">Failed: gold closed {w.dir < 0 ? "above" : "below"} his box</b>, still right 4 hours later in {S.failed}%</>
        : side === "way" ? <><b className="gj-good">Going his way: gold closed {w.dir < 0 ? "below" : "above"} his box</b>, right 4 hours later in {S.way}%</>
        : <>{w.name} fails {w.dir < 0 ? "above" : "below"} <b>{p2(w.dir < 0 ? x.high_1h : x.low_1h)}</b></>}</span>}
      {x.word === "RANGING" && n.side && <b>Gold is {n.side} his box for this hour</b>}
      <span>{n.call ? <>Strong call <b className={n.call.dir > 0 ? "gj-good" : "gj-bad"}>{n.call.dir > 0 ? "Up" : "Down"}</b> since {pkt(n.call.from.t)} from {p2(n.call.from.price)}, {n.call.over ? "at the day end" : "now"} {usd(n.call.gone)} its way{n.call.lost ? ", lost" : n.call.hit2 ? ", target 2 reached" : n.call.hit1 ? ", target 1 reached" : ""}</>
        : (new Date().getUTCHours() + 5) % 24 >= 14 || (new Date().getUTCHours() + 5) % 24 < 3 ? "No strong call today" : "No strong call yet"}</span>
      <span className="gj-next">{x.kind === "late" ? "late reading · " : x.kind === "after" ? "calculated afterwards · " : ""}Next reading {pkt(n.next)}, in {Math.max(1, Math.ceil((n.next * 1000 - Date.now()) / 60000))} min</span>
    </div></div>;
}

/** on top of the live chart, in full screen too */
export function JudgeStrip({ j, m1, px, open }: { j: JudgeData | null; m1: M1[]; px: number | null; open: boolean }) {
  const ms = useClock(), [hide, setHide] = useState(() => kept("gj-hide", false)); if (!j) return null; const n = nowOf(j, m1, px, ms, open); if (!n) return null;
  const flip = () => { keep("gj-hide", !hide); setHide(!hide); };
  return <div className="gj-top">{!hide && <Cells j={j} n={n} />}<div className="gj-line">{!hide && <p className="gj-idea">An idea, not an order: he opens and closes no trade.</p>}
    <button type="button" className="gj-hide" onClick={flip} aria-expanded={!hide}>{hide ? "Show the Golden Judge" : "Hide the Golden Judge"}</button></div></div>;
}

/** one line at the top of the dashboard: the word and the zone of the next hour. A tap opens the section */
export function JudgeMini({ j: j0, m1, px, open, onOpen }: { j: JudgeData | null | undefined; m1: M1[]; px: number | null; open: boolean; onOpen: () => void }) {
  const j = j0 ?? null, ms = useClock(); useNotes(j, m1, px, ms, open); if (j0 === undefined) return <div className="gj-mini gj-wait" aria-hidden="true" />; if (!j) return null; const n = nowOf(j, m1, px, ms, open); if (!n) return null;
  return <button type="button" className={`gj-mini gj-${n.w.tone}`} onClick={onOpen} title="Open the Golden Judge"><span>Golden Judge</span><b className="gj-c"><Arrow w={n.x.word} />{n.w.name}</b>
    <span>{n.stale || (n.x.low_1h == null ? `missing: ${n.x.missing}` : <>until {pkt(n.end)}: <b>{range(n.x.low_1h, n.x.high_1h)}</b></>)}{n.side === "failed" ? " · failed" : n.side === "way" ? " · going his way" : ""}</span></button>;
}

// ---- sounds and browser notices, each with its own on / off, off at the start
const NOTES = [["word", "The word changes"], ["failed", "A call fails"], ["way", "A call goes his way"], ["call", "A strong call"], ["target", "A target is reached"]] as const;
type NoteSet = Record<string, { sound: boolean; notice: boolean }>;
function useNotes(j: JudgeData | null, m1: M1[], px: number | null, ms: number, open: boolean) {
  const was = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    if (!j) return; const n = nowOf(j, m1, px, ms, open); if (!n) return; const c = n.call, at = pkt(n.x.t);
    const is: Record<string, string> = { word: `${n.x.t}|${n.x.word}`, failed: n.side === "failed" ? `${n.x.t}` : "", way: n.side === "way" ? `${n.x.t}` : "", call: c ? `${c.from.t}` : "", target: c ? `${c.from.t}|${+c.hit1 + +c.hit2}` : "" }, o = was.current; was.current = is; if (!o) return;
    const S = kept<NoteSet>("gj-notes", {}), tell = (k: string, text: string, kind: "good" | "bad" | "info") => { if (S[k]?.sound) beep(kind); if (S[k]?.notice) notify(`Golden Judge: ${text}`); };
    if (o.word !== is.word && o.word.split("|")[1] !== n.x.word) tell("word", `${at} PKT ${n.w.name}, before ${WORDS[o.word.split("|")[1] as Word]?.name ?? ""}`, "info");
    if (is.failed && o.failed !== is.failed) tell("failed", `the ${n.w.name.toLowerCase()} word of ${at} has failed`, "bad");
    if (is.way && o.way !== is.way) tell("way", `gold goes the way of the ${n.w.name.toLowerCase()} word of ${at}`, "good");
    if (c && o.call !== is.call) tell("call", `strong call ${c.dir > 0 ? "up" : "down"} at ${p2(c.from.price)}`, "info");
    if (c && o.call === is.call && o.target !== is.target) tell("target", `target ${c.hit2 ? 2 : 1} reached`, "good");
  }, [j, m1, px, ms, open]);
}
function Notes() {
  const [s, set] = useState<NoteSet>(() => kept("gj-notes", {}));
  const flip = async (k: string, w: "sound" | "notice") => { const on = !s[k]?.[w]; if (on && w === "notice" && typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission(); if (on && w === "sound") beep("info");
    const n = { ...s, [k]: { ...(s[k] ?? { sound: false, notice: false }), [w]: on } }; keep("gj-notes", n); set(n); };
  return <table className="gj-t"><thead><tr><th>Tell me when</th><th>Sound</th><th>Browser notice</th></tr></thead><tbody>{NOTES.map(([k, t]) => <tr key={k}><td>{t}</td>{(["sound", "notice"] as const).map((w) => <td key={w}><input type="checkbox" checked={!!s[k]?.[w]} onChange={() => void flip(k, w)} aria-label={`${t}: ${w}`} /></td>)}</tr>)}</tbody></table>;
}

// ---- the day in a chart of its own (5-minute candles), as in the design
function DayChart({ j, bars, px, live, wait }: { j: JudgeData; bars: number[][]; px: number | null; live: boolean; wait: boolean }) {
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(900); useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setW(Math.max(280, el.clientWidth))); o.observe(el); return () => o.disconnect(); }, []);
  const R = j.rows, x = R[R.length - 1], nar = W < 640, H = nar ? 320 : 400, r = 58, b = 40, g = nar ? 900 : 300, col = (y: Reading) => `var(--gj-${WORDS[y.word].tone})`; if (!x || !bars.length) return <div ref={box} className="gd-empty">{wait ? "Reading the candles…" : "No candles of this day."}</div>;
  const v: number[][] = []; for (const z of bars) { const k = Math.floor(z[0] / g) * g, q = v[v.length - 1]; if (q && q[0] === k) { q[2] = Math.max(q[2], z[2]); q[3] = Math.min(q[3], z[3]); q[4] = z[4]; } else v.push([k, z[1], z[2], z[3], z[4]]); }
  const t1 = live ? endOf(x.t, 4) : Math.max(v[v.length - 1][0] + g, endOf(x.t, 1)), t0 = Math.max(R[0].t, live ? t1 - ((W - r) / (nar ? 5.2 : 6.2)) * g : R[0].t), X = (t: number) => ((t - t0) / (t1 - t0)) * (W - r), bw = (g / (t1 - t0)) * (W - r);
  const seen = v.filter((z) => z[0] >= t0), vis = R.filter((y) => endOf(y.t, 1) > t0 && y.low_1h != null), hs = [...seen.map((z) => z[2]), ...vis.map((y) => y.high_1h!), ...(live && x.high_4h != null ? [x.high_4h] : [])], ls = [...seen.map((z) => z[3]), ...vis.map((y) => y.low_1h!), ...(live && x.low_4h != null ? [x.low_4h] : [])];
  const pad = (Math.max(...hs) - Math.min(...ls)) * 0.04, hi = Math.max(...hs) + pad, lo = Math.min(...ls) - pad, Y = (p: number) => 8 + ((H - b - 16) * (hi - p)) / (hi - lo), q = px ?? seen[seen.length - 1]?.[4] ?? x.price;
  const zone = (y: Reading, a: number, e: number, l: number | null, h: number | null, op: number, st: number, k: string) => { const A = Math.max(0, X(a)), E = Math.min(W - r, X(e)); return l == null || h == null || E <= A ? null : <rect key={k} x={A + 0.5} y={Y(h)} width={Math.max(1, E - A - 1)} height={Y(l) - Y(h)} rx="3" fill={col(y)} fillOpacity={op} stroke={col(y)} strokeOpacity={st} />; };
  return <div ref={box}><svg width={W} height={H} role="img" aria-label="Gold candles with the zone the Judge expected for every hour" className="gj-svg">
    {[0, 1, 2, 3].map((k) => { const p = lo + ((hi - lo) * (k + 0.5)) / 4; return <g key={k}><line x1="0" x2={W - r} y1={Y(p)} y2={Y(p)} stroke="var(--gd-grid)" /><text x={W - r + 6} y={Y(p) + 4}>{p.toFixed(1)}</text></g>; })}
    {R.map((y) => (live && y === x ? null : zone(y, y.t, endOf(y.t, 1), y.low_1h, y.high_1h, 0.1, 0.35, `z${y.t}`)))}
    {live && zone(x, x.t, endOf(x.t, 4), x.low_4h, x.high_4h, 0.1, 0.45, "z4")}{live && zone(x, x.t, endOf(x.t, 1), x.low_1h, x.high_1h, 0.26, 1, "z1")}
    {seen.map((z) => { const f = z[4] >= z[1] ? "var(--gd-up)" : "var(--gd-dn)", c = X(z[0] + g / 2); return <g key={z[0]}><line x1={c} x2={c} y1={Y(z[2])} y2={Y(z[3])} stroke={f} /><rect x={c - Math.max(1, bw * 0.34)} y={Math.min(Y(z[1]), Y(z[4]))} width={Math.max(2, bw * 0.68)} height={Math.max(1, Math.abs(Y(z[1]) - Y(z[4])))} fill={f} /></g>; })}
    {R.map((y) => (y.r.in_1h === false && y.r.close_1h != null && X(endOf(y.t, 1)) > 4 ? <circle key={`c${y.t}`} cx={X(endOf(y.t, 1)) - 2} cy={Y(y.r.close_1h)} r="5" fill="none" stroke="var(--gj-dn)" strokeWidth="2"><title>Closed outside the zone</title></circle> : null))}
    {R.map((y, i) => { const a = Math.max(0, X(y.t)), e = X(endOf(y.t, 1)); return e <= 0 ? null : <g key={`w${y.t}`}><rect x={a + 1} y={H - b + 2} width={Math.max(1, e - a - 2)} height="12" rx="3" fill={col(y)} fillOpacity={WORDS[y.word].dir ? [0.35, 0.55, 0.8, 1][y.strength] : 1}><title>{pkt(y.t)} {WORDS[y.word].name}</title></rect>{X(y.t) >= 0 && i % (e - a < 24 ? 4 : e - a < 40 ? 3 : 1) === 0 && <text x={a + 1} y={H - 10}>{pkt(y.t)}</text>}</g>; })}
    {live && <><line x1="0" x2={W - r} y1={Y(q)} y2={Y(q)} stroke="var(--gd-buy,#5CA8FF)" strokeDasharray="3 3" /><rect x={W - r + 1} y={Y(q) - 10} width={r - 1} height="20" rx="4" fill="var(--gd-buy,#3454B4)" /><text x={W - r + 5} y={Y(q) + 4} className="gj-px">{q.toFixed(1)}</text></>}
  </svg></div>;
}

// ---- how often it was right
const ROWS: [string, string, string][] = [["zone_1h", "zone_1h", "Zone of the next hour"], ["zone_1h_big_release", "zone_1h_big", "The same with a big US number in that hour"], ["", "zone_2h", "Zone of the next 2 hours"], ["zone_4h", "zone_4h", "Zone of the next 4 hours"], ["zone_4h_big_release", "zone_4h_big", "The same with a big US number in the next hour"], ["", "zone_end", "Zone of the day end"],
  ["ranging", "ranging", "Ranging: calmer than usual"], ["ranging_any_hour", "calm_any", "Calmer than usual, any hour"], ["side_1h", "side_1h", "Bearish or bullish, 1 hour"], ["strong_1h", "side_1h_3", "The same, strong only"], ["side_4h", "side_4h", "Bearish or bullish, 4 hours"], ["", "side_4h_0", "The same, a coin"], ["", "side_4h_1", "The same, weak"], ["", "side_4h_2", "The same, middle"], ["", "side_4h_3", "The same, strong"], ["", "side_4h_5", "4 hours, from the price 5 minutes after the reading"], ["strong_4h", "side_4h_5_3", "The same, strong only"],
  ["", "call", "Strong call right at the day end"], ["", "target_1", "Target 1 reached"], ["", "target_2", "Target 2 reached"], ["", "lost", "Call lost came"], ["", "after_lost", "Day end still on the call's side after it"], ["", "failed_came", "Failed came"], ["", "failed", "Gold still on the word's side 4 hours after the reading, failed"], ["", "way_came", "Going his way came"], ["", "way", "Gold still on the word's side 4 hours after the reading, his way"]];
const share = (z?: [number, number]) => (z?.[0] ? `${Math.round((100 * z[1]) / z[0])}%` : "—");
function Trust({ j }: { j: JudgeData }) {
  const S = j.shown, L = j.tally.live, A = j.tally.after, [who, setWho] = useState<"live" | "after">("live"), T: Tally | null = who === "live" ? L : A, cell = (z?: [number, number]) => <td title={z ? `${z[1]} right of ${z[0]}` : ""}>{share(z)}{z ? <small> {z[1]}/{z[0]}</small> : null}</td>;
  return <section className="gd-card gj-card"><h3>How far to trust each part</h3>
    <div className="gj-wide"><table className="gj-t gj-trust"><thead><tr><th></th><th colSpan={3} className="gj-mid">Test on the past</th><th>Live{j.tally.liveFrom ? ` since ${new Date(j.tally.liveFrom * 1000 + 18000000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}` : ""}</th><th>Calculated afterwards</th></tr><tr><th></th><th>2011–19</th><th>since 2021</th><th>from 26 Oct</th><th>this version</th><th>from 26 Oct</th></tr></thead>
      <tbody>{ROWS.map(([p, k, t]) => { const past = (p ? S.record[p] : null) ?? (k === "call" ? [S.first[1], S.first[2]] : k === "target_1" ? [S.targets[0].reached] : k === "target_2" ? [S.targets[1].reached] : k === "failed" ? [S.failed] : k === "way" ? [S.way] : null);
        return <tr key={k}><td>{t}</td>{past && past.length === 1 ? <td colSpan={3} className="gj-mid">{past[0]}%</td> : [0, 1, 2].map((i) => <td key={i}>{past?.[i] != null ? `${past[i]}%` : "—"}</td>)}{cell(L?.[k]?.all)}{cell(A?.[k]?.all)}</tr>; })}</tbody></table></div>
    <h4>By part of the day (PKT) <span className="gj-seg"><button type="button" aria-pressed={who === "live"} onClick={() => setWho("live")}>Live</button><button type="button" aria-pressed={who === "after"} onClick={() => setWho("after")}>Calculated afterwards</button></span></h4>
    {T ? <div className="gj-wide"><table className="gj-t"><thead><tr><th></th>{S.parts.map(([a, b]) => <th key={a}>{String(a).padStart(2, "0")}:00–{String(b % 24).padStart(2, "0")}:00</th>)}</tr></thead><tbody>{ROWS.filter(([, k]) => T[k]).map(([, k, t]) => <tr key={k}><td>{t}</td>{S.parts.map((_, i) => cellOf(T[k]?.[String(i)], i))}</tr>)}</tbody></table></div> : <p className="gd-sub">No live reading is over yet.</p>}
    <p className="gd-sub">The zones know the US calendar: before a big number they are wider, and still they break more often there. The side is the weakest part. “Market now” only says what gold did.</p>
    <p className="gd-sub"><b>Trading by hand:</b> the wrong edge of the zone is the line where his call has failed. The zone is no entry: selling or buying at its edge lost after cost, and against a strong word it lost most.</p></section>;
}
const cellOf = (z: [number, number] | undefined, i: number) => <td key={i} title={z ? `${z[1]} right of ${z[0]}` : ""}>{share(z)}{z ? <small> {z[1]}/{z[0]}</small> : null}</td>;

function Upload({ j }: { j: JudgeData }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [busy, setBusy] = useState(false);
  const send = async (f: File | undefined) => { if (!f) return; setBusy(true); setMsg(null);
    try { const t = await token(), r = await fetch("/api/judge", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: await f.text() }), a = await r.json() as { ok?: boolean; version?: string; error?: string }; setMsg(a.ok ? { ok: true, t: `Taken: “${a.version}” counts from the next full hour.` } : { ok: false, t: a.error ?? `error ${r.status}` }); }
    catch { setMsg({ ok: false, t: "The file could not be sent." }); } finally { setBusy(false); } };
  return <section className="gd-card gj-card"><h3>New version</h3><p className="gd-sub">In use: <b>{j.shown.version}</b>{j.waiting ? <>. Waiting for the next full hour: <b>{j.waiting}</b></> : null}. A golden_judge json file with a new version name counts from the next full hour. Old readings keep their version, and each version has its own live record.</p>
    <label className="gj-file">{busy ? "Sending…" : "Choose the file"}<input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ""; }} /></label>{msg && <p className={msg.ok ? "gj-good" : "gj-bad"} role="status">{msg.t}</p>}</section>;
}

/** the section "Golden Judge" */
export function JudgeSection({ today, m1, px, open }: { today: JudgeData; m1: M1[]; px: number | null; open: boolean }) {
  const ms = useClock(), [day, setDay] = useState(""), [d, setD] = useState<JudgeData | null>(null), [err, setErr] = useState(""), past = !!day && day !== today.day, last = today.rows[today.rows.length - 1]?.t ?? 0, turn = useRef(0);
  // only the answer to the last question counts: the one of another day may come later
  const load = useCallback(async (k: string) => { const me = ++turn.current; try { const r = await ask(`?bars=1${k ? `&day=${k}` : ""}`); if (!r?.ok) throw new Error(); const v = await r.json() as JudgeData; if (me === turn.current) { setD(v); setErr(""); } } catch { if (me === turn.current) setErr("The day could not be read."); } }, []);
  useEffect(() => { void load(past ? day : ""); if (past) return; const id = setInterval(() => { if (document.visibilityState === "visible") void load(""); }, 60000); return () => clearInterval(id); }, [day, past, load, last]);
  const j = past ? (d?.day === day ? d : null) : today, bars = d && j && d.day === j.day ? d.bars ?? [] : [], n = useMemo(() => (j ? nowOf(j, past ? [] : m1, past ? null : px, ms, open && !past) : null), [j, m1, px, ms, open, past]);
  const D = today.days, i = D.indexOf(day || today.day), pick = (k: string) => setDay(k === today.day ? "" : k);
  const nav = <div className="gj-nav"><button type="button" disabled={i <= 0} onClick={() => pick(D[i - 1])} aria-label="The day before">‹</button><select value={day || today.day} onChange={(e) => pick(e.target.value)} aria-label="Trading day">{[...D].reverse().map((k) => <option key={k} value={k}>{new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}{k === today.day ? " (newest)" : ""}</option>)}</select><button type="button" disabled={i < 0 || i >= D.length - 1} onClick={() => pick(D[i + 1])} aria-label="The next day">›</button></div>;
  if (!j || !n) return <div className="gd-sec gj-sec">{nav}<p className="gd-empty">{err || "Reading the day…"}</p></div>;
  const x = n.x, c = n.call, done = j.rows.filter((r) => r.r.in_1h != null), sides = j.rows.filter((r) => r.r.side_1h != null);
  const zoneRow = (t: string, a: number | null, b: number | null) => <tr><td>{t}</td><td><b>{range(a, b)}</b></td></tr>;
  return <div className="gd-sec gj-sec">{nav}{err && <p className="gj-bad">{err}</p>}
    <section className="gd-card gj-card">{past ? null : <Cells j={j} n={n} />}
      {!past && n.changed && <p><b>Changed this hour</b>, before {WORDS[n.changed].name}.</p>}
      <DayChart j={j} bars={bars} px={past ? null : px} live={!past && open} wait={!err && !(d && d.day === j.day)} />
      <p className="gd-sub"><b>{past ? "This day" : "So far this day"}:</b> {done.filter((r) => r.r.in_1h).length} of {done.length} hours closed inside his zone{sides.length ? `, side right in ${sides.filter((r) => r.r.side_1h).length} of ${sides.length} hours` : ""}. A red ring marks an hour that closed outside.</p></section>
    <div className="gj-three">
      {!past && <section className="gd-card gj-card"><h3>Where he expects gold</h3><table className="gj-t"><thead><tr><th>Close of the time, 80%</th><th>Between</th></tr></thead><tbody>{zoneRow(`Next hour, until ${pkt(n.end)}`, x.low_1h, x.high_1h)}{zoneRow(`2 hours, until ${pkt(endOf(x.t, 2))}`, x.low_2h, x.high_2h)}{zoneRow(`4 hours, until ${pkt(n.e4)}`, x.low_4h, x.high_4h)}{zoneRow(`End of the day, ${pkt(endOf(x.t, 0))}`, x.low_end, x.high_end)}</tbody></table>{n.big && <p className="gd-sub">A big US number comes in this hour: {inside(j.shown, x, "1h")}% for the hour, {inside(j.shown, x, "4h")}% for 4 hours.</p>}</section>}
      {!past && <section className="gd-card gj-card"><h3>Why he says it</h3>{x.missing ? <p>No judgment: {x.missing} is missing.</p> : n.w.dir ? <><ul>{[x.for_1, x.for_2].filter(Boolean).map((t) => <li key={t}>{t}</li>)}</ul>{x.against && <p className="gd-sub">Against it: {x.against.toLowerCase()}.</p>}</> : <p>He expects little movement: about ${p0(x.next4)} from high to low in the next 4 hours. Usual at this hour is ${p0(x.usual4)}.</p>}<p className="gd-sub">The strongest of {81} small facts. A fact can speak for the other side: a big trend often goes on after two days against it.</p></section>}
      <section className="gd-card gj-card"><h3>Strong call of the day</h3>{c ? <><p><b className={c.dir > 0 ? "gj-good" : "gj-bad"}>{c.dir > 0 ? "Up" : "Down"}</b> since {pkt(c.from.t)} from {p2(c.from.price)}, {c.over ? "at the day end" : "now"} {usd(c.gone)} its way</p>
        <table className="gj-t"><tbody><tr><td>Target 1 <small>reached in {j.shown.targets[0].reached}%</small></td><td><b>{p2(c.t1)}</b>{c.hit1 ? " reached" : ""}</td></tr><tr><td>Target 2 <small>reached in {j.shown.targets[1].reached}%</small></td><td><b>{p2(c.t2)}</b>{c.hit2 ? " reached" : ""}</td></tr><tr><td>Call lost at</td><td><b>{p2(c.lostAt)}</b>{c.lost ? " lost" : ""}</td></tr></tbody></table>
        {c.over ? <p className="gd-sub">Gold closed the day {c.gone > 0 ? "on" : "not on"} its side.</p> : <p className="gd-sub">With the move so far, such a call was still right at the end of the day in <b>{c.right}%</b>.</p>}</> : <p>None{past ? "" : ". It comes only from 06:00 to 13:00 PKT, and not on every day"}.</p>}<p className="gd-sub">The first call of a day was right at the end of the day in {j.shown.first[0]}%. Information only: nothing is closed.</p></section></div>
    <section className="gd-card gj-card"><h3>The day hour by hour</h3><div className="gj-wide"><table className="gj-t"><thead><tr><th>PKT</th><th className="gj-l">He saw</th><th>Zone</th><th>Closed</th></tr></thead><tbody>{[...j.rows].reverse().map((r) => <HourRow key={r.t} r={r} />)}</tbody></table></div><p className="gd-sub">The number behind the word is its strength, 0 (a coin) to 3 (strong). * calculated afterwards, ° late.</p></section>
    <Trust j={today} />
    <section className="gd-card gj-card"><h3>Sounds and notices</h3><Notes /></section>
    {today.upload && <Upload j={today} />}
    <p className="gj-idea">An idea, not an order: he opens and closes no trade. <small>Version {x.version}</small></p></div>;
}
const HourRow = ({ r }: { r: Judged }) => <tr><td>{pkt(r.t)}{r.kind === "after" ? "*" : r.kind === "late" ? "°" : ""}</td><td className={`gj-l gj-${WORDS[r.word].tone}`}><b className="gj-c">{WORDS[r.word].name}{WORDS[r.word].dir ? ` ${r.strength}` : ""}</b>{r.missing ? <small> {r.missing}</small> : null}{r.strong_call ? <small> · strong call {r.strong_call.toLowerCase()}</small> : null}{r.r.box ? <small> · {r.r.box === "way" ? "his way" : "failed"}</small> : null}</td><td>{r.low_1h == null ? "—" : `${p0(r.low_1h)}–${p0(r.high_1h)}`}</td><td className={r.r.in_1h === false ? "gj-bad" : ""}>{r.r.close_1h == null ? "open" : `${p0(r.r.close_1h)}${r.r.in_1h === false ? " out" : ""}`}</td></tr>;
