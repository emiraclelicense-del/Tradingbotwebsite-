// 28 Dec (late entries): the mark (tv_trades.reason) of a Golden Bounce written at its live "E1 LIMIT FILLED" alert, while the script's
// own trade still runs; the script's report at its close replaces it (app/api/tv-sync/sync.ts)
export const LIVE_FILL = "LIVE FILL, SCRIPT TRADE RUNNING";
/** a Bounce the site wrote itself because the chart's alert was silent (30 Dec, golden-demos/bounce-own.ts): the script may never report it,
 *  so it stays on the page with the exits of the site's own candles */
export const isBackup = (r: { from_history?: unknown; gate_info?: unknown }) => r.from_history === false && String(r.gate_info ?? "").includes(",SITE,~");
