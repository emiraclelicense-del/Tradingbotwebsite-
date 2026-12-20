import { setDataVer } from "./engine";

// Kaiser 18 Dec (open trades live): while a Golden page is open, ask /api/tv-sync every 5 minutes (20 Dec: was every minute, with a
// server sync every minute too - Vercel paused the site on the Hobby usage limit). Another page may have written the change, so the page compares the answer's mark (sig) of the Golden rows with the last one it saw and
// reads the data again when it changed. The first answer only reads again when it wrote rows (each fresh read is a full server read).
// own server: NEXT_PUBLIC_TV_WATCH_SECONDS=60 (every minute); Vercel: 5 minutes
const EVERY = Math.max(30, Number(process.env.NEXT_PUBLIC_TV_WATCH_SECONDS) || 300) * 1000;
export function watchTvSync(readAt: () => string | undefined, reload: () => void, everyMs = EVERY) {
  let alive = true, sig = "";
  const tick = async () => {
    const j = (await fetch("/api/tv-sync", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { trades?: number; sig?: string } | null;
    if (!alive || !j) return;
    const changed = (j.trades ?? 0) > 0 || (!!sig && !!j.sig && j.sig !== sig);
    if (j.sig) { sig = j.sig; setDataVer(j.sig); }
    if (changed) reload();
  };
  tick();
  const id = setInterval(() => { if (document.visibilityState === "visible") tick(); }, everyMs);
  return () => { alive = false; clearInterval(id); };
}
