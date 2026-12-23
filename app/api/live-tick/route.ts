// GET /api/live-tick (user 23 Dec: the live chart every second): the gold price now, from the OANDA practice price stream
// (XAU_USD, mid of bid and ask). The server keeps ONE stream open while a page asks (closed 2 minutes after the last ask) and
// every page reads the newest price here once a second. The token and account stay in the server's settings:
//   OANDA_TOKEN    the OANDA practice API token
//   OANDA_ACCOUNT  the OANDA practice account id (e.g. 101-004-1234567-001)
//   OANDA_STREAM   optional, default https://stream-fxpractice.oanda.com (the live accounts: https://stream-fxtrade.oanda.com)
// Answer: { px, bid, ask, t (ms of OANDA's price time), age (ms), on (stream open), err }. Nothing is stored.
export const dynamic = "force-dynamic";

type State = { px: number | null; bid: number | null; ask: number | null; t: number; err: string; on: boolean; ask0: number; failAt: number };
const S: State = ((globalThis as { __liveTick?: State }).__liveTick ??= { px: null, bid: null, ask: null, t: 0, err: "", on: false, ask0: 0, failAt: 0 });
const IDLE_MS = 120_000, RETRY_MS = 10_000;

async function run() {
  if (S.on) return;
  const tok = process.env.OANDA_TOKEN, acc = process.env.OANDA_ACCOUNT, host = process.env.OANDA_STREAM || "https://stream-fxpractice.oanda.com";
  if (!tok || !acc) { S.err = "the per-second price is not set up on the server yet (OANDA_TOKEN, OANDA_ACCOUNT)"; S.failAt = Date.now(); return; }
  S.on = true;
  const ctrl = new AbortController();
  try {
    const r = await fetch(`${host}/v3/accounts/${encodeURIComponent(acc)}/pricing/stream?instruments=XAU_USD`, { headers: { Authorization: `Bearer ${tok}` }, signal: ctrl.signal, cache: "no-store" });
    if (!r.ok || !r.body) throw new Error(`OANDA answered ${r.status}`);
    S.err = "";
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      // OANDA sends a heartbeat every 5 seconds, so this is checked at least that often
      if (Date.now() - S.ask0 > IDLE_MS) { ctrl.abort(); break; }
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let m: { type?: string; time?: string; bids?: { price: string }[]; asks?: { price: string }[] };
        try { m = JSON.parse(line); } catch { continue; }
        if (m.type !== "PRICE") continue;
        const b = Number(m.bids?.[0]?.price), a = Number(m.asks?.[0]?.price), t = Date.parse(m.time ?? "");
        if (Number.isFinite(b) && Number.isFinite(a)) { S.bid = b; S.ask = a; S.px = Math.round(((a + b) / 2) * 1000) / 1000; S.t = Number.isFinite(t) ? t : Date.now(); }
      }
    }
  } catch (e) {
    if (!ctrl.signal.aborted) { S.err = e instanceof Error ? e.message : String(e); S.failAt = Date.now(); }
  } finally {
    S.on = false;
  }
}

export async function GET() {
  const now = Date.now();
  S.ask0 = now;
  if (!S.on && now - S.failAt > RETRY_MS) void run();
  return Response.json({ px: S.px, bid: S.bid, ask: S.ask, t: S.t || null, age: S.t ? now - S.t : null, on: S.on, err: S.err || null }, { headers: { "cache-control": "no-store" } });
}
