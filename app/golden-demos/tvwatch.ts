// Kaiser 18 Dec (open trades live): while a Golden page is open, ask /api/tv-sync every minute. The server also syncs every
// minute on its own (/api/m1-feed), so the page compares the answer's mark (sig) of the Golden rows with the last one it saw and
// reads the data again when it changed. The first answer only reads again when it wrote rows, or when the copy shown is more than
// two minutes old (the cached copy can be older after a quiet spell).
export function watchTvSync(readAt: () => string | undefined, reload: () => void, everyMs = 60000) {
  let alive = true, sig = "", first = true;
  const tick = async () => {
    const j = (await fetch("/api/tv-sync", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { trades?: number; sig?: string } | null;
    if (!alive || !j) return;
    const old = first && Date.now() - Date.parse(readAt() ?? "") > 120000;
    const changed = (j.trades ?? 0) > 0 || old || (!!sig && !!j.sig && j.sig !== sig);
    if (j.sig) sig = j.sig;
    first = false;
    if (changed) reload();
  };
  tick();
  const id = setInterval(() => { if (document.visibilityState === "visible") tick(); }, everyMs);
  return () => { alive = false; clearInterval(id); };
}
