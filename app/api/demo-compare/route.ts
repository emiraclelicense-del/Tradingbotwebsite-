import { createClient } from "@supabase/supabase-js";
import { loadCompare } from "../../demo-accounts/follow-data";

// 28 Dec (point 10b): GET /api/demo-compare - the four demo accounts against their pages (app/demo-accounts/follow.ts). Read only,
// worked out at most every 10 seconds, with the site's own reading key.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const last = new Map<string, { t: number; body: string }>(), busy = new Map<string, Promise<string>>();
async function make(run: string): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("the database address is not set on the server");
  const { list, error, runs } = await loadCompare(createClient(url, key, { auth: { persistSession: false } }), undefined, run);
  if (error) throw new Error(error);
  return JSON.stringify({ at: Date.now(), list, runs });
}
// ?run=YYYY-MM-DD = an older start of the accounts (2 Jan 2027: a fresh start is a run of its own), without it the one that goes on now
export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams.get("run") ?? "", run = /^\d{4}-\d{2}-\d{2}$/.test(q) && q.startsWith("202") ? q : ""; let l = last.get(run);
    if (!l || Date.now() - l.t > 10000) {
      let b = busy.get(run); if (!b) { b = make(run).finally(() => { busy.delete(run); }); busy.set(run, b); }
      l = { t: Date.now(), body: await b }; if (last.size > 20) last.clear(); last.set(run, l);
    }
    return new Response(l.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "could not read the demo record" }, { status: 500 });
  }
}
