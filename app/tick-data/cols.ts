// The columns of the tick summary (Kaiser 22 Dec): one row per minute (UTC), exactly as in the team's file
export const TICK_COLS = ["m", "open", "high", "low", "close", "mid_open", "mid_high", "mid_low", "mid_close", "ticks", "up", "down",
  "spread_avg", "spread_max", "vol_sum", "unchanged", "max_gap_s"] as const;
export const TICK_INTS = new Set<string>(["ticks", "up", "down", "unchanged"]);
