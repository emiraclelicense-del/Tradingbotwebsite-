import { loadedMark, setDataVer } from "./engine";

// 18 Dec (open trades live): while a Golden page is open it reads the data again when the TradingView rows changed (another page or the
// server may have written the change: the mark, sig, of the Golden rows is compared with the one the page shows).
// 28 Dec: a new trade was in the demo account up to a minute before the page showed it, and a page opened with an older copy kept it until
// the next change. Now every 5 seconds the page asks for the server's last mark (/api/tv-mark, no work for the server) and compares it with
// the mark of the copy it shows, from its first read on. A new mark is read 8 seconds after it changed: the demo accounts' feed
// reads the same rows first, and the rows of one minute come in one read. Back on the tab: asked at once.
// Without a mark (no sync by the server itself in the last 90 seconds, e.g. Vercel): /api/tv-sync every 5 minutes as before
// (own server: NEXT_PUBLIC_TV_WATCH_SECONDS=60).
const EVERY = Math.max(30, Number(process.env.NEXT_PUBLIC_TV_WATCH_SECONDS) || 300) * 1000;
const QUICK = 5000, SETTLE_S = 8, WAIT_MAX = 20000, GAP = 10000;
export function watchTvSync(readAt: () => string | undefined, reload: () => unknown, everyMs = EVERY) {
  let alive = true, busy = false, shown = loadedMark(), lastSync = 0, lastRead = 0, newSince = 0;
  const readAgain = async (sig: string) => {
    if (sig) { shown = sig; setDataVer(sig); }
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
      const m = (await fetch("/api/tv-mark", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { sig?: string; age?: number } | null;
      if (!alive) return;
      const now = Date.now();
      if (!m?.sig) { if (now - lastSync >= everyMs) await sync(); return; }
      if (m.sig === shown) { newSince = 0; return; }
      newSince ||= now;
      if ((m.age ?? 0) < SETTLE_S && now - newSince < WAIT_MAX) return;
      if (now - lastRead < GAP) return;
      await readAgain(m.sig);
    } finally { busy = false; }
  };
  const onShow = () => { if (document.visibilityState === "visible") void tick(); };
  void tick();
  const id = setInterval(onShow, QUICK);
  document.addEventListener("visibilitychange", onShow);
  return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", onShow); };
}
