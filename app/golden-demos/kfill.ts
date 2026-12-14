// Server only (service role): the Part K readings of the script rows after kmove.json (11 Dec 22:00 UTC), read from the site's
// own 1-minute candles (m1_candles) and kept in k_readings, so the clear-15-minute-trend skip and the lot rules work on new rows.
// Called at the end of /api/tv-sync. A row that cannot be read yet (no candles, not enough history) is stored with v = '' and
// tried again after an hour.
import KMOVE from "./kmove.json";
import { kEntry, kPlay, kReader, type M1 } from "./kread";

const KM = (KMOVE as unknown as { to: number; v: Record<string, unknown> });
const WARM = 35 * 86400;   // 1-minute history loaded before the first row (the reading needs 30 days)
const RETRY = 3600 * 1000; // a row not readable yet is tried again after an hour
const kKey = (key: string) => key.replace("XAUUSD|", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pages<T>(q: (from: number) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

// the Golden rows after kmove.json that have no reading in it
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function newRows(db: any) {
  const since = new Date(KM.to * 1000).toISOString();
  type R = { key: string; side: string; opened_at: string | null; closed_at: string };
  const rows = (await pages<R>((f) => db.from("tv_trades").select("key, side, opened_at, closed_at")
    .or("key.like.BGXI|XAUUSD|%,key.like.GBRK|XAUUSD|%,key.like.GRB|XAUUSD|%,key.like.GRC|XAUUSD|%")
    .gte("closed_at", since).order("closed_at").range(f, f + 999))).filter((r) => !(kKey(r.key) in KM.v));
  return rows.map((r) => ({ k: kKey(r.key), tm: kEntry(r), play: kPlay(r.key), dr: String(r.side).toLowerCase() === "buy" ? 1 : -1 }))
    .filter((x) => x.tm !== null && x.play >= 0 && x.tm >= KM.to) as { k: string; tm: number; play: number; dr: number }[];
}

// the XAUUSD 1-minute candles from 35 days before `first` to now, in 12-hour pieces read side by side
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function candles(db: any, first: number): Promise<M1[]> {
  const from = first - WARM, to = Math.floor(Date.now() / 1000) + 60, step = 12 * 3600;
  const spans: [number, number][] = []; for (let a = from; a < to; a += step) spans.push([a, Math.min(a + step, to)]);
  const parts: M1[][] = new Array(spans.length);
  for (let i = 0; i < spans.length; i += 8) {
    await Promise.all(spans.slice(i, i + 8).map(async ([a, b], j) => {
      const { data, error } = await db.from("m1_candles").select("t, o, h, l, c").eq("symbol", "XAUUSD")
        .gte("t", new Date(a * 1000).toISOString()).lt("t", new Date(b * 1000).toISOString()).order("t").limit(1000);
      if (error) throw new Error(error.message);
      parts[i + j] = ((data ?? []) as { t: string; o: number; h: number; l: number; c: number }[])
        .map((x) => ({ t: Math.floor(Date.parse(x.t) / 1000), o: Number(x.o), h: Number(x.h), l: Number(x.l), c: Number(x.c) }));
    }));
  }
  return parts.flat();
}

// the readings worked out now, nothing stored (for /api/k-readings): key (without "XAUUSD|") -> reading, only rows that can be read
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function computeK(db: any) {
  const todo = await newRows(db);
  const v: Record<string, (number | string)[]> = {};
  if (!todo.length) return { v, rows: 0 };
  const read = kReader(await candles(db, Math.min(...todo.map((x) => x.tm))));
  for (const x of todo) { const r = read(x.tm, x.dr, x.play); if (r) v[x.k] = r; }
  return { v, rows: todo.length };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fillK(db: any) {
  const all = await newRows(db);
  if (!all.length) return { read: 0, waiting: 0 };
  const have = new Map((await pages<{ key: string; v: string; computed_at: string }>((f) => db.from("k_readings")
    .select("key, v, computed_at").gte("computed_at", "2000-01-01").order("key").range(f, f + 999))).map((x) => [x.key, x]));
  const now = Date.now();
  const todo = all.filter((x) => { const h = have.get(x.k); return !h || (h.v === "" && now - Date.parse(h.computed_at) > RETRY); });
  if (!todo.length) return { read: 0, waiting: 0 };
  const read = kReader(await candles(db, Math.min(...todo.map((x) => x.tm))));
  const out = todo.map((x) => { const v = read(x.tm, x.dr, x.play); return { key: x.k, v: v ? JSON.stringify(v) : "", entry: new Date(x.tm * 1000).toISOString(), computed_at: new Date(now).toISOString() }; });
  for (let i = 0; i < out.length; i += 500) {
    const { error } = await db.from("k_readings").upsert(out.slice(i, i + 500), { onConflict: "key" });
    if (error) throw new Error(error.message);
  }
  return { read: out.filter((x) => x.v).length, waiting: out.filter((x) => !x.v).length };
}
