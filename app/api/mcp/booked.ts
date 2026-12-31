// 31 Dec (team note): the connector's figures are the pages': every trading day since 26 October 2026 with the switches as they are now.
// trades = booked asks for each trade as it was decided at its own minute, with the switches of that minute (what the demo accounts were sent).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GoldenData } from "../../golden-demos/engine";
import { goldenForTools } from "../../golden-snapshot";

type A = Record<string, unknown>;
export const asBooked = (a: A) => String(a.trades ?? "").trim().toLowerCase() === "booked";
/** the Golden data of a question (each call has its own copy) */
export async function toolData(pub: SupabaseClient, a: A): Promise<GoldenData> {
  const d = await goldenForTools(pub); return asBooked(a) ? { ...d, asBooked: true } : d;
}
export const BOOKED_ARG = { type: "string", description: "now (default): every trading day since 26 October 2026 worked out with the switches as they are now, as the pages show it (on = it counts on every day, off = on no day). booked: each trade as it was decided at its own minute, with the switches of that minute, as the demo accounts were sent it" };
/** the argument of the tools that know only these two */
export function checkTrades(a: A) { const v = String(a.trades ?? "").trim().toLowerCase(); if (v && v !== "now" && v !== "booked") throw new Error(`unknown value '${String(a.trades)}': use now, booked`); }
export const WORKED_OUT = (a: A) => (asBooked(a) ? "trades = booked: each trade as it was decided at its own minute, with the switches of that minute (2026-10-26 on). The pages show every day with the switches that are on now"
  : "the switches that are on now, for all days since 26 October 2026 (Golden Breakout has no switches). Real trades: demo_accounts. The decisions of their own minute: trades = booked");
