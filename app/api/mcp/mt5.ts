// Read-only view of the MT5 terminal on the VPS, through the MT5 MCP server that runs there (metatrader-mcp-server,
// SSE on 127.0.0.1:9000, started by hand in the RDP session). The site is an MCP client of that server and calls ONLY
// the read tools named in READ below; order, modify, close and cancel tools are never called from here.

const READ = {
  account: "get_account_info",
  positions: "get_all_positions",
  pending: "get_all_pending_orders",
  deals: "get_deals",
  orders: "get_orders",
  price: "get_symbol_price",
  candles: "get_candles_latest",
  symbols: "get_symbols",
} as const;
type What = keyof typeof READ;
export const MT5_WHAT = Object.keys(READ) as What[];

export const MT5_TOOL = {
  name: "mt5_account",
  description:
    "Read-only view of the MT5 account that the VPS MT5 server is attached to (live from the terminal, nothing stored). what = account (balance, equity, profit, margin, free margin, leverage, currency), positions (open positions), pending (pending orders), deals (closed deals history, from / to dates, symbol), orders (orders history), price (last bid / ask of a symbol), candles (latest candles of a symbol, timeframe M1 M5 M15 M30 H1 H4 D1 ..., count), symbols (symbols matching a group pattern, e.g. *XAU*). It can not place, change, close or cancel anything. Times are as the terminal gives them (broker server time). If the MT5 server is not running on the VPS the answer says so.",
  inputSchema: {
    type: "object",
    properties: {
      what: { type: "string", enum: MT5_WHAT, description: "account (default), positions, pending, deals, orders, price, candles or symbols" },
      symbol: { type: "string", description: "Symbol, e.g. XAUUSDp (price and candles need it; optional filter for deals / orders)" },
      from: { type: "string", description: "deals / orders from this date, YYYY-MM-DD" },
      to: { type: "string", description: "deals / orders to this date, YYYY-MM-DD" },
      timeframe: { type: "string", description: "candles: M1, M5, M15, M30, H1, H4, D1, W1, MN1 (default M1)" },
      count: { type: "number", description: "candles: how many, default 100, max 1000" },
      group: { type: "string", description: "symbols: pattern, e.g. *XAU* (default *)" },
      rows: { type: "number", description: "deals / orders / positions / pending: how many rows, newest first (default 200, max 2000); the count covers all" },
    },
  },
};

type Ev = { event: string; data: string };
type Rpc = { id?: number; result?: { content?: { type: string; text?: string }[]; isError?: boolean }; error?: { message?: string } };

// one MCP session over SSE: endpoint event -> initialize -> initialized -> one tools/call; then the stream is closed
async function callRead(tool: string, args: Record<string, unknown>, ms = 45_000): Promise<string> {
  const base = process.env.MT5_MCP_URL || "http://127.0.0.1:9000/sse";
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    let res: Response;
    try {
      res = await fetch(base, { headers: { Accept: "text/event-stream" }, signal: ac.signal, cache: "no-store" });
    } catch {
      throw new Error("the MT5 server on the VPS is not running (start C:\\mt5mcp\\run_attached.py in the RDP window), or it did not answer");
    }
    if (!res.ok || !res.body) throw new Error(`the MT5 server answered HTTP ${res.status}`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    const nextEv = async (): Promise<Ev> => {
      for (;;) {
        const m = /\r?\n\r?\n/.exec(buf);
        if (m) {
          const raw = buf.slice(0, m.index); buf = buf.slice(m.index + m[0].length);
          const ev: Ev = { event: "message", data: "" };
          for (const line of raw.split(/\r?\n/)) {
            if (line.startsWith("event:")) ev.event = line.slice(6).trim();
            else if (line.startsWith("data:")) ev.data += (ev.data ? "\n" : "") + line.slice(5).trimStart();
          }
          if (ev.data || ev.event !== "message") return ev;
          continue;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error("the MT5 server closed the connection (is the terminal logged in?)");
        buf += dec.decode(value, { stream: true });
      }
    };
    let ev = await nextEv();
    while (ev.event !== "endpoint") ev = await nextEv();
    const post = new URL(ev.data, base).toString();
    const send = async (msg: Record<string, unknown>) => {
      const r = await fetch(post, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", ...msg }), signal: ac.signal });
      await r.text();
    };
    const answer = async (id: number): Promise<Rpc> => {
      for (;;) {
        const e = await nextEv();
        if (e.event !== "message") continue;
        let m: Rpc;
        try { m = JSON.parse(e.data) as Rpc; } catch { continue; }
        if (m.id === id) return m;
      }
    };
    await send({ id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "alexior-site", version: "1" } } });
    await answer(1);
    await send({ method: "notifications/initialized" });
    await send({ id: 2, method: "tools/call", params: { name: tool, arguments: args } });
    const r = await answer(2);
    if (r.error) throw new Error(`MT5 server: ${r.error.message ?? "error"}`);
    const text = (r.result?.content ?? []).map((c) => c.text ?? "").join("\n");
    if (r.result?.isError) throw new Error(`MT5 server: ${text.slice(0, 500)}`);
    return text;
  } catch (e) {
    if (ac.signal.aborted) throw new Error(`the MT5 server did not answer within ${Math.round(ms / 1000)} s`);
    throw e;
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
}

// CSV of the MT5 server (pandas: the first column may be the unnamed index) -> rows of objects
function csvRows(text: string): Record<string, string | number>[] {
  const lines: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; if (row.some((c) => c !== "")) lines.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some((c) => c !== "")) lines.push(row);
  if (!lines.length) return [];
  const head = lines[0], skip = head[0] === "" ? 1 : 0;
  return lines.slice(1).map((l) => {
    const o: Record<string, string | number> = {};
    for (let j = skip; j < head.length; j++) {
      const v = l[j] ?? "", n = Number(v);
      o[head[j]] = v !== "" && Number.isFinite(n) && /^-?[0-9.]+(e-?[0-9]+)?$/i.test(v) ? n : v;
    }
    return o;
  });
}
const jsonOr = (t: string): unknown => { try { return JSON.parse(t); } catch { return t; } };
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v.trim()) ? v.trim().slice(0, 10) : null);
const num = (v: unknown, def: number, max: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : def; };
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function mt5Read(a: Record<string, unknown>) {
  const what = (typeof a.what === "string" ? a.what.trim().toLowerCase() : "account") || "account";
  if (!(what in READ)) throw new Error(`what must be one of: ${MT5_WHAT.join(", ")}`);
  const w = what as What, tool = READ[w], sym = str(a.symbol);
  const args: Record<string, unknown> = {};
  if (w === "deals" || w === "orders") {
    const f = day(a.from), t = day(a.to);
    if (f) args.from_date = f;
    if (t) args.to_date = t;
    if (sym) args.symbol = sym;
  } else if (w === "price" || w === "candles") {
    if (!sym) throw new Error(`${w} needs a symbol, e.g. XAUUSDp`);
    args.symbol_name = sym;
    if (w === "candles") { args.timeframe = (str(a.timeframe) ?? "M1").toUpperCase(); args.count = num(a.count, 100, 1000); }
  } else if (w === "symbols") args.group = str(a.group) ?? "*";

  const text = await callRead(tool, args);
  const base = { source: "MT5 terminal on the VPS, read live", what: w, ...(Object.keys(args).length ? { asked: args } : {}) };
  if (w === "account" || w === "price") return { ...base, data: jsonOr(text) };
  if (w === "symbols") {
    const j = jsonOr(text), list = Array.isArray(j) ? j : String(text).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    return { ...base, count: list.length, symbols: list };
  }
  const rows = csvRows(text);
  if (w === "candles") return { ...base, count: rows.length, candles: rows };
  const n = num(a.rows, 200, 2000), all = rows.length;
  const newest = [...rows].reverse().slice(0, n);
  return { ...base, count: all, ...(all > n ? { note: `newest ${n} of ${all} rows` } : {}), rows: newest };
}
