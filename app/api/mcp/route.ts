import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";

// MCP connector (Model Context Protocol, Streamable HTTP, stateless JSON): lets Claude read this site's data.
// READ-ONLY: M1 candles, the Pine script trades (tv_trades: Golden Bounce / Break / Rebound / Reclaim ...) and the EA trades.
// Access: env MCP_TOKEN on Vercel; the client sends "Authorization: Bearer <token>" (Claude Code) or ?key=<token> in the URL.
// No token set on the server = the connector is off.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROTOCOL = "2025-06-18";
const PLAYS: Record<string, string[]> = {
  bounce: ["BGXI|"], break: ["GBRK|"], rebound: ["GRB|"], reclaim: ["GRC|"], golden: ["BGXI|", "GBRK|", "GRB|", "GRC|"],
};

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function authorized(request: Request, token: string) {
  const h = request.headers.get("authorization") ?? "";
  const bearer = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  const q = new URL(request.url).searchParams.get("key") ?? "";
  return (!!bearer && same(bearer, token)) || (!!q && same(q, token));
}

const iso = (v: unknown) => {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T00:00:00Z" : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const lim = (v: unknown, def: number, max: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : def;
};

const TOOLS = [
  {
    name: "m1_candles",
    description: "Raw 1-minute candles (TradingView M1 feed) from the site's M1 Data page. Times are UTC (t = candle open). Oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "Symbol, default XAUUSD" },
        from: { type: "string", description: "Start, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "End (exclusive), ISO time or YYYY-MM-DD (UTC)" },
        limit: { type: "number", description: "Max candles, default 1000, max 5000" },
      },
    },
  },
  {
    name: "script_trades",
    description: "Pine script trades / zones stored from TradingView (table tv_trades). play: bounce (BGXI), break (GBRK), rebound (GRB), reclaim (GRC), golden (all four), or any key prefix such as 'BSCHED|'. Filter on closed_at (UTC). virtual_info / gate_info hold the pipe-separated script fields. Oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        play: { type: "string", description: "bounce | break | rebound | reclaim | golden, or a key prefix ending with |" },
        tf: { type: "string", description: "Chart timeframe in minutes, e.g. 5, 15, 60 (optional)" },
        from: { type: "string", description: "closed_at from, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "closed_at before, ISO time or YYYY-MM-DD (UTC)" },
        columns: { type: "string", description: "Comma-separated columns (default all)" },
        limit: { type: "number", description: "Max rows, default 500, max 2000" },
      },
      required: ["play"],
    },
  },
  {
    name: "ea_trades",
    description: "Trades logged by the MT5 EAs (table trade_entries). Filter on created_at (UTC). Newest first.",
    inputSchema: {
      type: "object",
      properties: {
        bot_name: { type: "string", description: "Exact bot name (optional)" },
        from: { type: "string", description: "created_at from, ISO time or YYYY-MM-DD (UTC)" },
        to: { type: "string", description: "created_at before, ISO time or YYYY-MM-DD (UTC)" },
        limit: { type: "number", description: "Max rows, default 200, max 2000" },
      },
    },
  },
  {
    name: "trade_results",
    description: "Daily trade results entered on the site's home page (table trade_results). Newest first.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", description: "Max rows, default 200, max 2000" } },
    },
  },
  {
    name: "research",
    description: "Alexior Research page (/research): strategies to study - name, YouTube link, explanation. Optional search text. Newest first.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Text to find in the name or explanation (optional)" },
        limit: { type: "number", description: "Max rows, default 100, max 500" },
      },
    },
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", "public", any, any>;

// pub = the publishable (anon) key: trade_results / research_strategies are public tables whose grants cover anon, not the service role
async function callTool(db: Db, pub: Db, name: string, a: Record<string, unknown>) {
  if (name === "m1_candles") {
    const symbol = typeof a.symbol === "string" && a.symbol ? a.symbol.toUpperCase() : "XAUUSD";
    let q = db.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", symbol);
    const f = iso(a.from), t = iso(a.to);
    if (f) q = q.gte("t", f);
    if (t) q = q.lt("t", t);
    const { data, error } = await q.order("t", { ascending: true }).limit(lim(a.limit, 1000, 5000));
    if (error) throw new Error(error.message);
    return { symbol, count: data.length, candles: data };
  }
  if (name === "script_trades") {
    const play = typeof a.play === "string" ? a.play.trim() : "";
    const pre = PLAYS[play.toLowerCase()] ?? (/^[A-Z0-9_]{2,12}\|$/i.test(play) ? [play.toUpperCase()] : null);
    if (!pre) throw new Error("unknown play: use bounce, break, rebound, reclaim, golden or a key prefix like 'GRC|'");
    const cols = typeof a.columns === "string" && /^[a-z_, ]+$/i.test(a.columns) ? a.columns : "*";
    let q = db.from("tv_trades").select(cols).or(pre.map((p) => `key.like.${p}%`).join(","));
    if (typeof a.tf === "string" && /^\w{1,4}$/.test(a.tf)) q = q.eq("tf", a.tf);
    const f = iso(a.from), t = iso(a.to);
    if (f) q = q.gte("closed_at", f);
    if (t) q = q.lt("closed_at", t);
    const { data, error } = await q.order("closed_at", { ascending: true }).limit(lim(a.limit, 500, 2000));
    if (error) throw new Error(error.message);
    return { play, count: data.length, rows: data };
  }
  if (name === "ea_trades") {
    let q = db.from("trade_entries").select("*");
    if (typeof a.bot_name === "string" && a.bot_name) q = q.eq("bot_name", a.bot_name);
    const f = iso(a.from), t = iso(a.to);
    if (f) q = q.gte("created_at", f);
    if (t) q = q.lt("created_at", t);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(lim(a.limit, 200, 2000));
    if (error) throw new Error(error.message);
    return { count: data.length, rows: data };
  }
  if (name === "trade_results") {
    const { data, error } = await pub.from("trade_results").select("*").order("trade_date", { ascending: false }).limit(lim(a.limit, 200, 2000));
    if (error) throw new Error(error.message);
    return { count: data.length, rows: data };
  }
  if (name === "research") {
    let q = pub.from("research_strategies").select("name,youtube_url,explanation,created_at,updated_at");
    if (typeof a.search === "string" && a.search.trim()) {
      const t = a.search.trim().replace(/[%,()*]/g, " ").slice(0, 80);
      q = q.or(`name.ilike.%${t}%,explanation.ilike.%${t}%`);
    }
    const { data, error } = await q.order("created_at", { ascending: false }).limit(lim(a.limit, 100, 500));
    if (error) throw new Error(error.message);
    return { count: data.length, strategies: data };
  }
  throw new Error(`unknown tool: ${name}`);
}

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function handle(db: Db, pub: Db, m: Msg) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id ?? null, error: { code, message } });
  if (m.id === undefined) return null; // notification: nothing to answer
  switch (m.method) {
    case "initialize": {
      const asked = typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : PROTOCOL;
      return ok({ protocolVersion: asked, capabilities: { tools: {} }, serverInfo: { name: "tradingbotwebsite", version: "1.0.0" },
        instructions: "Read-only data of the trading website: M1 candles, Pine script trades (Golden Bounce / Break / Rebound / Reclaim) and MT5 EA trades, Alexior Research strategies (name, YouTube link, explanation). Times are UTC." });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const name = typeof m.params?.name === "string" ? m.params.name : "";
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const out = await callTool(db, pub, name, args);
        return ok({ content: [{ type: "text", text: JSON.stringify(out) }] });
      } catch (e) {
        return ok({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    default:
      return err(-32601, `method not found: ${m.method}`);
  }
}

export async function POST(request: Request) {
  const token = process.env.MCP_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "MCP_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 503 });
  if (!authorized(request, token)) return Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });

  let body: Msg | Msg[];
  try { body = JSON.parse(await request.text()); } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, { status: 400 });
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const pubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const pub = pubKey ? createClient(url, pubKey, { auth: { persistSession: false } }) : db;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(db, pub, m)))).filter(Boolean);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(db, pub, body);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}

// stateless server: no event stream, no sessions
export async function GET() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
export async function DELETE() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
