// 30 Dec (team note, point 2): D2, the rebuilt rows, stands on the data page and no longer among the switches. The 14 M1 Bounce zones
// of 9-13 Nov the script lost to the same-candle bug (fixed 16 Nov), as rebuilt on the 1-minute candles (golden-demos/d2-rows.json).
// OFF: the pages, the totals and the demo accounts do not count them.
import D2_ROWS from "../golden-demos/d2-rows.json";

type D2 = { row: { opened_at: string; side: string; entry: string; stop_loss: string; pot: string; reason: string | null; result: string }; v: string };
const pkt = (iso: string) => new Date(Date.parse(iso) + 5 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
const usd = (s: string | undefined) => { const n = Number(s); return s && Number.isFinite(n) ? `${n < 0 ? "-" : "+"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"; };

export default function RebuiltRows() {
  const L = [...(D2_ROWS as unknown as D2[])].sort((a, b) => b.row.opened_at.localeCompare(a.row.opened_at));
  return <section className="table-card" aria-label="Rebuilt rows">
    <details><summary><b>D2 · rebuilt rows: OFF</b> · {L.length} M1 Bounce zones of 9 to 13 November 2026 · click to open</summary>
      <p className="subhead">The script lost these zones because they were touched and left in the same minute (fixed on 16 November). They are rebuilt on the 1-minute candles with the script&apos;s own rules. They are not counted in any total and no demo account trades them. Results at 1 lot, before cost.</p>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Entry (PKT)</th><th>Side</th><th>Entry price</th><th>Stop</th><th>Gate</th><th>Strike</th><th>Split</th><th>Run</th><th>Guard</th></tr></thead>
        <tbody>{L.map(({ row, v }) => { const p = v.split("|"); return <tr key={row.opened_at + row.side}><td>{pkt(row.opened_at)}</td><td>{row.side}</td><td>{row.entry.split(",")[0]}</td><td>{row.stop_loss}</td><td>{row.result === "blocked" ? row.reason ?? "SKIP" : `taken (${row.pot})`}</td>
          <td>{usd(p[2])}</td><td>{usd(p[3])}</td><td>{usd(p[4])}</td><td>{usd(p[6])}</td></tr>; })}</tbody></table></div>
    </details>
  </section>;
}
