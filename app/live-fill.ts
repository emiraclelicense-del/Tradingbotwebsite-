// 28 Dec (late entries): the mark (tv_trades.reason) of a Golden Bounce written at its live "E1 LIMIT FILLED" alert, while the script's
// own trade still runs; the script's report at its close replaces it (app/api/tv-sync/sync.ts)
export const LIVE_FILL = "LIVE FILL, SCRIPT TRADE RUNNING";
