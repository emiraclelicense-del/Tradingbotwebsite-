import { createClient } from "@supabase/supabase-js";
import { loadCompare } from "../../demo-accounts/follow-data";

// 28 Dec (point 10b): GET /api/demo-compare - the four demo accounts against their pages (app/demo-accounts/follow.ts). Read only,
// worked out at most every 10 seconds, with the site's own reading key.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let last: { t: number; body: string } | null = null, busy: Promise<string> | null = null;
async function make(): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("the database address is not set on the server");
  const { list, error } = await loadCompare(createClient(url, key, { auth: { persistSession: false } }));
  if (error) throw new Error(error);
  return JSON.stringify({ at: Date.now(), list });
}
export async function GET() {
  try {
    if (!last || Date.now() - last.t > 10000) {
      busy ??= make().finally(() => { busy = null; });
      const body = await busy; last = { t: Date.now(), body };
    }
    return new Response(last.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "could not read the demo record" }, { status: 500 });
  }
}
