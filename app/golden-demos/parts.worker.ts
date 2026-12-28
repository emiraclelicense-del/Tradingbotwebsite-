// 28 Dec note: the page without parts 1 and 2 (parts-paper.ts), worked out off the page's main thread, one line after the other
import { addKm, dropRowCache, type GoldenData, type GoldenFilters } from "./engine";
import { partsKeys, partsRow, type PartsRow } from "./parts-paper";

export type PartsMsg = { id: string; data: GoldenData; f: GoldenFilters };
export type PartsOut = { id: string; keys: PartsRow["k"][]; row?: PartsRow; err?: string };
const ctx = self as unknown as { postMessage(m: PartsOut): void; onmessage: ((e: MessageEvent<PartsMsg>) => void) | null };
ctx.onmessage = (e) => {
  const { id, data, f } = e.data; let keys: PartsRow["k"][] = [];
  try {
    addKm(data.km, data.seen); keys = partsKeys(data, f); ctx.postMessage({ id, keys });
    for (const k of keys) { ctx.postMessage({ id, keys, row: partsRow(data, f, k) }); dropRowCache(data); }
  } catch (x) { ctx.postMessage({ id, keys, err: String((x as Error)?.message ?? x).slice(0, 300) }); }
};
