// How each TradingView strategy trades - shown on its history tab ("How this strategy works").

export type StrategyKey = "lux" | "bounce" | "bsched" | "bgate";

type StrategyInfo = { name: string; script: string; tab: string; href: string; traded: string; summary: string; rules: string[] };

// shared by all three: the order block engine
export const COMMON_RULES = [
  "Order block: the fresh LuxAlgo internal order block nearest to price.",
  "Entries: 4 limit orders inside the order block - E1 at its near edge, E4 at its far edge (E2, E3 in between).",
  "Stop loss: beyond the order block with an ATR buffer (M20 / M30: 30 pips further).",
  "Take profit: M1-M9 TP1 = E1 + 50 pips, TP2 = E1 + 80 pips (TP2 closes the setup); M10 and higher TP1-TP4 (at most 80 / 90 pips per step).",
  "After TP1: the unfilled limits are cancelled and the SL moves to the entry + 10 pips; after TP2 the SL follows one TP behind.",
  "Alerts go out the moment a level is hit (live, mid-candle); every closed trade comes to this website with its trend, market, ADX, max move and after-SL move.",
];

export const STRATEGIES: Record<StrategyKey, StrategyInfo> = {
  lux: {
    name: "OB Touch & Go",
    script: "new.pine",
    tab: "Touch & Go (All OBs)",
    href: "/tv-history",
    traded: "Traded live by the GOLD EA v1.76 (M10 Live.063, M15 Live.066, M20 Live.065).",
    summary: "Every fresh order block gets its limits - no trend, ADX or session filter.",
    rules: [
      "Every order block is traded, 24 hours, every market condition.",
      "A closer new order block replaces a waiting (unfilled) setup; a filled setup runs until its target, BE or SL.",
    ],
  },
  bounce: {
    name: "Bounce Back",
    script: "bounceback.pine",
    tab: "Bounce Back",
    href: "/bounce-history",
    traded: "Not on the live accounts - only the Bounce Back EA (demo, magic 9966) trades it.",
    summary: "Touch & Go, but only order blocks in an H1 ADX / trend pot.",
    rules: [
      "Pot from the last closed H1 candle: ADX(14) and EMA 50 vs EMA 200 (with trend = order block side same as the EMA trend).",
      "P1: with trend, ADX 25-40 (healthy trend).",
      "P2: against trend, ADX 20-25 (fade a weak trend).",
      "P3: against trend, ADX above 40 (exhaustion fade).",
      "Skipped: ADX below 20 (ranging), with trend ADX 20-25 or above 40, against trend ADX 25-40.",
      "When the pot closes, unfilled limits are cancelled; the order block gets them again when its pot opens. A filled trade is never closed by the filter.",
    ],
  },
  bsched: {
    name: "Bounce Back Schedule",
    script: "bouncebackSchedule.pine",
    tab: "Bounce Schedule",
    href: "/schedule-history",
    traded: "Traded by the Bounce Schedule EA (demo, magic 9977), which also closes everything at 02:45 PKT itself. A Strategy Tester version (bouncebackScheduleStrategy.pine) is there for backtests.",
    summary: "Bounce Back with a session schedule, news pauses, pot P4 and no positions overnight.",
    rules: [
      "Pots: P1 with trend ADX 26-40, P2 against trend ADX 21-25, P3 against trend ADX above 40, P4 with trend ADX 20-25 (M5-M30 charts only). ADX from the last closed H1 candle; the pot is checked again right before a fill, so a setup whose pot closed never fills.",
      "Asia 04:15-12:00 PKT: P1 P2 P3 P4. London 12:00-18:00: P1 P3. New York 18:00-02:45: P1 P2. Pause 02:45-04:15: none (PKT winter - runs on New York time, so it moves 1 hour earlier in US summer time).",
      "Monday starts 05:00 PKT, Tuesday-Friday 04:15 PKT. 02:45 PKT every day: all pending limits cancelled and a running trade closed at market (Closed 02:45) - no positions overnight or over the weekend.",
      "News pauses (no new entries, a running trade keeps its SL / TP): 60 min before to 30 min after FOMC, CPI and NFP (NFP automatic; FOMC / CPI from the list in the script inputs), and 30 min after a price shock (one M1 candle more than 8x the average M1 range of the last 4 hours and more than 8 pips).",
      "A pending setup whose pot, session or news window closes is cancelled. First touch only: an order block is used up at its first E1 touch - if it had no limits then (pot, session, news closed, or another setup running), it is never traded on a later touch and is listed as NOT TRADED with the reason.",
      "H1 ADX and EMAs always from the last closed H1 candle (it changes once per hour, at the H1 close).",
      "Logged with every trade / order block: daily ER20 (net move / path of the last 20 daily closes, up to yesterday) and range ratio (yesterday's true range / 20-day average). Quiet choppy day = ER20 0.15 or lower and range ratio below 1.0 - a script setting can stop new entries then (off now).",
    ],
  },
  bgate: {
    name: "Golden Gate v2.2 (EXTENDED)",
    script: "BB_Gate_EX-GGv2.2.pine (bouncebackGate.pine, GATE = GG v2.2)",
    tab: "Golden Gate",
    href: "/gate-history",
    traded: "Traded by three demo EAs (alert ids _xi), one per exit profile - THE GOLDEN TARGETS: D1 Golden Strike EA (magic 9981), D2 Golden Split EA (9982), D3 Golden Run EA (9983). 1.00 lot at E1, the other levels 0.01 markers.",
    summary: "Bounce Schedule with the EXTENDED schedule and Kaiser's turn gate: it flips the H1 trend early or skips a zone when the trend is turning.",
    rules: [
      "Pots as Bounce Schedule (P1 with ADX 26-40, P2 against ADX 21-25, P3 against ADX above 40, P4 with ADX 20-25 Asia), but with the trend the gate uses. EXTENDED schedule: P1, P2 and P3 in every session (pause 02:45-04:15 PKT, news pauses, first touch only).",
      "gap14 / gap50 = |H1 EMA 50 - EMA 200| / H1 ATR 14 / 50 (Wilder). Structure = M30 / H1 close through the last 3/3 swing. fast = M15 and H1 EMA 5/13 on the same side. Zone break = an M30-H4 zone touched at E1 and then hit at its SL in the last 8 hours.",
      "High charts (M10-H4) flip the trend: HI_STRUCT gap14 below 1.25 and M30 + H1 structure against it; HI_BREAK gap14 below 1.25 and a zone break against it; HI_EARLY gap14 below 1.50 and M30 structure + fast against it (M10: 1.00 / 1.00 / 2.00).",
      "Low charts (M1-M6): LO_TURN (M30 structure and M15 EMA 5/13 against the trend, gap14 below 1.25, H1 ADX 30-40) flips the trend and no skip is checked; otherwise LO_SKIP_G3 (gap50 below 1.50, fast against the zone) and LO_SKIP_G1 (gap14 below 1.00, M30 EMA 9/21 against the trend, with-trend zone) skip it.",
      "Every touched zone is logged with its gate data: rule fired, trend used, pot and TRADE / SKIP (Excel: the gate columns).",
      "THE GOLDEN TARGETS (exit profile per demo account; Golden Gate decides the direction, the Golden Targets how the profit is taken). Same for all three: the whole lot at E1, the original zone SL, TP1 / TP2 as above, unfilled limits cancelled at TP1, daily flat 02:45 PKT.",
      "Golden Strike: 100% closed at TP1 (or 100% at the SL first).",
      "Golden Split: at TP1 50% of everything filled (E1-E4) is closed and the SL of the rest moves to E1 + 10 pips; the other 50% at TP2 (M10 and higher too: TP2, never TP3 / TP4, no trailing) or at entry + 10 pips if price comes back first.",
      "Golden Run: at TP1 50% of everything filled (E1-E4) is closed and the SL of the rest moves to E1 + 10 pips; the other 50% has no TP: it closes at the first M5 candle that CLOSES on the wrong side of the M5 EMA50 (BUY below, SELL above; only after TP1, wicks don't count), at entry + 10 pips, or at the daily flat. Logged: what that half would have made at TP2.",
      "Golden Bounce (the Golden Run account, EA v1.20): every trade also logs the virtual Golden Strike and Golden Split results on the same fills and lots, zone depth d = |E1 - SL|, session, the largest move for and against from E1 up to the daily close, and a repeat flag (same side, E1 within $0.50 and 30 minutes of an earlier trade).",
      "Section 2b (Kaiser 7 Dec): on M1-M6 Golden Bounce and Golden Reclaim trade the M5-close stop - 100 pips beyond the entry level (Bounce: E1), counted only when an M5 candle closes beyond it, with a 200-pip emergency stop always on the broker; half out at 70 pips, then the runner with its stop at the fill. M10-H1 and Golden Rebound keep the zone stop; Golden Break stays version 1. Every trade logs the 100-pip stop virtually (on an M5 close and on touch) and, on 2b trades, the zone-stop result.",
      "Logged per demo trade (Excel sheet Golden Targets): exit profile, TP1 time / price, exit time / price / reason (TP1 / TP2 / RUNNER EMA / SL / ENTRY STOP / DAILY FLAT), P/L first and second half.",
    ],
  },
};

/** The rules of one strategy, folded ("How this strategy works"). */
export function StrategyBox({ k }: { k: StrategyKey }) {
  const s = STRATEGIES[k];
  return <details className="table-card tv-strategy">
    <summary><b>How this strategy works</b> - {s.name}: {s.summary}</summary>
    <div className="tv-strategy-body">
      <p className="tv-strategy-traded">{s.traded} TradingView script: <code>{s.script}</code>.</p>
      <h3>{s.name}</h3>
      <ul>{s.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      <h3>Same in every strategy</h3>
      <ul>{COMMON_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
    </div>
  </details>;
}
