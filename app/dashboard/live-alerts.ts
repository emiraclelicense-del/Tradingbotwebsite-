// Golden Dashboard, live chart alerts (22 Dec, item 10): each alert has its own on/off (kept in this browser), comes as a
// sound and a phone / desktop notification while the page is open, and every alert is saved in a log with its time (this
// browser; Download CSV for the day after the close). Checked at every new 1-minute close.
export type AlertKey = "open" | "t1" | "close" | "m5" | "near" | "gb10" | "gb20" | "gb30" | "demo" | "feed" | "tv";
export const ALERTS: [AlertKey, string][] = [
  ["open", "A trade opened"], ["t1", "First target hit"], ["close", "A trade closed (with $)"], ["m5", "First M5 close against a second-close trade"],
  ["near", "Price within $2 of a stop or emergency stop"], ["gb10", "Give-back: −$1,000 from the high within 30 min"], ["gb20", "Give-back: −$2,000 within 30 min"],
  ["gb30", "Give-back: −$3,000 within 30 min"], ["demo", "A demo-account trade the page doesn't have, or the other way round"], ["feed", "Minutes missing from the price feed"], ["tv", "A TradingView alert stopped sending"]];
export type AlertSet = Record<AlertKey, boolean> & { sound: boolean; notify: boolean };
export const ALERT_DEFAULT: AlertSet = { open: true, t1: true, close: true, m5: true, near: true, gb10: true, gb20: true, gb30: true, demo: true, feed: true, tv: true, sound: true, notify: false };
export type LogRow = { t: number; k: AlertKey; text: string };
const SET_KEY = "gd-alerts", LOG_KEY = "gd-alert-log", LOG_MAX = 3000;
export function loadSet(): AlertSet { try { return { ...ALERT_DEFAULT, ...JSON.parse(localStorage.getItem(SET_KEY) || "{}") }; } catch { return ALERT_DEFAULT; } }
export function saveSet(s: AlertSet) { try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch { /* private mode */ } }
export function loadLog(): LogRow[] { try { const x = JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); return Array.isArray(x) ? x : []; } catch { return []; } }
export function addLog(rows: LogRow[]) { const all = [...loadLog(), ...rows].slice(-LOG_MAX); try { localStorage.setItem(LOG_KEY, JSON.stringify(all)); } catch { /* full */ } return all; }
export function clearLog() { try { localStorage.removeItem(LOG_KEY); } catch { /* */ } }

let ctx: AudioContext | null = null;
export function beep(kind: "good" | "bad" | "info") {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const f = kind === "good" ? [880, 1320] : kind === "bad" ? [440, 330] : [660, 660];
    f.forEach((hz, i) => { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.frequency.value = hz; o.connect(g); g.connect(ctx!.destination);
      const t = ctx!.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.start(t); o.stop(t + 0.17); });
  } catch { /* no sound */ }
}
export function notify(text: string) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const opt = { body: text, tag: `gd-${Date.now()}`, icon: "/favicon.ico" };
    // a phone shows a notification from the service worker when there is one; else from the page
    const page = () => { try { new Notification("Golden Gate", opt); } catch { /* */ } };
    if (!navigator.serviceWorker?.getRegistration) { page(); return; }
    navigator.serviceWorker.getRegistration().then((r) => { if (r) void r.showNotification("Golden Gate", opt); else page(); }).catch(page);
  } catch { /* */ }
}

// what the checks need at one 1-minute close
export type OpenSnap = { key: string; label: string; dir: number; e: number; hit: boolean; stop: number | null; emg: number | null; m5Stop: number | null; old?: boolean };
// old (30 Dec) = entered or closed more than 30 minutes ago: learnt, but not told as news (a switch or a filter had brought it on the page)
export type Snap = { now: number; px: number | null; pxMin: number; open: OpenSnap[]; closed: { key: string; label: string; v: number; old?: boolean }[];
  whole: { t: number; v: number }[]; m5Close: { m: number; c: number } | null; feedGap: { from: number; to: number } | null; demo: { key: string; text: string }[] | null };
export type Memory = { seeded: boolean; open: Set<string>; hit: Set<string>; closed: Set<string>; near: Map<string, number>; m5: Set<string>; gb: Map<string, number>; feed: Set<string>; demo: Set<string> };
export const newMemory = (): Memory => ({ seeded: false, open: new Set(), hit: new Set(), closed: new Set(), near: new Map(), m5: new Set(), gb: new Map(), feed: new Set(), demo: new Set() });
const money = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;

// the alerts of this minute; the first call only learns the state (no alert for what was already there when the page opened)
export function check(S: Snap, M: Memory, on: AlertSet): { k: AlertKey; text: string; tone: "good" | "bad" | "info" }[] {
  const out: { k: AlertKey; text: string; tone: "good" | "bad" | "info" }[] = [], first = !M.seeded;
  const say = (k: AlertKey, text: string, tone: "good" | "bad" | "info") => { if (!first && on[k]) out.push({ k, text, tone }); };
  for (const o of S.open) {
    if (!M.open.has(o.key)) { M.open.add(o.key); if (!o.old) say("open", `Opened: ${o.label} at ${o.e.toFixed(2)}`, "info"); }
    if (o.hit && !M.hit.has(o.key)) { M.hit.add(o.key); say("t1", `First target hit: ${o.label}`, "good"); }
    // within $2 of the stop or the emergency stop (again only after the price went $4 away)
    if (S.px != null) for (const [lvl, name] of [[o.stop, "stop"], [o.emg, "emergency stop"]] as const) {
      if (lvl == null) continue; const id = `${o.key}|${name}`, gap = (S.px - lvl) * o.dir;
      if (gap <= 2 && gap > -50) { if (!M.near.has(id)) { M.near.set(id, S.pxMin); say("near", `${o.label}: price ${S.px.toFixed(2)} is $${Math.max(0, gap).toFixed(2)} from the ${name} ${lvl.toFixed(2)}`, "bad"); } }
      else if (gap > 4) M.near.delete(id);
    }
    // the first M5 close beyond the M5-close stop of a second-close trade
    if (o.m5Stop != null && S.m5Close) { const id = `${o.key}|${S.m5Close.m}`;
      if ((S.m5Close.c - o.m5Stop) * o.dir < 0 && ![...M.m5].some((x) => x.startsWith(`${o.key}|`))) { M.m5.add(id); say("m5", `${o.label}: M5 close ${S.m5Close.c.toFixed(2)} beyond ${o.m5Stop.toFixed(2)} (second close 1 of 2)`, "bad"); } }
  }
  for (const c of S.closed) if (!M.closed.has(c.key)) { M.closed.add(c.key); if (!c.old) say("close", `Closed: ${c.label} ${money(c.v)}`, c.v > 0 ? "good" : c.v < 0 ? "bad" : "info"); }
  // give-back: today's total (closed + open) down $10k / $20k / $30k from its high of the last 30 minutes (once per level and high)
  const W = S.whole, last = W[W.length - 1];
  if (last) { const w30 = W.filter((x) => x.t >= last.t - 30 * 60000); let hi = w30[0];
    for (const x of w30) if (x.v > hi.v) hi = x;
    for (const [k, lv] of [["gb10", 1000], ["gb20", 2000], ["gb30", 3000]] as const) {   // 23 Dec: / 10 with the base lot 0.1
      const id = `${k}`, done = M.gb.get(id);
      if (hi.v - last.v >= lv && (done == null || last.t - done > 30 * 60000)) { M.gb.set(id, last.t); say(k, `Give-back: today's total ${money(last.v)} is ${money(last.v - hi.v)} from its high ${money(hi.v)} at ${new Date(hi.t + 5 * 3600000).toISOString().slice(11, 16)} PKT`, "bad"); }
    } }
  if (S.feedGap) { const id = `${S.feedGap.from}`; if (!M.feed.has(id)) { M.feed.add(id); say("feed", `Price feed: no 1-minute candle since ${new Date(S.feedGap.from * 60000 + 5 * 3600000).toISOString().slice(11, 16)} PKT (${S.feedGap.to - S.feedGap.from} minutes)`, "bad"); } }
  if (S.demo) for (const d of S.demo) if (!M.demo.has(d.key)) { M.demo.add(d.key); say("demo", d.text, "bad"); }
  M.seeded = true;
  return out;
}
