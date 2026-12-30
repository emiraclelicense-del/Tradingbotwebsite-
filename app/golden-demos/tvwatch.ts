import { loadedMark, loadedMin, setDataVer } from "./engine";

// 18 Dec (open trades live): while a Golden page is open it reads the data again when the TradingView rows changed (another page or the
// server may have written the change: the mark, sig, of the Golden rows is compared with the one the page shows).
// 28 Dec: a new trade was in the demo account up to a minute before the page showed it, and a page opened with an older copy kept it until
// the next change. Now every 5 seconds the page asks for the server's last mark (/api/tv-mark, no work for the server) and compares it with
// the mark of the copy it shows, from its first read on. A new mark is read 8 seconds after it changed: the demo accounts' feed
// reads the same rows first, and the rows of one minute come in one read. Back on the tab: asked at once.
// 29 Dec: a trade closed by a candle (an M5 close, a touch) changes no row: the server's answer also names the candle minute a copy must
// reach to show it (c), and the page reads again when its copy ends before that (once for each such minute).
// Without a mark (no sync by the server itself in the last 90 seconds, e.g. Vercel): /api/tv-sync every 5 minutes as before
// (own server: NEXT_PUBLIC_TV_WATCH_SECONDS=60).
const EVERY = Math.max(30, Number(process.env.NEXT_PUBLIC_TV_WATCH_SECONDS) || 300) * 1000;
const QUICK = 5000, SETTLE_S = 8, WAIT_MAX = 20000, GAP = 10000;
export const HIDDEN_EVERY = 58_000, HIDDEN_MAX = 2 * 3600_000;
export function watchTvSync(readAt: () => string | undefined, reload: () => unknown, everyMs = EVERY) {
  let alive = true, busy = false, shown = loadedMark(), lastSync = 0, lastRead = 0, newSince = 0, askedC = 0;
  const readAgain = async (sig: string, c = 0) => {
    if (sig) { shown = sig; setDataVer(sig, c); askedC = Math.max(askedC, c); }
    newSince = 0;
    try { await reload(); } catch { /* the page keeps what it shows */ }
    lastRead = Date.now();
  };
  const sync = async () => {
    lastSync = Date.now();
    const j = (await fetch("/api/tv-sync", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { trades?: number; sig?: string } | null;
    if (!alive || !j) return;
    const changed = (j.trades ?? 0) > 0 || (!!shown && !!j.sig && j.sig !== shown);
    if (j.sig) { shown = j.sig; setDataVer(j.sig); }
    if (changed) await readAgain(j.sig ?? "");
  };
  const tick = async () => {
    if (busy || !alive) return;
    busy = true;
    try {
      const m = (await fetch("/api/tv-mark", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { sig?: string; age?: number; c?: number; b?: string } | null;
      if (!alive) return;
      if (m?.b) window.dispatchEvent(new CustomEvent("site-version", { detail: m.b }));
      const now = Date.now();
      if (!m?.sig) { if (now - lastSync >= everyMs) await sync(); return; }
      const c = m.c ?? 0, exit = c > askedC && loadedMin() > 0 && loadedMin() < c;
      if (m.sig === shown) { newSince = 0; if (exit && now - lastRead >= GAP) await readAgain(m.sig, c); return; }
      newSince ||= now;
      if ((m.age ?? 0) < SETTLE_S && now - newSince < WAIT_MAX) return;
      if (now - lastRead < GAP) return;
      await readAgain(m.sig, c);
    } finally { busy = false; }
  };
  // 29 Dec: a tab behind another one asks once a minute (it stood still before, and showed old open trades for some seconds when it was
  // looked at again); not looked at for 2 hours: it waits until it is
  let lastTick = 0, hidden = 0;
  const onShow = () => {
    const now = Date.now(), seen = document.visibilityState === "visible";
    hidden = seen ? 0 : hidden || now;
    if (!seen && (now - lastTick < HIDDEN_EVERY || now - hidden > HIDDEN_MAX)) return;
    lastTick = now; void tick();
  };
  onShow();
  const id = setInterval(onShow, QUICK);
  document.addEventListener("visibilitychange", onShow);
  return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", onShow); };
}
