// 30 Dec (user): a dashboard left open while the website is updated kept the old program until it was refreshed by hand. Every answer of
// /api/tv-mark (asked every 5 seconds) names the version the server runs; when it is another one than this page's, the page keeps what is chosen
// (product, lots, filters, place on the page), loads itself again and puts it back. Not while somebody is using it: 10 seconds without a touch
// first, not in full screen, not while a field is being filled in; and once for each version.
import { useEffect, useRef } from "react";

export const BUILD = process.env.NEXT_PUBLIC_BUILD_STAMP ?? "";
const KEY = "gd-renew", TRIED = "gd-renewed", QUIET = 10_000;
type Kept<T> = { at: number; y: number; hash: string; s: T };

export function useRenew<T>(state: T, put: (s: T) => void, hold: boolean) {
  const now = useRef({ state, hold }); now.current = { state, hold };
  const back = useRef(put);
  useEffect(() => {
    let k: Kept<T> | null = null;
    try { k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept<T> | null; sessionStorage.removeItem(KEY); } catch { /* no memory in this browser */ }
    if (!k || Date.now() - k.at > 60_000) return;
    back.current(k.s);
    // back to the same place once the page is long enough again, unless somebody moves it first
    const y = k.y, t0 = Date.now(); let id = 0;
    const stop = () => { clearInterval(id); for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(e, stop); };
    if (y > 0) { id = window.setInterval(() => { if (document.documentElement.scrollHeight >= y + window.innerHeight * 0.9) window.scrollTo(0, y); if (Date.now() - t0 > 8000) stop(); }, 250); for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(e, stop, { passive: true }); }
    return stop;
  }, []);
  useEffect(() => {
    let used = Date.now(); const touch = () => { used = Date.now(); }, EV = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"];
    for (const e of EV) window.addEventListener(e, touch, { passive: true });
    const on = (e: Event) => {
      const b = String((e as CustomEvent).detail ?? ""); if (!BUILD || !b || b === BUILD) return;
      const a = document.activeElement?.tagName ?? "", busy = document.visibilityState === "visible" && (Date.now() - used < QUIET || a === "TEXTAREA" || a === "INPUT" && (document.activeElement as HTMLInputElement).type !== "checkbox");
      if (busy || now.current.hold || document.fullscreenElement || document.querySelector(".gd-live-fs")) return;
      try { if (sessionStorage.getItem(TRIED) === b) return; sessionStorage.setItem(TRIED, b); sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), y: window.scrollY, hash: location.hash, s: now.current.state } satisfies Kept<T>)); } catch { return; }
      location.reload();
    };
    window.addEventListener("site-version", on);
    return () => { window.removeEventListener("site-version", on); for (const e of EV) window.removeEventListener(e, touch); };
  }, []);
}
