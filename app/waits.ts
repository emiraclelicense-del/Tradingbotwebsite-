// Server only (28 Dec, late entries, on PAPER): what is known before a trade triggers - the zones of zone_log, the newest gate alert of
// every chart (Golden Rebound / Reclaim) and the Bounce limits the script has out - kept for the feed program on the own server
// (scripts/demo-feed.ts "wait", app/golden-demos/waiting.ts). Called by /api/tv-sync with what it read from the bridge; written only
// where the demo feed's folder exists. Nothing is written to the database and no demo account reads the file.
import { existsSync, renameSync, writeFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Waits, WGate, WZone } from "./golden-demos/waiting";

const DIR = process.env.DEMO_FEED_DIR || "C:\\sites\\data\\demofeed", DAYS = 21, EVERY = 3000;
type Z = { key: string; tf: string; zid: number; dir: number; top: number; bottom: number; sl: number | null; marked_at: string | null; touched_at: string | null; out_at: string | null; mitigated_at: string | null; updated_at: string };
const G = globalThis as unknown as { __waits?: { zones: Map<string, WZone>; upd: string; full: number; ran: number; text: string } };
const min = (t: string | null) => { const v = t ? Date.parse(t) : NaN; return Number.isFinite(v) ? Math.floor(v / 60000) : 0; };

/** the zones of the last 21 days (read again when `every` ms have passed): all of them once an hour, else only the ones changed since */
export async function zonesNow(db: SupabaseClient, every = EVERY): Promise<Map<string, WZone>> {
  const now = Date.now(), s = (G.__waits ??= { zones: new Map(), upd: "", full: 0, ran: 0, text: "" });
  if (now - s.ran < every) return s.zones;
  s.ran = now;
  const whole = now - s.full > 3600000, got: Z[] = [];
  for (let f = 0; ; f += 1000) {
    let q = db.from("zone_log").select("key, tf, zid, dir, top, bottom, sl, marked_at, touched_at, out_at, mitigated_at, updated_at").eq("symbol", "XAUUSD");
    q = whole ? q.gte("marked_at", new Date(now - DAYS * 86400000).toISOString()) : q.gte("updated_at", s.upd);
    const { data, error } = await q.order("updated_at").order("key").range(f, f + 999);
    if (error) return s.zones;
    got.push(...((data ?? []) as unknown as Z[]));
    if (!data || data.length < 1000) break;
  }
  if (whole) { s.zones.clear(); s.full = now; }
  for (const z of got) {
    if (z.updated_at > s.upd) s.upd = z.updated_at;
    if (z.sl != null && min(z.marked_at)) s.zones.set(z.key, [String(z.tf), Number(z.zid), z.dir, Number(z.top), Number(z.bottom), Number(z.sl), min(z.marked_at), min(z.touched_at), min(z.out_at), min(z.mitigated_at)]);
  }
  return s.zones;
}

export async function saveWaits(db: SupabaseClient, gates: Record<string, WGate>, armed: Waits["armed"]) {
  if (!existsSync(DIR)) return;
  const now = Date.now(), zones = await zonesNow(db), s = G.__waits!;
  const text = JSON.stringify({ zones: [...zones.values()], gates, armed });
  if (text === s.text) return;
  s.text = text;
  const file = `${DIR}/waits.json`; writeFileSync(`${file}.tmp`, `{"at":${now},${text.slice(1)}`); renameSync(`${file}.tmp`, file);
}
