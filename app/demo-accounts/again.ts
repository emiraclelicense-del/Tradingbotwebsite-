// 31 Dec: a second position of the same trade in the demo account (GoldenFollow_EA). The EA's record of a position (trade_entries.demo_info, format in
// follow.ts) has one key a trade and part; a record whose entry is after the close of the one stored belongs to a new position.
// Back: the stored record as part X (only its result counts for the trade, as the lots closed for the lot), and its exit time; null = the same position.
export function againOf(result: string | null, stored: string | null | undefined, sent: string | null): { info: string; out: number } | null {
  const a = (stored ?? "").split("|"), b = (sent ?? "").split("|");
  if (result === "open" || a[0] !== "GF" || b[0] !== "GF" || a.length < 14 || b.length < 14) return null;
  if (a[1] !== b[1] || a[2] !== b[2] || a[3] !== b[3] || a[3][0] === "X") return null;
  const in0 = Number(a[6]), out = Number(a[8]), in1 = Number(b[6]);
  // the times come with the clock difference of the moment (up to a second or two apart for one and the same position)
  if (!(in0 > 0 && out > 0 && in1 > 0) || in1 < out - 2000 || in1 < in0 + 3000) return null;
  return { info: [...a.slice(0, 3), `X${a[3]}`, ...a.slice(4)].join("|"), out };
}
