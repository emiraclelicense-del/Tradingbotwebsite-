import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";

// Demo accounts (Kaiser 16 Dec, point 0 h + i). Table SQL: supabase-schema.sql (demo_control, demo_guard_events).
// GET  -> {"kill":false,"note":"","updated_at":"..."}: every Golden EA reads it every few seconds (GoldenGuard.mqh).
// POST from an EA (header x-ea-token = EA_LOG_TOKEN): a guard fired {"account","login","kind","detail","ticket","t"}.
// POST from the Demo Accounts page {"password","kill":true|false,"note"}: password = DEMO_CONTROL_PASSWORD on Vercel.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const same = (given: unknown, expected: string | undefined) => {
  if (typeof given !== "string" || !given || !expected) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const db = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
};
const text = (v: unknown, n: number) => (typeof v === "string" ? v : "").slice(0, n);

export async function GET() {
  const c = db();
  if (!c) return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });
  const { data, error } = await c.from("demo_control").select("kill,note,updated_at").eq("id", 1).maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ kill: !!data?.kill, note: data?.note ?? "", updated_at: data?.updated_at ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const c = db();
  if (!c) return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }

  if (request.headers.get("x-ea-token") !== null) {   // a guard event from an EA
    if (!same(request.headers.get("x-ea-token"), process.env.EA_LOG_TOKEN)) return Response.json({ error: "bad token" }, { status: 401 });
    const t = Number(body.t), login = Number(body.login), ticket = Number(body.ticket);
    const row = { t: Number.isFinite(t) && t > 0 ? new Date(t * 1000).toISOString() : new Date().toISOString(), account: text(body.account, 60) || "unknown",
      login: Number.isFinite(login) ? login : null, kind: text(body.kind, 40) || "GUARD", detail: text(body.detail, 1000), ticket: Number.isFinite(ticket) && ticket > 0 ? ticket : null };
    const { error } = await c.from("demo_guard_events").insert(row);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true });
  }

  // the kill switch (Demo Accounts page)
  if (!process.env.DEMO_CONTROL_PASSWORD) return Response.json({ error: "DEMO_CONTROL_PASSWORD not set on the server" }, { status: 500 });
  if (!same(body.password, process.env.DEMO_CONTROL_PASSWORD)) return Response.json({ error: "wrong password" }, { status: 401 });
  if (typeof body.kill !== "boolean") return Response.json({ error: "kill must be true or false" }, { status: 400 });
  const note = text(body.note, 300);
  const { error } = await c.from("demo_control").upsert({ id: 1, kill: body.kill, note, updated_at: new Date().toISOString() });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  await c.from("demo_guard_events").insert({ account: "ALL ACCOUNTS", kind: "KILL SWITCH", detail: `switched ${body.kill ? "ON" : "OFF"} on the website${note ? `: ${note}` : ""}` });
  return Response.json({ ok: true, kill: body.kill });
}
