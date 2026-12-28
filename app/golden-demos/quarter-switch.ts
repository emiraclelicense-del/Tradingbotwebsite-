// 28 Dec note, part 2: the switch "Hold a quarter" of the Golden Grid page, kept on the server (every page, the connector and the demo
// account read the same position). Four positions (off, 6 hours, day's end, running day) and two small switches: g = only while the
// day is in plus, h = Day guard. A change counts from the next trading day, never in the middle of one: each entry says from which
// trading day on it counts, the last one at or before a day is that day's position.
//  - the page: the position of the trading day now, on the whole record since 26 October (as every other switch of the page);
//  - the demo account, and the Side stop of a day: the position that was ON that day (nothing before the first day it was on).
// Golden Harvest: on paper only for now (team, 28 Dec), so it has no entry.
import { addDay, tradingDayOf } from "../trading-day";
import type { QForm } from "./quarter";

export type QPos = "off" | "6h" | "day" | "run";
export type QSet = { from: string; pos: QPos; g: boolean; h: boolean; at?: string };
export type QSw = { grid: QSet[]; harvest: QSet[] };
export const Q_POS: [QPos, string][] = [["off", "Off"], ["6h", "6 hours"], ["day", "Day's end"], ["run", "Running day"]];
// the start as asked: 6 hours with g and h, Golden Grid, from Wednesday 30 December 2026, 04:00 PKT
export const Q_START: QSw = { grid: [{ from: "2026-12-30", pos: "6h", g: true, h: true }], harvest: [] };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const okSet = (x: unknown): x is QSet => { const s = x as QSet; return !!s && DAY.test(s.from) && Q_POS.some(([k]) => k === s.pos) && typeof s.g === "boolean" && typeof s.h === "boolean"; };
// what is stored (anything else = the start above)
export function readQSw(x: unknown): QSw {
  const o = x as Partial<QSw> | null, l = (v: unknown) => (Array.isArray(v) ? v.filter(okSet).sort((a, b) => a.from.localeCompare(b.from)) : null);
  return { grid: l(o?.grid) ?? Q_START.grid, harvest: l(o?.harvest) ?? [] };
}
// days without gold trading (named by the date they end on): a quarter is never held into one
export const GOLD_CLOSED = new Set(["2026-12-25", "2027-01-01"]);
// the trading day after `day` (no Saturday, Sunday or closed day)
export function nextTradingDay(day: string): string {
  let d = addDay(day, 1);
  for (let k = 0; k < 10; k++, d = addDay(d, 1)) { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6 && !GOLD_CLOSED.has(d)) return d; }
  return d;
}
// the position of a trading day, and the one still to come
export const setOf = (l: QSet[], day: string): QSet | null => { let r: QSet | null = null; for (const s of l) if (s.from <= day) r = s; return r; };
export const nextSet = (l: QSet[], day: string): QSet | null => l.find((s) => s.from > day) ?? null;
export const formOf = (s: QSet | null): QForm | null => (!s || s.pos === "off" ? null : { k: "on", label: posText(s), clock: s.pos, g: s.g, h: s.h });
export const posText = (s: QSet | null) => (!s || s.pos === "off" ? "Off" : `${Q_POS.find(([k]) => k === s.pos)![1]}${s.g ? ", day in plus" : ""}${s.h ? `${s.g ? " and" : ","} Day guard` : ""}`);
// a change made now: from the next trading day on (one not started yet is replaced)
export function changed(l: QSet[], n: Omit<QSet, "from" | "at">, now = Date.now()): QSet[] {
  const from = nextTradingDay(tradingDayOf(now)), keep = l.filter((s) => s.from < from), last = keep[keep.length - 1] ?? null, same = last ? last.pos === n.pos && last.g === n.g && last.h === n.h : n.pos === "off";
  return same ? keep : [...keep, { from, ...n, at: new Date(now).toISOString() }];
}

// what an engine run needs (computeGolden's filter "qz"): id = part of the key its rows are kept under
export type QZ = { id: string; form: (day: string) => QForm | null; live: (day: string) => boolean; tops?: Record<string, number> };
const REC = "2026-10-26";
// how = "page": the position of the trading day now on the whole record; "demo": each day's own position; "ahead": as "page", or while
// the switch is off the position it changes to (the server works out the day tops with it, so they are there when it starts)
export function qzOf(d: { qsw?: QSw; qt?: Record<string, number>; qtOn?: boolean }, how: "page" | "demo" | "ahead" = "page", now = Date.now()): QZ | null {
  const l = d.qsw?.grid; if (!l?.length) return null;
  const today = tradingDayOf(now), cur = formOf(setOf(l, today)) ?? (how === "ahead" ? formOf(nextSet(l, today)) : null), live = (day: string) => !!formOf(setOf(l, day));
  if (how === "demo" ? !l.some((s) => s.from <= today && s.pos !== "off") : !cur) return null;
  return { id: `q${how[0]}${today}${l.map((s) => `${s.from}${s.pos}${+s.g}${+s.h}`).join("")}`, form: how === "demo" ? (day) => formOf(setOf(l, day)) : (day) => (day >= REC ? cur : null), live, ...(d.qtOn && d.qt ? { tops: d.qt } : {}) };
}
