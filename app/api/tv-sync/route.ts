import { syncTv } from "./sync";

// Webhook bridge -> tv_trades: the work is in sync.ts (also run every minute by /api/m1-feed).
export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const sync = () => syncTv();
export const GET = sync;
export const POST = sync;
