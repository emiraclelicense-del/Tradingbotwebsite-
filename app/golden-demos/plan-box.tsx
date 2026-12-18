"use client";
// Kaiser 17 Dec: "Plan your account" on the Golden Grid page, under the period buttons. Three strategies (Golden Gate = this page's
// Golden Grid trades at the lots used, Golden Signals = a list at 1 lot a signal, Golden Harvest = its own lot plan); the size m is
// worked out on the worst figures of the whole record since 26 Oct, the period buttons only change the results shown.
import { useMemo, useState } from "react";
import type { GoldenData, Row } from "./engine";
import { BASIS_LABEL, PLAN, harvestTrades, planStats, ptOf, sizeTrades, type Basis, type Comp, type PTrade } from "./planner";
import { planSources } from "../golden-signals/report";
import { tradingDayStart } from "../trading-day";

type Strat = "gate" | "signals" | "harvest";
type SizeBy = "lot" | "risk" | "day";
type G = { recRows: () => Row[]; lotOf: (r: Row) => number; from: number; to: number };
const S_LABEL: Record<Strat, string> = { gate: "Golden Gate", signals: "Golden Signals", harvest: "Golden Harvest" };

const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const pct = (v: number, base: number) => (base > 0 ? `${((v / base) * 100).toFixed(1)}%` : "—");
const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
const r100 = (v: number) => Math.round(v / 100) * 100;
const when = (iso: string) => (iso ? `${iso.slice(8, 10)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1]} ${iso.slice(11, 16)} UTC` : "");

function Seg<T extends string>({ value, set, opts, small }: { value: T; set: (v: T) => void; opts: [T, string][]; small?: boolean }) {
  return <div className={`gm-seg${small ? " gm-seg-s" : ""}`} role="group">{opts.map(([v, l]) => <button key={v} type="button" className={value === v ? "active" : ""} aria-pressed={value === v} onClick={() => set(v)}>{l}</button>)}</div>;
}

// only = one strategy, no strategy buttons (the Golden Harvest page); rec = that page's own record trades (its lot switches)
export default function PlanBox({ g, data, loading, only, rec: recIn }: { g?: G; data: GoldenData; loading: boolean; only?: Strat; rec?: PTrade[] }) {
  const [open, setOpen] = useState(false);
  const [strat, setStrat] = useState<Strat>(only ?? "gate");
  const [list, setList] = useState<"Top" | "Core" | "Wide">("Wide");
  const [account, setAccount] = useState(100000);
  const [by, setBy] = useState<SizeBy>("risk");
  const [lotIn, setLotIn] = useState(0.5);
  const [ddPct, setDdPct] = useState(10);
  const [dayLoss, setDayLoss] = useState(2000);
  const [basis, setBasis] = useState<Basis>("peak");
  const [comp, setComp] = useState<Comp>("none");
  const [capX, setCapX] = useState(PLAN.capX);
  const harvest = strat === "harvest";

  // Signals and Harvest need the signal lists (built from every row); only when the box is open on one of them
  const src = useMemo(() => (open && !loading && strat !== "gate" && !recIn ? planSources(data) : null), [open, loading, strat, data, recIn]);
  // the whole record since 26 Oct, the strategy's own lots (m = 1)
  const rec: PTrade[] = useMemo(() => {
    if (!open || loading) return [];
    if (recIn) return recIn;
    const gate = () => (g ? g.recRows() : []).filter((r) => r.rl?.inR);
    if (strat === "gate") return !g ? [] : gate().map((r) => ptOf(r, g!.lotOf(r))).filter((t): t is PTrade => !!t);
    if (!src) return [];
    const from = Math.floor(tradingDayStart(PLAN.from) / 60000);
    if (strat === "signals") return src.list(list).map(({ s, r }) => ptOf(r, 1, s.mapNet)).filter((t): t is PTrade => !!t && t.s0 >= from);
    return harvestTrades(gate(), src.wide, src.tests).filter((t) => t.s0 >= from);
  }, [open, loading, strat, list, src, g, recIn]);
  const recSt = useMemo(() => (rec.length ? planStats(sizeTrades(rec, 1, account, "none", harvest), data.four, account) : null), [rec, account, harvest, data.four]);
  const per = useMemo(() => { const a = (g?.from ?? 0) / 60000, z = (g?.to ?? Infinity) / 60000; return rec.filter((t) => t.s0 >= a && t.s0 < z); }, [rec, g?.from, g?.to]);
  const perAvg = useMemo(() => (per.length ? per.reduce((a, t) => a + t.lot, 0) / per.length : 0), [per]);

  const recDD = recSt ? Math.abs(recSt.eq[basis].usd) : 0, recWD = recSt?.worstDay ? Math.abs(recSt.worstDay.usd) : 0, recAvg = recSt?.avgLot ?? 0;
  const mMin = harvest ? 1 : recAvg > 0 ? PLAN.minLot / recAvg : 0;
  const mRaw = by === "lot" ? (perAvg > 0 ? lotIn / perAvg : 0) : by === "risk" ? (recDD > 0 ? (account * ddPct) / 100 / recDD : 0) : recWD > 0 ? dayLoss / recWD : 0;
  const under = mRaw < mMin - 1e-9, m = under ? mMin : mRaw, tooSmallAcct = account < PLAN.minAccount;
  const recAcct = (x: number) => Math.max(PLAN.minAccount, r100((recDD * mMin) / (x / 100)));
  const res = useMemo(() => (!open || tooSmallAcct || !per.length || !(m > 0) ? null : planStats(sizeTrades(per, m, account, comp, harvest, capX), data.four, account)), [open, tooSmallAcct, per, m, account, comp, harvest, capX, data.four]);
  const rows = useMemo(() => (!open || tooSmallAcct || !per.length || !recDD ? [] : PLAN.pcts.map((x) => { const mx = (account * x) / 100 / recDD;
    if (mx < mMin - 1e-9) return { x, R: recAcct(x), m: mx, st: null };
    return { x, R: recAcct(x), m: mx, st: planStats(sizeTrades(per, mx, account, "none", harvest), data.four, account) }; })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, tooSmallAcct, per, recDD, account, mMin, harvest, data.four]);

  const pctOf = (usd: number, hi: number) => pct(usd, comp === "none" ? account : account + hi);
  const est = recSt && !recSt.eq.priced;
  const num = (v: number, set: (n: number) => void, step: number, min = 0) => <input type="number" inputMode="decimal" min={min} step={step} value={Number.isFinite(v) ? v : ""} onChange={(e) => set(Number(e.target.value))} />;

  return <details className="table-card gm-plan" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
    <summary><h2>Plan your account</h2><span className="tv-title-right">size an account on {only === "signals" ? "Golden Signals (Top / Core / Wide)" : only === "harvest" ? "Golden Harvest" : "Golden Gate, Golden Signals or Golden Harvest"} · the size is worked out on the whole record since 26 Oct</span></summary>
    {open && <div className="gm-plan-body">
      {!only && <Seg value={strat} set={setStrat} opts={[["gate", "Golden Gate"], ["signals", "Golden Signals"], ["harvest", "Golden Harvest"]]} />}
      {strat === "signals" && <Seg small value={list} set={setList} opts={[["Top", "Top"], ["Core", "Core"], ["Wide", "Wide"]]} />}
      <p className="gm-plan-what">{strat === "gate" ? "This page's Golden Grid trades (the switches as set above), Golden Map exit, at the lots used, after the $17 cost."
        : strat === "signals" ? `The ${list} list of Golden Signals, 1 lot a signal, Golden Map exit, after the $17 cost.`
        : "Golden Harvest's own lot plan: every Golden Grid trade at 0.05 (a Reclaim x min(3, 5.42 / stop distance)); a signal once at its signal lot (Top 0.5 / Core 0.2 / Wide 0.1), a test trade 0.1; no trade twice; lots rounded down to 0.01 and cut to 3% of the balance at the stop. Golden Map exit, after the $17 cost."}</p>

      <div className="gm-plan-in">
        <label>Account size ($) {num(account, setAccount, 1000, 0)}</label>
        <div><span className="gm-plan-l">Size by</span><Seg value={by} set={setBy} opts={[["lot", "Lot size"], ["risk", "Account + risk"], ["day", "$ per day"]]} /></div>
        {by === "lot" && <label>Lot a trade (average) {num(lotIn, setLotIn, 0.01)}</label>}
        {by === "risk" && <label>Max drawdown (%) {num(ddPct, setDdPct, 1)}</label>}
        {by === "day" && <label>Max loss in a day ($) {num(dayLoss, setDayLoss, 100)}</label>}
        <div><span className="gm-plan-l">Size on</span><Seg value={basis} set={setBasis} opts={[["peak", "Equity peak to low"], ["below", "Below best balance"], ["closed", "Closed"]]} /></div>
        <div><span className="gm-plan-l">Compounding</span><Seg small value={comp} set={setComp} opts={[["none", "None"], ["daily", "Daily"], ["weekly", "Weekly"]]} />
          {comp !== "none" && <label className="gm-plan-cap">Lot cap (x the starting lot) {num(capX, setCapX, 0.5, 1)}</label>}</div>
      </div>
      <p className="gm-plan-min">Minimum: Account {usd0(PLAN.minAccount)} · {harvest ? `base lot ${PLAN.harvestBase.toFixed(2)}` : `lot a trade ${PLAN.minLot.toFixed(2)}`}</p>

      {loading || (strat !== "gate" && !src && !recIn) ? <p className="gm-plan-what">Loading…</p> : !recSt ? <p className="gm-plan-what">No closed trades in the record.</p> : tooSmallAcct ? <p className="gm-plan-red">Below the minimum: the account needs at least {usd0(PLAN.minAccount)}.</p> : <>
        {by === "risk" && <p className="gm-plan-rec">Recommended account for {ddPct}%: <b>{usd0(recAcct(ddPct || 1))} or more</b></p>}
        {under && <p className="gm-plan-red">Your limit is below the minimum lot, so the result is shown at the minimum: drawdown {usd0(-recDD * mMin)} ({pct(recDD * mMin, account)} of the account). {by === "risk" ? `For your limit, use ${usd0(recAcct(ddPct || 1))} or more.` : by === "day" ? `For the minimum, allow ${usd0(recWD * mMin)} or more a day.` : `The minimum is ${(harvest ? PLAN.harvestBase : PLAN.minLot).toFixed(2)} lot a trade.`}</p>}
        <p className="gm-plan-size">Your size: <b>{m.toFixed(3)} x</b> {strat === "gate" ? "the lots used" : strat === "signals" ? "1 lot a signal" : "the Harvest lot plan"}
          <span> · sized on {BASIS_LABEL[basis].toLowerCase()} {usd0(-recDD)}{by === "day" ? ` (worst day ${usd0(-recWD)})` : ""} of the whole record since 26 Oct{est ? " (estimate)" : ""}</span></p>
        {!per.length ? <p className="gm-plan-what">No closed trades in this period.</p> : res && <>
          <div className="gm-plan-hero"><span>{comp === "none" ? "Profit after cost" : `Profit, compounded ${comp}`}</span><strong className={cls(res.profit)}>{usd0(res.profit)}</strong>
            <span className={cls(res.profit)}>{pct(res.profit, account)} of the account{comp !== "none" ? ` · ends at ${usd0(res.end)}` : ""}{res.capped ? ` · capped (${res.capped} trades at the lot cap)` : ""}</span></div>
          <div className="gm-plan-boxes">
            <article><h3>Risk</h3><dl>
              {(["peak", "below", "closed"] as Basis[]).map((b) => { const x = res.eq[b]; return <div key={b} className={b === basis ? "gm-plan-on" : ""}><dt>{BASIS_LABEL[b]}{b === basis ? " (sizes)" : ""}</dt><dd className={x.usd < 0 ? "negative" : ""}>{x.usd < 0 ? `${usd0(x.usd)} (${pctOf(x.usd, x.hi)})` : "none"}</dd></div>; })}
              <div><dt>Worst day</dt><dd className={res.worstDay ? "negative" : ""}>{res.worstDay ? `${usd0(res.worstDay.usd)} (${pct(res.worstDay.usd, comp === "none" ? account : res.worstDayBal)})` : "none"}</dd></div>
              <div><dt>Losing days</dt><dd>{res.losingDays} of {res.days}</dd></div>
              <div><dt>Profit ÷ drawdown</dt><dd>{res.eq[basis].usd < 0 ? (res.profit / -res.eq[basis].usd).toFixed(1) : "—"}</dd></div>
            </dl>{res.eq.peak.usd < 0 && <small className="gm-sub">Equity peak to low: {when(res.eq.peak.from)} → {when(res.eq.peak.t)} · inside the minute {usd0(res.eq.peakIn.usd)}</small>}</article>
            <article><h3>Volume</h3><dl>
              <div><dt>Lots traded</dt><dd>{res.lots.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}</dd></div>
              <div><dt>Spread + fees</dt><dd>{usd0(res.fees)}</dd></div>
              <div><dt>Trades</dt><dd>{res.n.toLocaleString("en-US")}</dd></div>
              <div><dt>Lot a trade</dt><dd>{res.avgLot.toFixed(2)}</dd></div>
              <div><dt>Most lots open at once</dt><dd>{res.eq.mostLots.toFixed(2)}</dd></div>
            </dl><small className="gm-sub">Spread + fees = lots x $17 (round trip), already inside the profit. Most lots open sets the margin the account needs.{harvest && (res.cut || res.skipped) ? ` 3% cut: ${res.cut} trades smaller, ${res.skipped} not placed (under 0.01 lot).` : ""}</small></article>
          </div>
          <h3 className="gm-plan-t">Compare sizes · account {usd0(account)}</h3>
          <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Max drawdown</th><th>Min account</th><th>Lot share</th><th>Profit</th><th>Profit %</th><th>Worst day</th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x.x}><td><b>{x.x}%</b></td><td>{usd0(x.R)}</td>{x.st ? <><td>{x.m.toFixed(3)} x</td><td className={cls(x.st.profit)}>{usd0(x.st.profit)}</td><td className={cls(x.st.profit)}>{pct(x.st.profit, account)}</td><td className={x.st.worstDay ? "negative" : ""}>{x.st.worstDay ? usd0(x.st.worstDay.usd) : "none"}</td></>
              : <><td className="negative">too small</td><td>—</td><td>—</td><td>—</td></>}</tr>)}</tbody></table></div>
          <p className="gm-plan-note">Past weeks only; the next drawdown can be deeper. The size is worked out on the worst figures of the whole record since 26 Oct (worst drawdown grows as the record grows); the period buttons change only the results shown. Open trades are marked at every 1-minute close (and at the worst price inside the minute), the part out at the first target at its minute.</p>
        </>}
      </>}
    </div>}
  </details>;
}
