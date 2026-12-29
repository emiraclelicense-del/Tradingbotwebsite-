"use client";

// 30 Dec: the red line under the menu when a TradingView alert stopped sending (/api/alert-watch, asked once a minute while the page is
// seen). It also goes into the live chart's alert log, with its sound / notification, once per alert ("A TradingView alert stopped sending").
import { useEffect, useRef, useState } from "react";
import type { AlertWatch, Quiet } from "./golden-demos/alert-watch";
import { addLog, beep, loadSet, notify } from "./dashboard/live-alerts";

const NAME: Record<Quiet["kind"], string> = { bounce: "Golden Bounce", break: "Golden Break", gate: "Golden Rebound / Reclaim gate", zones: "Golden Zones Log" };
const pkt = (s: number) => new Date(s * 1000 + 5 * 3600000).toISOString().slice(11, 16);
/** one text per script: its charts and the earliest time */
export function quietText(w: AlertWatch): { id: string; text: string }[] {
  return (["bounce", "break", "gate", "zones"] as const).flatMap((kind) => {
    const l = w.list.filter((x) => x.kind === kind); if (!l.length) return [];
    const tfs = l.map((x) => `M${x.tf}`).join(", "), note = kind === "bounce" ? (w.own ? "the site writes these trades itself until the alert speaks again" : "these trades are missing") : kind === "break" ? "the site's own rows stay" : kind === "zones" ? "new zones may be missing" : "the trades go on from the site's own candles";
    return [{ id: `${kind}|${tfs}`, text: `TradingView alert silent: ${NAME[kind]} ${tfs} since ${pkt(Math.min(...l.map((x) => x.since)))} PKT (${note}). Please look at the alert in TradingView.` }];
  });
}

export default function AlertBar() {
  const [rows, setRows] = useState<{ id: string; text: string }[]>([]), told = useRef(new Set<string>());
  useEffect(() => {
    let off = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const w = (await (await fetch("/api/alert-watch", { cache: "no-store" })).json()) as AlertWatch; if (off) return;
        const got = w.list?.length ? quietText(w) : []; setRows((old) => (JSON.stringify(old) === JSON.stringify(got) ? old : got));
        const set = loadSet(), fresh = got.filter((x) => !told.current.has(x.id)); if (!fresh.length) return;
        for (const x of fresh) told.current.add(x.id);
        if (!set.tv) return;
        addLog(fresh.map((x) => ({ t: Date.now(), k: "tv" as const, text: x.text }))); if (set.sound) beep("bad"); if (set.notify) for (const x of fresh) notify(x.text);
      } catch { /* asked again in a minute */ }
    };
    void ask(); const id = setInterval(ask, 60000), seen = () => void ask(); document.addEventListener("visibilitychange", seen);
    return () => { off = true; clearInterval(id); document.removeEventListener("visibilitychange", seen); };
  }, []);
  return rows.length ? <div className="alert-bar" role="alert">{rows.map((x) => <p key={x.id}>{x.text}</p>)}</div> : null;
}
