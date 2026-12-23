// the stop of a row as the Open now card's "Risk at stops" uses it (risk-line.ts, the account cards' 7% limit): the emergency
// stop of the two-close stop where it is on, else the row's emergency stop, else the Rebound / Reclaim M5-close stop at entry
// -/+ $10, else the row stop
import { num, type Row } from "./engine";

const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };
export function stopOf(r: Row): number | null {
  const e = num(r.entry); if (e == null) return null;
  const dir = r.side.toLowerCase() === "buy" ? 1 : -1;
  const m5 = /M5 close/.test(r.stop) || r.exit === "M5 close 100p stop" || r.exitSub.includes("Stop: 100p on M5 close (M1-M6)");
  if (r.rtc?.on) return e - dir * r.rtc.ed;
  if (r.es != null) return e - dir * r.es;
  if ((r.play === 2 || r.play === 3) && m5) return e - dir * 10;
  return leadNum(r.stop);
}
