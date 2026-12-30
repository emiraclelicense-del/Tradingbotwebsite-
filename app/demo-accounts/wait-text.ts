// What a demo account is told about its waiting orders (served by /api/demo-feed, format there), from the list of scripts/demo-feed.ts "wait".
export const WAIT_OLD = 120, HOLD_OLD = 900;   // seconds: orders only from a list this young; trades filled at its levels are held this long
const NEXT = 90000;                            // a hold of this answer: longer than the feed's next round (at most 75 s)
export function waitText(L: string[], from: string, head: string, now: number): string {
  const h = L[0].split("|"), age = Math.round((now - Number(h[1])) / 1000);
  if (h[0] !== "WH" || h[3] !== from || L.at(-1) !== "WE|end" || !(age <= HOLD_OLD)) return "";
  // does the trades text already know every row the list knew?
  const b = head.split("|"), after = Number(b[2]) >= Number(h[1]) && !(Date.parse(b[3]) < Date.parse(h[4] ?? "")), old = age > WAIT_OLD;
  const hold = (l: string) => `D|${l.split("|")[1]}|${now + NEXT}`;
  const out = L.slice(1, -1).map((l) => (l.startsWith("W|") ? (old ? hold(l) : l) : l.startsWith("N|") ? (after ? l : hold(l)) : l));
  return `WH|${age}|${h[2]}\n${out.map((l) => `${l}\n`).join("")}`;
}
