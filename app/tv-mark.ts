// 28 Dec (a new trade was in the demo account up to a minute before the page showed it): the last mark of the Golden rows
// (/api/tv-sync "sig") of this server process, with the time it changed. On the own server the demo feed's loop syncs every few
// seconds, so an open page can ask for this mark often (/api/tv-mark, no work) in place of a whole sync once a minute.
type Mark = { sig: string; since: number; at: number; t0: number };
const g = globalThis as { __tvMark?: Mark };

/** after a sync that began at t0: its mark (a slower, older sync never puts an old mark back) */
export function noteTvMark(sig: string, t0: number) {
  const m = g.__tvMark, now = Date.now();
  if (m && t0 < m.t0) return;
  g.__tvMark = { sig, since: m && m.sig === sig ? m.since : now, at: now, t0 };
}

/** the last mark, when a sync confirmed it in the last maxAgeMs (else null: nobody syncs this server often) */
export function tvMark(maxAgeMs = 90_000): { sig: string; since: number } | null {
  const m = g.__tvMark;
  return m && Date.now() - m.at <= maxAgeMs ? { sig: m.sig, since: m.since } : null;
}
