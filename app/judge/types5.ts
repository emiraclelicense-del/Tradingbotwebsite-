// Golden Judge 5, the quarter-hour layer: what a reading, a redrawn box, their results, the report and the numbers file hold (the names
// are those of the calculation)
import type { Word } from "./types";
export type Key = "1h" | "2h" | "4h" | "end";
export const KEYS: Key[] = ["1h", "2h", "4h", "end"];
export type Boxes = { [k in `${"low" | "high" | "half" | "until"}_${Key}`]?: number | null } & { [k in `${"low" | "high"}_${Key}_inner`]?: number | null };
/** 5.1 (31 Dec): the whole box round the 60-minute box (9 of 10; the box itself = its dark part, 8 of 10), and what the box was multiplied by at a
 *  reading, why, and the release that is meant */
export type Whole5 = { low_1h_whole?: number | null; high_1h_whole?: number | null; repair?: number | null; repair_why?: string; repair_title?: string; repair_at?: number };
export type Quote = { now: number; change: number; usual: number; gold: string };
export type Row5 = Boxes & Whole5 & { t: number; time_utc: string; type: "quarter" | "break"; quarter?: number; hour: number; side?: "up" | "down"; price: number; moved?: number | null; release_ahead?: string; release_title?: string; release_at?: number;
  day_high?: number; day_high_stands?: number; day_low?: number; day_low_stands?: number; last_high?: number; over_last_high?: number; last_low?: number; under_last_low?: number; hour_open?: number; green?: number;
  next_high_from?: number; next_high_to?: number; next_low_from?: number; next_low_to?: number; next_close_from?: number; next_close_to?: number;
  turn?: "" | "low" | "high"; turn_price?: number; turn_at?: number; move?: number; back?: number; holds_4h?: number; holds_day?: number; holds_23h?: number; level_50?: number; level_35?: number; level_20?: number;
  frames?: Record<string, number>; board?: Record<string, Quote | null>; version: string; made: string; kind: "live" | "after" };
export type Came = { [k in `close_${Key}`]?: number } & { [k in `in_${Key}`]?: boolean } & Record<string, boolean | number | undefined>;
export type Count = [number, number];
export type Sums = { v4?: Partial<Record<Key, Count>>; v5?: Partial<Record<Key, Count>>; quarters?: Partial<Record<Key, Count>>; redrawn?: Partial<Record<Key, Count>>; chance?: Record<string, [number, number, number][]>; word?: Record<string, Count> };
export type ReportHour = { t: number; word: Word; strength: number; kind: "live" | "after"; v4: Partial<Record<Key, Count>>; v5: Partial<Record<Key, Count>>; close: Partial<Record<Key, number>>; in4: Partial<Record<Key, boolean>>; in5: Partial<Record<Key, boolean>> };
export type Report = { day: string; kind: "live" | "after"; over: boolean; made: string; hours: ReportHour[]; misses: { t: number; by: number; close: number; low: number; high: number; release: [number, string][] }[]; day_total: Sums; last_20: Sums; days_20: number; since: Sums; first: string };
export type Totals5 = { at: string; first_live: number | null; live: Sums; after: Sums };
export type Kind5 = { has: string[]; not: string[]; gold_falls_when_stronger: number; first_hour: number };
export type Numbers5 = { version: string; box_1h?: { whole?: number }; reach: { distance: number[]; chance: number[] }; surprise: Record<string, Kind5>; turn: { levels: number[] };
  record: { box_1h: Record<string, number>; box_1h_release_ahead: number; box_1h_after_break: number; colour: Record<string, number>; last_high_low: number; low_holds_4h: Count[]; box_2h: Record<string, number>; box_end: Record<string, number>;
    right_day_end: { from: string; strong: Record<string, number>; leaning: Record<string, number>; trend_alone: number } } };
/** what the site gets: only the numbers it shows */
export type Shown5 = Pick<Numbers5, "version" | "reach" | "surprise" | "record"> & { whole: number };
export type News5 = { at: number; title: string; forecast: string; previous: string; actual: string };
/** the reading of version 4 of an hour, as far as this layer shows it */
export type Hour4 = { t: number; word: Word; strength: number; price: number; usual_day: number; low_1h: number | null; high_1h: number | null; low_4h: number | null; high_4h: number | null; in_1h?: boolean };
export type Bar5 = [number, number, number, number, number, number];   // start (UTC s), open, high, low, close, volume
export type Five = { at: number; stamp: string; day: string; days: string[]; rows: Row5[]; came: Record<string, Came>; hours: Hour4[]; shown: Shown5; status: { at: string; problem: string } | null; news: News5[]; views: { at: number; text: string }[]; upload: boolean; waiting: string | null;
  bars?: Bar5[]; report?: Report | null; record?: Totals5 | null };
export const VIEW_MAX = 6000;
/** a pasted text as it is stored: plain text, no control characters */
export const marketView = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, VIEW_MAX);
