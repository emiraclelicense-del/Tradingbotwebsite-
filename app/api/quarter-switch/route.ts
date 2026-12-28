import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { changed, nextSet, nextTradingDay, posText, Q_POS, setOf, type QPos } from "../../golden-demos/quarter-switch";
import { canStoreSw, quarterSw, storeSw } from "../../quarter-store";
import { tradingDayOf } from "../../trading-day";

// 28 Dec note, part 2: the switch "Hold a quarter" of the Golden Grid page (golden-demos/quarter-switch.ts), kept on the server.
// GET  -> the position of the trading day now, the one to come and every change so far.
// POST {"password","pos":"off"|"6h"|"day"|"run","g":true|false,"h":true|false}: counts from the next trading day on, never in the
//      middle of one; password = DEMO_CONTROL_PASSWORD, as the kill switch (the Golden Grid demo account follows the page).
// Golden Harvest is on paper only for now, so it has no switch.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const same = (given: unknown, expected: string | undefined) => {
  if (typeof given !== "string" || !given || !expected) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const state = () => {
  const l = quarterSw().grid, today = tradingDayOf(Date.now()), now = setOf(l, today), next = nextSet(l, today);
  return { product: "Golden Grid", trading_day: today, now: now ?? { from: "", pos: "off", g: false, h: false }, now_text: posText(now), next, next_text: next ? posText(next) : null, a_change_counts_from: nextTradingDay(today), changes: l };
};
export async function GET() {
  return Response.json(state(), { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  let b: Record<string, unknown>;
  try { b = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!process.env.DEMO_CONTROL_PASSWORD) return Response.json({ error: "DEMO_CONTROL_PASSWORD not set on the server" }, { status: 500 });
  if (!same(b.password, process.env.DEMO_CONTROL_PASSWORD)) return Response.json({ error: "wrong password" }, { status: 401 });
  if (!Q_POS.some(([k]) => k === b.pos) || typeof b.g !== "boolean" || typeof b.h !== "boolean") return Response.json({ error: "pos = off, 6h, day or run; g and h = true or false" }, { status: 400 });
  if (!canStoreSw()) return Response.json({ error: "the server has no folder to keep the switch in" }, { status: 500 });
  const sw = quarterSw();
  try { storeSw({ ...sw, grid: changed(sw.grid, { pos: b.pos as QPos, g: b.g, h: b.h }) }); } catch { return Response.json({ error: "the switch could not be stored" }, { status: 500 }); }
  const s = state(), url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // the record of the change, beside the kill switch's
  if (url && key) await createClient(url, key, { auth: { persistSession: false } }).from("demo_guard_events").insert({ account: "Golden Grid", kind: "HOLD A QUARTER", detail: s.next ? `from trading day ${s.next.from}: ${s.next_text}` : `stays as it is: ${s.now_text}` }).then(() => undefined, () => undefined);
  return Response.json({ ok: true, ...s });
}
