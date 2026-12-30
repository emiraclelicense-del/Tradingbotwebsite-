// 30 Dec (team note, points 2, 3 and 5): the short board of a product with its figures.
// GET  ?p=grid|harvest|signals            the cards, their parts, the list "Switched off", the rows today / since 26 October and the years before
//      ?p=...&k=c:releases or p:sw         the days and trades behind one card or part
// POST the text of a newer past_years_switches.csv (a login of switch-users.txt): ?check=1 only looks at it, without it the file takes the old one's place
import { PRODUCTS3 } from "../../switch-cards/short";
import { boardOut, mayChange, statDetail, storePast } from "../../switch-cards/server";
import { readPast } from "../../switch-cards/stat-file";
import type { SwProduct } from "../../golden-demos/switch-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const u = new URL(request.url), p = u.searchParams.get("p") as SwProduct, k = u.searchParams.get("k");
  if (!PRODUCTS3.includes(p)) return Response.json({ error: "p = grid, harvest or signals" }, { status: 400, headers: H });
  if (k) { const d = statDetail(p, k); return d ? Response.json(d, { headers: H }) : Response.json({ error: "not worked out yet" }, { status: 404, headers: H }); }
  return Response.json({ ...boardOut(p), may: !!mayChange(request) }, { headers: H });
}
export async function POST(request: Request) {
  if (!mayChange(request)) return Response.json({ error: "This login can not change it." }, { status: 401, headers: H });
  const text = await request.text(); if (text.length > 2_000_000) return Response.json({ error: "the file is too large" }, { status: 400, headers: H });
  const r = readPast(text); if ("error" in r) return Response.json({ error: `The file can not be used: ${r.error}.` }, { status: 400, headers: H });
  const years = new Set(Object.values(r.past).flat().map((y) => y.year)), out = { rows: r.rows, keys: Object.keys(r.past).length, years: years.size };
  if (new URL(request.url).searchParams.get("check") !== "1") try { storePast(text); } catch { return Response.json({ error: "the file could not be stored" }, { status: 500, headers: H }); }
  return Response.json({ ok: true, ...out }, { headers: H });
}
