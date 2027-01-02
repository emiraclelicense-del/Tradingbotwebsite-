// The switch families of the dashboard's "switches of each product" card and of the connector's product_switches tool: the
// Golden Harvest board's families (harvest.ts) with the exit extras, and how the engine reads a switch left out.
import { HV_FAMILIES } from "../golden-harvest/harvest";

// these are off unless set true, every other one is on unless set false (engine.ts)
export const OFF_UNLESS_TRUE = new Set(["hl", "ss", "c1", "d2", "gbl", "n1", "q1", "s5b", "s6a", "s6b", "t4r", "v1s", "zl", "scF", "wsw", "na11", "nyl", "rtc", "md", "gm", "mdP", "gmP", "t2", "rm", "tg", "pp3", "hp1", "hp2", "hp3", "hp4", "qt", "qtP", "sch", "schP", "schH", "schO", "bo2", "af", "day4", "omd", "room", "size", "bsz", "htop", "hcw", "hrm45", "hbo5", "rw", "mt", "r24", "bo3", "m4l", "gx"]);
export const isOn = (f: object, k: string) => { const v = (f as Record<string, unknown>)[k]; return OFF_UNLESS_TRUE.has(k) ? v === true : v !== false; };
export const FAMS: [string, string, [string, string][]][] = HV_FAMILIES.map(([n, w, l]) => [n, w, n === "Exit"
  ? [...l, ["sc15", "Second close · the $15 line"], ["scF", "Second close · further against"], ...(l.some(([k]) => k === "btL") ? [] : [["btL", "Bounce target · the $7 lock"]])] : l] as [string, string, [string, string][]]);
