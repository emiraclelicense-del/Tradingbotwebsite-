"use client";
// 2 Jan 2027 (team note, files 3 and 5): what the cards of the $100,000 account did on the Golden Grid page, all three from one reading of its Ladder line:
// the four lot cards with their guard, One more day for strong trades, the Room rule
import { useMemo } from "react";
import { acctLine, GRID_SPEC } from "./acct-lines";
import type { GoldenData } from "./engine";
import LotList from "../golden-harvest/lot-list";
import OneMoreDayCard from "./one-more-day-card";
import RoomCard from "./room-card";
import type { PTrade } from "./planner";

export default function GridAcctCards({ trades, data, on, label }: { trades: PTrade[]; data: GoldenData; on: { r24?: boolean; bo3?: boolean; m4l?: boolean; gx?: boolean; omd?: boolean; room?: boolean; bsz?: boolean }; label: string }) {
  const L = useMemo(() => (trades.length ? acctLine(trades, GRID_SPEC, "ladder", data.four) : null), [trades, data.four]), line = "the Ladder line of the $100,000 account card";
  return <>
    <RoomCard L={L} acct="grid" on={!!on.room} sized={!!on.bsz} label={label} />
    <OneMoreDayCard T={L?.T ?? []} d1={data.d1} on={!!on.omd} label={label} line={line} grid />
    <LotList T={L?.T ?? []} on={on} label={label} line={line} grid />
  </>;
}
