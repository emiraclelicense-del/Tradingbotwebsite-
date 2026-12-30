// The Golden Judge: what a reading, its results and the numbers file hold (the names are those of the calculation)
export type Word = "BEARISH" | "RANGING" | "BULLISH" | "NO JUDGMENT";
export type Span = "1h" | "2h" | "4h" | "end";
export type Reading = { t: number; price: number; usual_day: number; word: Word; strength: number; right_4h: number; move_6h: number; market_now: string; next4: number; usual4: number;
  low_1h: number | null; high_1h: number | null; low_2h: number | null; high_2h: number | null; low_4h: number | null; high_4h: number | null; low_end: number | null; high_end: number | null;
  strong_call: "" | "UP" | "DOWN"; missing: string; release: string; release_pkt: string; big_release: boolean; for_1: string; for_2: string; against: string;
  version: string; made: string; kind: "live" | "late" | "after"; note?: string; calendar?: boolean };
export type Call = { dir: 1 | -1; target_1: number; target_2: number; lost_at: number; reached_1: number | null; reached_2: number | null; lost: number | null; over: boolean; close?: number; right?: boolean };
export type Result = { close_1h?: number; close_2h?: number; close_4h?: number; close_end?: number; in_1h?: boolean; in_2h?: boolean; in_4h?: boolean; in_end?: boolean; out?: number; box?: "failed" | "way"; side_1h?: boolean; side_4h?: boolean; side_4h_5?: boolean; calm?: boolean; call?: Call };
export type Tally = Record<string, Record<string, [number, number]>>;   // what -> "all" or the part of the day -> how many, how many right
export type Numbers = { version: string; signs: string[]; live: { bands: { below: number; right: number }[]; targets: { move: number; reached: number }[]; lost: number }; record: { first_call_of_the_morning: number[] };
  hourly: { now: number; record: Record<string, number[] | string>; box: { show_failed: number; show_his_way: number }; show_inside: Record<string, number>; width_parts_pkt: [number, number][] } };
/** what the site gets: only the numbers it shows */
export type Shown = { version: string; bands: Numbers["live"]["bands"]; targets: Numbers["live"]["targets"]; lost: number; now: number; record: Record<string, number[]>; failed: number; way: number; inside: Record<string, number>; first: number[]; parts: [number, number][] };
export type Judged = Reading & { r: Result };
export type JudgeData = { at: number; day: string; days: string[]; rows: Judged[]; before: { word: Word; strength: number } | null; shown: Shown; status: { at: string; problem: string; calendar: boolean } | null;
  tally: { live: Tally | null; after: Tally | null; liveFrom: number | null }; waiting: string | null; upload: boolean; bars?: [number, number, number, number, number][] };
