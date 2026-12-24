"use client";
// 23 Dec note 6: the switch flips of one product from the worker (flips.worker.ts); 24 Dec: the product's own board from the
// server's copy (/api/switch-snap) when there is one. The figures of the last visit are shown
// at once (kept in this browser) until the new ones come. Newer rows are sent when the worker has finished (at most every 2
// minutes), so a round is never cut off by the next minute's rows; the figures stay on the cards while they are worked out again.
import { useEffect, useRef, useState } from "react";
import type { LotsMode } from "../golden-demos/lots-bar";
import type { GoldenData } from "../golden-demos/engine";
import type { Fig } from "./compute";
import type { FlipMsg, FlipOut, FlipRes } from "./flips.worker";
import type { CardProduct } from "./list";

export type Flips = { base: Fig | null; res: Record<string, FlipRes>; done: number; total: number; at: string; old: boolean; err?: string };
const EMPTY: Flips = { base: null, res: {}, done: 0, total: 0, at: "", old: false };
const RESEND_MS = 2 * 60_000;
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

export function useFlips(p: CardProduct, data: GoldenData, loading: boolean, f: Record<string, unknown>, keys: string[], from: number, to: number, on = true, lots: LotsMode = "page"): Flips {
  const wk = useRef<Worker | null>(null), sent = useRef<{ at: number; data: GoldenData | null }>({ at: 0, data: null });
  // the newest data not sent yet, and whether the worker is still on a round
  const pend = useRef<GoldenData | null>(null), busy = useRef(false), tmr = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trySend = useRef(() => {});
  trySend.current = () => {
    const w = wk.current, d = pend.current;
    if (!w || !d) return;
    if (sent.current.data && busy.current) return;
    // after an empty copy (a failed first read) the real rows go at once
    const wait = sent.current.data && sent.current.data.script.length ? RESEND_MS - (Date.now() - sent.current.at) : 0;
    if (wait > 0) { if (!tmr.current) tmr.current = setTimeout(() => { tmr.current = null; trySend.current(); }, wait); return; }
    pend.current = null; sent.current = { at: Date.now(), data: d }; busy.current = true;
    w.postMessage({ type: "data", data: d } satisfies FlipMsg);
  };
  const jobKey = JSON.stringify([p, f, keys]), per = `${from}|${to}|${lots}`, store = `swc:${hash(`${jobKey}|${per}`)}`;
  const [st, setSt] = useState<{ job: string; per: string; v: Flips }>({ job: "", per: "", v: EMPTY });
  const cur = useRef({ job: jobKey, per });
  cur.current = { job: jobKey, per };
  // the worker, once
  useEffect(() => {
    if (!on) return;
    const w = new Worker(new URL("./flips.worker.ts", import.meta.url), { type: "module" });
    wk.current = w;
    w.onmessage = (e: MessageEvent<FlipOut>) => {
      const m = e.data;
      if (m.job !== cur.current.job) return;
      if (m.type === "err" || (m.type === "res" && m.done >= m.total)) { busy.current = false; setTimeout(() => trySend.current(), 0); }
      setSt((o) => {
        const same = o.job === m.job && o.per === cur.current.per, v: Flips = same ? { ...o.v } : { ...EMPTY };
        if (m.type === "err") { v.err = m.msg; console.error("switch cards:", m.msg); }
        else if (m.type === "base") { v.base = m.fig; v.at = m.at; v.old = false; }
        else { if (m.per !== cur.current.per) return o; v.res = { ...(same ? v.res : {}), ...Object.fromEntries(m.res.map((r) => [r.k, r])) }; v.done = m.done; v.total = m.total; v.at = m.at; v.old = false; }
        return { job: m.job, per: cur.current.per, v };
      });
    };
    return () => { w.terminate(); wk.current = null; sent.current = { at: 0, data: null }; busy.current = false; if (tmr.current) { clearTimeout(tmr.current); tmr.current = null; } };
  }, [on]);
  // 24 Dec (A1): the server's copy of the product's own board (worked out every few minutes): the cards at once, nothing
  // worked out in this browser for that board; read again every 3 minutes
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const get = () => fetch(`/api/switch-snap?p=${p}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((snap) => {
      if (alive && snap && snap.v === 1 && wk.current) wk.current.postMessage({ type: "snap", snap } satisfies FlipMsg);
    }).catch(() => undefined);
    get();
    const t = setInterval(get, 3 * 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [on, p]);
  // the data (first time at once, then when the worker has finished its round)
  useEffect(() => {
    // an empty copy (the read failed or is still coming) is not worked out: the cards would show $0
    if (!wk.current || loading || !on || sent.current.data === data || !data.script.length) return;
    pend.current = data;
    trySend.current();
  }, [data, loading, on]);
  // the job and the period; the figures of the last visit in the meantime
  useEffect(() => {
    const w = wk.current;
    if (!w || !on) return;
    w.postMessage({ type: "job", job: { key: jobKey, p, f, keys } } satisfies FlipMsg);
    if (sent.current.data) busy.current = true;   // a new job starts a round
    w.postMessage({ type: "per", from, to, lots } satisfies FlipMsg);
    setSt((o) => {
      if (o.job === jobKey && o.per === per) return o;
      try { const s = localStorage.getItem(store); if (s) return { job: jobKey, per, v: { ...(JSON.parse(s) as Flips), old: true } }; } catch { /* no storage */ }
      return { job: jobKey, per, v: EMPTY };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobKey, per, on]);
  const v = st.job === jobKey && st.per === per ? st.v : EMPTY;
  // kept in this browser when every switch is worked out
  useEffect(() => { if (!v.old && v.total && v.done === v.total) try { localStorage.setItem(store, JSON.stringify(v)); } catch { /* full */ } }, [v, store]);
  return v;
}
