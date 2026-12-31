// Golden Compass: the page itself (31 Dec, team note). It draws what the server program worked out (/api/compass) into the fixed markup, in
// plain DOM as the approved design: a part is drawn only while it is open. No engine and no figures of its own but sums of the zones.
import { tradingDayEnd, tradingDayStart, tradingDayOf } from "../trading-day";
import { chartName, count, hourOf, money, PKT_MS, PLAYS_OF, record, runCheck, sideName, sumsOf, tradedIn, type Sums } from "./check";
import { dm, keyOf, longDay, monday, monShort, monthEnd, nameOf, periods, plus, type Period, type Periods, type Span } from "./period";
import { ruleFinder, type RuleOf } from "./rule-names";
import { addTo, blank, CHARTS, CP_NAME, CPS, FIRST, PARTS as PART, PLAYS, type CheckOut, type CP, type Finding, type Head, type KeptCheck, type Line3, type RuleName, type Sum, type SwFile, type SwItem, type SwRow, type TestCard, type ZRow, type Zones } from "./shape";

type El = HTMLElement;
type Texts = { rules: RuleName[]; findings: Finding[]; tests: TestCard[]; may: boolean };
type Sw = SwFile & { log: { at: string; what: string; on: boolean }[] };
type Strat = { reasons: string[]; days: Map<string, ZRow[]>; closed: Zones; head: Head };
type Load = "loading" | "error" | "ok";
const KIND: Record<CP, { parts: number[] | null; exact: boolean }> = { grid: { parts: null, exact: false }, signals: { parts: [1, 2, 3], exact: true }, harvest: { parts: [0, 1, 2, 3, 4, 5], exact: false }, breakout: { parts: null, exact: true } };
const n1 = (n: number, w: string, p: string) => `${count(n)} ${n === 1 ? w : p}`;
const PART_NAME = ["Golden Grid zones", "Top signals", "Core signals", "Wide signals", "Test lists", "Breakouts"], SW_P: Partial<Record<CP, string>> = { grid: "Grid", signals: "Signals", harvest: "Harvest" };
const tone = (v: number) => (v >= 0.5 ? "gc-up" : v <= -0.5 ? "gc-down" : "");
const short = (v: number) => { const a = Math.abs(v), s = v >= 0.5 ? "+$" : v <= -0.5 ? "−$" : "$"; return s + (a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 9950 ? `${Math.round(a / 1e3)}k` : a >= 1000 ? `${(a / 1e3).toFixed(1).replace(".0", "")}k` : Math.round(a)); };
const iso = (min: number) => new Date(min * 60000 + PKT_MS).toISOString(), clock = (min: number) => iso(min).slice(11, 16), pkt = (min: number) => `${dm(iso(min).slice(0, 10))}, ${clock(min)} PKT`;
const saved = (v: number) => (Math.abs(v) < 0.5 ? "$0" : `${v > 0 ? "saved $" : "cost $"}${count(Math.abs(Math.round(v)))}`);
const add = (parent: Element, tag: string, text?: string | null, cls?: string) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; parent.appendChild(e); return e; };
const button = (parent: Element, text: string, cls: string, f: () => void) => { const b = add(parent, "button", text, cls) as HTMLButtonElement; b.type = "button"; b.addEventListener("click", f); return b; };

export function mountCompass(root: El): () => void {
  const S = { p: "grid" as CP, span: "day" as Span, day: "", follow: true }, all = <T extends El = El>(q: string) => [...root.querySelectorAll<T>(q)], one = <T extends El = El>(q: string) => root.querySelector<T>(q);
  let head: Head | null = null, per: Periods = periods([FIRST]), headState: Load = "loading", texts: Texts | null = null, rule: RuleOf = ruleFinder([]), dead = false;
  const zones: Partial<Record<CP, { name: string; z: Zones }>> = {}, zState: Partial<Record<CP, Load>> = {}, sw: Partial<Record<CP, Sw>> = {}, swState: Partial<Record<CP, Load>> = {}, checks = new Map<string, KeptCheck | "none" | "loading">();
  const strat: Partial<Record<CP, Strat>> = {}, draws = new Map<string, (el: El) => void>(), draw = (n: string, f: (el: El) => void) => draws.set(n, f);

  // ---------- reading ----------
  const api = async <T,>(q: string): Promise<T> => { const r = await fetch(`/api/compass?${q}`); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as T; };
  async function loadHead() {
    try {
      const h = await api<Head>("what=head"); if (dead) return; const newDay = head && h.today !== head.today; head = h; headState = "ok"; per = periods(h.days);
      if (!S.day || (S.follow && newDay)) { S.span = S.day ? S.span : "day"; S.day = h.today; }
    } catch { if (!head) headState = "error"; }
    await loadZones(S.p); run();
  }
  async function loadZones(p: CP) {
    if (!head) return; const name = head.marks[p]; if (zones[p]?.name === name || zState[p] === "loading") return; if (!zones[p]) zState[p] = "loading";
    try { const z = await api<Zones>(`what=zones&p=${p}&v=${name}`); zones[p] = { name, z }; zState[p] = "ok"; } catch { if (!zones[p]) zState[p] = "error"; }
  }
  async function loadSw(p: CP) { if (p === "breakout" || swState[p] === "loading") return; if (!sw[p]) swState[p] = "loading"; try { sw[p] = await api<Sw>(`what=switches&p=${p}`); swState[p] = "ok"; } catch { if (!sw[p]) swState[p] = "error"; } if (!dead) run(); }
  async function loadTexts() { try { texts = await api<Texts>("what=texts"); rule = ruleFinder(texts.rules); if (!dead) run(); } catch { setTimeout(() => { if (!dead) void loadTexts(); }, 5000); } }
  const retry = () => { if (headState === "error") { headState = "loading"; void loadHead(); } if (zState[S.p] === "error") { delete zState[S.p]; void loadZones(S.p).then(() => run()); } if (swState[S.p] === "error") void loadSw(S.p); run(); };

  // ---------- the zones of the strategy: the closed days and the day now ----------
  const mine = (p = S.p): Strat | null => {
    const z = zones[p], h = head; if (!z || !h) return null; const s = strat[p]; if (s && s.closed === z.z && s.head === h) return s;
    const reasons = [...z.z.reasons], at = new Map(reasons.map((r, i) => [r, i])), days = new Map(Object.entries(z.z.days)), n = h.now[p];
    const map = n.reasons.map((r) => { let i = at.get(r); if (i == null) { i = reasons.length; reasons.push(r); at.set(r, i); } return i; });
    for (const [d, l] of Object.entries(n.days)) if (!z.z.days[d] || d === h.today) days.set(d, l.map((r) => { const c = [...r] as ZRow; if (c[7] >= 0) c[7] = map[c[7]]; return c; }));
    return (strat[p] = { reasons, days, closed: z.z, head: h });
  };
  const state = (): Load => (headState !== "ok" ? headState : mine() ? "ok" : zState[S.p] === "error" ? "error" : "loading");
  const reasonOf = (r: ZRow) => (r[7] < 0 ? "" : mine()?.reasons[r[7]] ?? ""), zonesOf = (a: string, b: string) => { const m = mine(), out: ZRow[] = []; if (m) for (const [d, l] of m.days) if (d >= a && d <= b) for (const r of l) out.push(r); return out; };
  let kept: { m: Strat | null; s: Map<string, Sums> } = { m: null, s: new Map() };
  const sumOf = (a: string, b: string): Sums => { const m = mine(); if (kept.m !== m) kept = { m, s: new Map() }; const k = a + b; let s = kept.s.get(k); if (!s) kept.s.set(k, (s = sumsOf(zonesOf(a, b)))); return s; };
  const booked = (p = S.p) => head?.booked[p] ?? {}, real = (a: string, b: string) => tradedIn(booked(), a, b);
  const now = (): Period => per.period(S.span, S.day || per.last), today = () => head?.today ?? per.last, openDay = () => Date.now() < tradingDayEnd(today()), todayName = () => (openDay() ? "Today" : longDay(today()));
  const kind = () => KIND[S.p], plays = () => PLAYS_OF[S.p], differs = (a: string, b: string) => { const q = real(a, b), g = sumOf(a, b)("taken"); return q.n !== g.n || Math.abs(q.usd - g.usd) >= 0.5; };
  const go = (span: Span, day: string) => { const r = per.period(span, day < FIRST ? FIRST : day); S.span = span; S.day = r.to; S.follow = r.to === today(); run(); };

  // ---------- small helpers ----------
  const waitText = (s: Load) => (s === "loading" ? "Loading…" : "The site did not answer. It tries again by itself.");
  const hold = (el: El, s: Load = state()) => { el.replaceChildren(); add(el, "p", waitText(s), "gc-mute"); if (s === "error") button(el, "Try again now", "gc-lite", retry); };
  const emptyRow = (tb: El, span: number, text: string) => { const td = add(add(tb, "tr"), "td", text, "gc-mute") as HTMLTableCellElement; td.colSpan = span; };
  const waiting = (tb: El, span: number, s: Load = state()) => { tb.replaceChildren(); emptyRow(tb, span, waitText(s)); };
  const amount = (parent: Element, v: number | null, cls = "gc-m") => add(parent, "span", money(v), `${cls} ${tone(v ?? 0)}`);
  const show = (el: El, text: string, v: number | null) => { el.textContent = text; el.classList.toggle("gc-up", v != null && v >= 0.5); el.classList.toggle("gc-down", v != null && v <= -0.5); };
  const run = (n?: string) => { if (dead) return; if (!n) frame(); for (const e of all("[data-draw]")) { if ((n && e.dataset.draw !== n) || e.closest("[hidden]")) continue; draws.get(e.dataset.draw!)?.(e); } };
  function frame() {
    const r = now(), t = today();
    for (const b of all("[data-span]")) { const s = b.dataset.span, isT = r.span === "day" && r.to === t; b.classList.toggle("gc-on", s === "today" ? isT : s === r.span && !(s === "day" && isT)); }
    for (const b of all<HTMLButtonElement>("[data-move]")) b.disabled = r.span === "all" || (b.dataset.move === "-1" ? r.from <= per.D[0] : r.to >= per.last);
    for (const b of all("[data-product]")) b.classList.toggle("gc-on", b.dataset.product === S.p);
    for (const b of all("[data-for]")) b.hidden = b.dataset.for !== S.p;
    for (const b of all("[data-parts]")) b.hidden = !kind().parts;
  }

  // ---------- menu, periods and parts ----------
  const mainOf = (id: string) => { const s = all(".gc-subs [data-tab]").find((b) => b.dataset.tab === id); return s ? (s.parentNode as El).dataset.subs! : id; };
  const openTab = (id: string, move = false) => {
    const main = mainOf(id); for (const s of all(".gc-sec")) s.hidden = s.id !== id; for (const g of all("[data-subs]")) g.hidden = g.dataset.subs !== main;
    for (const b of all("[data-tab]")) { const on = b.dataset.main ? b.dataset.main === main : b.dataset.tab === id; b.classList.toggle("gc-on", on); b.setAttribute("aria-pressed", String(on)); }
    if (move) { const s = one("#parts"); for (const ms of [0, 80, 450]) setTimeout(() => s?.scrollIntoView({ block: "start" }), ms); }
    if ((id === "switches" || id === "check") && !sw[S.p]) void loadSw(S.p); run();
  };
  const setP = (p: CP) => { S.p = p; limit = 200; const s = one<HTMLSelectElement>("#gc-play"); if (s) s.value = ""; if (!sw[p]) void loadSw(p); run(); void loadZones(p).then(() => run()); };
  for (const b of all("[data-tab]")) b.addEventListener("click", () => { openTab(b.dataset.tab!, true); history.replaceState(null, "", `#${b.dataset.tab}`); });
  for (const b of all("[data-menu]")) b.addEventListener("click", () => one("#menu")?.scrollIntoView({ block: "start" }));
  for (const b of all("[data-span]")) b.addEventListener("click", () => { const s = b.dataset.span!; if (s === "today") go("day", today()); else go(s as Span, now().to); });
  for (const b of all("[data-move]")) b.addEventListener("click", () => { const r = now(), n = Number(b.dataset.move); if (r.span !== "all") go(r.span, n < 0 ? per.step(r.from, -1) : per.step(r.to, 1)); });
  for (const b of all("[data-product]")) b.addEventListener("click", () => setP(b.dataset.product as CP));
  let swShow = "", limit = 200;
  for (const b of all("[data-state]")) b.addEventListener("click", () => { swShow = b.dataset.state!; for (const x of all("[data-state]")) x.classList.toggle("gc-on", x === b); run("cards"); run("swbars"); });
  const zoneDraws = () => { for (const n of ["zonelist", "shown", "shown_usd"]) run(n); };
  for (const s of all("#gc-status, #gc-play, #gc-side, #gc-res")) s.addEventListener("change", () => { limit = 200; zoneDraws(); });
  one("#more")?.addEventListener("click", () => { limit += 200; run("zonelist"); });
  const pick: Record<string, string> = { c: "day", k: "taken", p: "all", s: "", m: "usd", r: "d", w: "today", a: "total", h: "parts" }, W5 = ["best", "worst", "plays", "hchart", "hhour"];
  const redraw: Record<string, string[]> = { c: ["c_taken", "c_skipped", "c_win", "c_curve", "c_list"], k: W5, p: W5, s: W5, m: ["hchart", "hhour"], r: ["rulebars"], w: ["swbars"], a: ["beside", "t_takenlist", "t_skippedlist"], h: ["hhour"] };
  for (const b of all("[data-seg]")) b.addEventListener("click", () => { const g = b.dataset.seg!; pick[g] = b.dataset.v!; for (const x of all(`[data-seg="${g}"]`)) x.classList.toggle("gc-on", x === b); for (const n of redraw[g]) run(n); });
  const setTheme = (t: string) => { root.dataset.gd = t; const f = one("[data-theme-flip]"), l = one<HTMLImageElement>("[data-logo]"); if (f) f.textContent = t === "dark" ? "☀" : "☾"; if (l) l.src = t === "light" ? "/brand/alexior_logo_on_light.png" : "/brand/alexior_logo_on_dark.png"; };
  try { setTheme(localStorage.getItem("gd-theme-21dec") === "dark" ? "dark" : "light"); } catch { setTheme("light"); }
  one("[data-theme-flip]")?.addEventListener("click", () => { const t = root.dataset.gd === "dark" ? "light" : "dark"; setTheme(t); try { localStorage.setItem("gd-theme-21dec", t); } catch { /* */ } });

  draw("plabel", (el) => { const r = now(); el.textContent = !head ? "—" : r.span === "day" && r.to === today() ? todayName() : nameOf(r); });
  draw("sname", (el) => { el.textContent = CP_NAME[S.p]; });
  draw("skipkind", (el) => { el.textContent = kind().exact ? "The skipped ones carry their real exits." : "The money of the skipped zones is a rough estimate."; });
  draw("byhead", (el) => { el.textContent = S.p === "breakout" ? "By points" : "By chart"; });
  draw("playpick", (el) => { const s = el as HTMLSelectElement, v = s.value, l = plays().map((k) => PLAYS[k]); s.replaceChildren(new Option("All", ""), ...l.map((x) => new Option(x, x))); s.value = l.includes(v) ? v : ""; });
  draw("daypick", (el) => { const i = el as HTMLInputElement; if (document.activeElement !== i) i.value = now().to; i.max = per.last; i.onchange = () => { if (i.value && i.validity.valid) go(S.span === "all" ? "day" : S.span, i.value); }; });

  // ---------- bars and graphs ----------
  type Bar = { name: string; v: number; text?: string; sub?: string; sub2?: string };
  const bars = (el: El, list: Bar[], empty = "None.") => {
    el.replaceChildren(); if (!list.length) { add(el, "p", empty, "gc-mute"); return; }
    const hi = Math.max(0, ...list.map((r) => r.v)), lo = Math.min(0, ...list.map((r) => r.v)), span = hi - lo || 1, zero = (100 * -lo) / span;
    for (const r of list) {
      const row = add(el, "div", null, "gc-br"); add(row, "span", r.name); add(row, "span", r.text ?? money(r.v), `gc-m ${tone(r.v)}`);
      if (r.sub) { add(row, "span", r.sub, "gc-mute"); add(row, "span", r.sub2 ?? "", "gc-mute"); }
      const track = add(row, "div", null, "gc-tr"), bar = add(track, "i", null, r.v >= 0 ? "gc-p" : "gc-n"); track.style.setProperty("--z", `${zero}%`);
      bar.style.left = `${r.v >= 0 ? zero : zero + (100 * r.v) / span}%`; bar.style.width = `${Math.max(0.4, (100 * Math.abs(r.v)) / span)}%`;
    }
  };
  const svg = (parent: Element, tag: string, at: Record<string, string | number>, text?: string) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; parent.appendChild(e); return e; };
  const ticks = (lo: number, hi: number, n: number) => { const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw)!, out: number[] = []; for (let t = Math.ceil(lo / st) * st; t <= hi + 1e-9; t += st) out.push(t); return out; };
  type Pt = { tick: string; name: string; taken: Sum; skipped: Sum }; type Tip = [string, string, string?][];
  type Ax = { s: Element; x: (i: number) => number; sx: number; scale: (lo: number, hi: number) => (v: number) => number; W: number };
  const plot = <T extends { tick: string; name: string }>(el: El, d: T[], height: number, label: string, fmt: (v: number) => string, body: (a: Ax) => (i: number) => Tip) => {
    el.replaceChildren(); if (!d.length) { add(el, "p", "No zones in this period.", "gc-mute"); return; }
    const W = Math.max(260, el.clientWidth), L = 52, R = 8, T = 12, B = 22, s = svg(el, "svg", { viewBox: `0 0 ${W} ${height}`, role: "img", "aria-label": label }), sx = (W - L - R) / d.length, x = (i: number) => L + sx * (i + 0.5), every = Math.max(1, Math.ceil(d.length / Math.floor((W - L - R) / 58)));
    for (let i = 0; i < d.length; i += every) svg(s, "text", { x: Math.max(L + 14, Math.min(W - R - 16, x(i))), y: height - 5, "text-anchor": "middle" }, d[i].tick);
    const scale = (lo: number, hi: number) => { const y = (v: number) => T + ((height - T - B) * (hi - v)) / (hi - lo || 1); for (const t of ticks(lo, hi, 4)) { svg(s, "line", { x1: L, x2: W - R, y1: y(t), y2: y(t), style: "stroke:var(--line)", "stroke-width": 1 }); svg(s, "text", { x: L - 6, y: y(t) + 4, "text-anchor": "end" }, fmt(t)); } if (lo <= 0) svg(s, "line", { x1: L, x2: W - R, y1: y(0), y2: y(0), style: "stroke:var(--mute)", "stroke-width": 1 }); return y; };
    const lines = body({ s, x, sx, scale, W }), cross = svg(s, "line", { y1: T, y2: height - B, style: "stroke:var(--ink);opacity:.35", "stroke-width": 1, visibility: "hidden" }), tip = add(el, "div", null, "gc-tip"); tip.style.display = "none";
    const move = (e: PointerEvent) => {
      const box = s.getBoundingClientRect(), i = Math.max(0, Math.min(d.length - 1, Math.floor((((e.clientX - box.left) * W) / box.width - L) / sx)));
      cross.setAttribute("x1", String(x(i))); cross.setAttribute("x2", String(x(i))); cross.setAttribute("visibility", "visible"); tip.replaceChildren(); tip.style.display = "block"; add(tip, "b", d[i].name);
      for (const [t, v, c] of lines(i)) { const r = add(tip, "div", `${t} `); add(r, "b", v, c ?? ""); }
      const px = (x(i) * box.width) / W, w = tip.offsetWidth; tip.style.left = `${Math.max(0, Math.min(box.width - w, px < box.width / 2 ? px + 12 : px - w - 12))}px`;
    };
    s.addEventListener("pointermove", move as EventListener); s.addEventListener("pointerdown", move as EventListener);
    s.addEventListener("pointerleave", ((e: PointerEvent) => { if (e.pointerType === "mouse") { tip.style.display = "none"; cross.setAttribute("visibility", "hidden"); } }) as EventListener);
  };
  const cash = (t: string, v: number): [string, string, string] => [t, money(v), tone(v)], path = (v: number[], x: (i: number) => number, y: (v: number) => number) => v.map((a, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join("");
  const curve = (el: El, d: Pt[]) => plot(el, d, 230, "Running total of the taken and the skipped zones", short, ({ s, x, scale, W }) => {
    let a = 0, b = 0; const t = d.map((r) => (a += r.taken.usd)), k = d.map((r) => (b += r.skipped.usd)), v = [...t, ...k], top = Math.max(0, ...v), low = Math.min(0, ...v), y = scale(low - (top - low) * 0.1, top + (top - low) * 0.1), n = d.length - 1;
    for (const [l, c, w] of [[k, "--mute", 2], [t, "--gold", 3]] as const) {
      if (n > 0) svg(s, "path", { d: path(l, x, y), fill: "none", style: `stroke:var(${c})`, "stroke-width": w, "stroke-linejoin": "round", "stroke-linecap": "round" }); else svg(s, "circle", { cx: x(0), cy: y(l[0]), r: 5, style: `fill:var(${c})` });
      svg(s, "text", { x: W - 10, y: y(l[n]) + (l[n] >= Math.max(t[n], k[n]) ? -9 : 18), "text-anchor": "end", class: "gc-end" }, short(l[n]));
    }
    return (i) => [cash("Taken so far", t[i]), cash("Skipped so far", k[i])];
  });
  const columns = (el: El, d: Pt[], f: "taken" | "skipped", height = 170) => plot(el, d, height, `Result of the ${f} zones`, short, ({ s, x, sx, scale }) => {
    const v = d.map((r) => r[f].usd), hi = Math.max(0, ...v), lo = Math.min(0, ...v), few = d.length <= 12, y = scale(lo - (few && lo < 0 ? (hi - lo) * 0.12 : 0), hi + (few ? (hi - lo) * 0.12 : 0)), w = Math.min(44, sx * 0.72);
    d.forEach((r, i) => { const u = r[f].usd; svg(s, "rect", { x: x(i) - w / 2, width: w, y: Math.min(y(0), y(u)), height: Math.max(1, Math.abs(y(0) - y(u))), rx: Math.min(4, w / 3), style: `fill:var(${u >= 0 ? "--up" : "--down"})` }); if (few && r[f].n) svg(s, "text", { x: x(i), y: u >= 0 ? y(u) - 5 : y(u) + 14, "text-anchor": "middle", class: "gc-end", style: "font-size:11px" }, short(u)); });
    return (i) => [cash(f === "taken" ? "Taken" : "Skipped", d[i][f].usd), ["Zones", count(d[i][f].n)], ["Won / lost", record(d[i][f].won, d[i][f].lost)]];
  });
  const winLine = (el: El, d0: Pt[]) => { const d = d0.filter((r) => r.taken.won + r.taken.lost); plot(el, d, 170, "Win rate of the taken zones", (v) => `${Math.round(v)}%`, ({ s, x, scale }) => {
    const v = d.map((r) => (100 * r.taken.won) / (r.taken.won + r.taken.lost)), y = scale(Math.max(0, Math.min(...v) - 8), Math.min(100, Math.max(...v) + 8));
    if (d.length > 1) svg(s, "path", { d: path(v, x, y), fill: "none", style: "stroke:var(--gold)", "stroke-width": 2.5, "stroke-linejoin": "round" });
    if (d.length <= 60) v.forEach((a, i) => svg(s, "circle", { cx: x(i), cy: y(a), r: d.length > 30 ? 2.5 : 4, style: "fill:var(--gold)" }));
    return (i) => [["Win rate", `${Math.round(v[i])}%`], ["Won / lost", `${count(d[i].taken.won)} / ${count(d[i].taken.lost)}`], cash("Taken", d[i].taken.usd)];
  }); };
  const series = (span: Span, a: string, b: string): (Period & Pt)[] => per.list(span).filter((r) => r.to >= a && r.from <= b).map((r) => { const g = sumOf(r.from, r.to); return { ...r, tick: span === "month" ? monShort(r.to) : dm(r.from), name: nameOf(r), taken: g("taken"), skipped: g("skipped") }; });
  const dayHours = (day: string) => { const h = new Date(tradingDayStart(day) + PKT_MS).getUTCHours(); return Array.from({ length: 24 }, (_, i) => String((i + h) % 24).padStart(2, "0")); };
  const hours = (day: string): Pt[] => { const m = new Map<string, Pt>(); for (const r of zonesOf(day, day)) { const h = hourOf(r[0]); let p = m.get(h); if (!p) m.set(h, (p = { tick: `${h}:00`, name: `${h}:00 PKT`, taken: blank(), skipped: blank() })); addTo(r[4] === 1 ? p.taken : p.skipped, r[5], r[4] === 0); } return dayHours(day).flatMap((h) => m.get(h) ?? []); };

  // ---------- overview ----------
  const pairs = () => plays().flatMap((k) => [-1, 1].map((d) => ({ k, d, name: `${PLAYS[k]} ${sideName(d)}s` })));
  const best = (g: Sums, sign: number) => pairs().map((x) => ({ name: x.name, ...g(`taken|${x.k}|${x.d}`) })).filter((x) => x.usd * sign > 0).sort((a, b) => sign * (b.usd - a.usd))[0];
  draw("headline", (el) => {
    if (state() !== "ok") return hold(el); el.replaceChildren();
    const t = today(), g = sumOf(t, t), q = g("taken"), k = g("skipped"), up = best(g, 1), down = best(g, -1), l = real(t, t), say = (x: string) => el.appendChild(document.createTextNode(x)), usd = (v: number) => add(el, "b", money(v), tone(v)), name = todayName();
    if (!q.n && !l.n) say(openDay() ? "No zone has been taken today yet. " : `No zone was taken on ${name}. `);
    else if (differs(t, t)) { say(openDay() ? "Really traded today: " : `Really traded on ${name}: `); usd(l.usd); say(` on ${n1(l.n, "trade", "trades")}. With the switches of now from its first minute${S.p === "grid" ? " and without the Side stop" : ""} it would be `); usd(q.usd); say(". "); }
    else {
      say(`${name}: `); usd(l.usd); say(` on ${count(q.n)} trades. `);
      if (up) { say(`Most came from ${up.name} (`); usd(up.usd); say(down ? `), most was lost on ${down.name} (` : "). "); if (down) { usd(down.usd); say("). "); } } else if (down) { say(`Most was lost on ${down.name} (`); usd(down.usd); say("). "); }
    }
    if (k.won + k.lost) { say(kind().exact ? "Skipped, with real exits: " : "Skipped zones, rough estimate: "); usd(k.usd); say(". "); }
    const w = per.period("week", t), wr = real(w.from, w.to); say(openDay() ? "This week: " : "That week: "); usd(wr.usd); say(`, ${wr.won} of ${wr.days} days in profit.`);
  });
  draw("gold", (el) => { const v = head?.price?.[0]; el.textContent = v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); });
  draw("gold_at", (el) => { const m = head?.price?.[1]; el.textContent = m == null ? "—" : clock(m); });
  draw("calendars", (el) => {
    if (headState !== "ok") return hold(el, headState); el.replaceChildren();
    const b = booked(), days = Object.entries(b).filter(([, v]) => v[0]), at = new Map(days.map(([d, v]) => [d, v[3]])), ref = [...at.values()].map(Math.abs).sort((x, y) => x - y)[Math.floor(at.size * 0.8)] || 1, open = (span: Span, d: string) => { go(span, d); openTab("report", true); };
    for (const m of per.list("month").reverse()) {
      const card = add(el, "div", null, "gc-card"), top = add(card, "div", null, "gc-ovh"), g = real(m.from, m.to), l = add(top, "div"); add(l, "h3", nameOf(m)); add(l, "span", `${g.won} of ${g.days} days in profit`, "gc-mute"); amount(top, g.usd);
      const grid = add(card, "div", null, "gc-cal"), first = `${m.from.slice(0, 8)}01`; for (const x of ["Mon", "Tue", "Wed", "Thu", "Fri", "Week"]) add(grid, "span", x);
      for (let w = monday(m.from); w <= m.to; w = plus(w, 7)) {
        let sum = 0, any = false;
        for (let i = 0; i < 5; i++) {
          const day = plus(w, i), v = at.get(day), inside = day >= first && day <= monthEnd(m.to), c = add(grid, v != null && inside ? "button" : "div", null, `gc-cell${v != null && inside ? "" : " gc-none"}`);
          if (!inside) { c.style.visibility = "hidden"; continue; } add(c, "small", String(Number(day.slice(8)))); if (v == null) continue;
          any = true; sum += v; (c as HTMLButtonElement).type = "button"; add(c, "b", short(v)); c.style.background = `color-mix(in srgb, var(${v >= 0 ? "--up" : "--down"}) ${Math.round(12 + 42 * Math.min(1, Math.abs(v) / ref))}%, var(--card))`; c.addEventListener("click", () => open("day", day));
        }
        const c = add(grid, any ? "button" : "div", null, "gc-cell gc-wk"); if (any) { (c as HTMLButtonElement).type = "button"; add(c, "small", "week"); add(c, "b", short(sum), tone(sum)); const f = plus(w, 4); c.addEventListener("click", () => open("week", f > per.last ? per.last : f)); }
      }
    }
  });
  draw("overview", (el) => {
    if (state() !== "ok") return hold(el); el.replaceChildren();
    const t = today(), y = per.step(t, -1), wk = per.period("week", t), wd = (n: number) => { const d = plus(monday(t), -7 * n); return d >= monday(FIRST) ? per.period("week", d) : null; }, mo = per.period("month", t), months = per.list("month").filter((r) => r.to < mo.from).reverse();
    const cards: [string, Period | null][] = [[openDay() ? "Today" : "Last trading day", per.period("day", t)], [openDay() ? "Yesterday" : "Day before", per.period("day", y)], ["Day before", per.period("day", per.step(y, -1))], ["This week", wk], ["Last week", wd(1)], ["Week before", wd(2)], ["This month", mo], ...months.map((r, i): [string, Period] => [i ? nameOf(r) : "Last month", r]), ["All days", per.period("all", t)]];
    if (openDay()) cards[1][0] = Math.round((Date.parse(t) - Date.parse(y)) / 86400000) === 1 ? "Yesterday" : "Last trading day";
    for (const [title, r] of cards) {
      if (!r) continue; const c = add(el, "div", null, "gc-card"), top = add(c, "div", null, "gc-ovh"), l = add(top, "div"); add(l, "h3", title); add(l, "span", nameOf(r), "gc-mute"); button(top, "Open", "gc-lite", () => { go(r.span, r.to); openTab("report", true); });
      const g = sumOf(r.from, r.to), q = real(r.from, r.to), other = differs(r.from, r.to);
      if (other || r.span !== "day") { const p = add(c, "p", null, "gc-real"); p.append("Really traded "); amount(p, q.usd, "gc-amt"); p.append(r.span === "day" ? ` on ${n1(q.n, "trade", "trades")}` : `, ${q.won} of ${q.days} days in profit`); }
      const two = add(c, "div", null, "gc-row gc-c2");
      for (const [f, name] of [["taken", other ? "Taken, switches of now" : "Taken"], ["skipped", kind().exact ? "Skipped" : "Skipped, estimate"]]) { const s = g(f), h = add(two, "div", null, "gc-half"); add(h, "span", name, "gc-sub"); amount(h, s.usd); add(h, "span", n1(s.n, "zone", "zones"), "gc-sub"); add(h, "span", record(s.won, s.lost), "gc-sub"); }
      if (r.span !== "day") { const p = add(c, "div", null, "gc-plot"); p.style.marginTop = "12px"; columns(p, series(r.span === "all" ? "week" : "day", r.from, r.to), "taken", 130); }
      const mini = add(c, "div", null, "gc-mini"), v: [string, Sum][] = [...plays().map((k): [string, Sum] => [PLAYS[k], g(`taken|${k}`)]), ["Sells", g("taken|-1")], ["Buys", g("taken|1")]], big = Math.max(1, ...v.map(([, s]) => Math.abs(s.usd)));
      for (const [name, s] of v) { add(mini, "span", name); const tr = add(mini, "div", null, "gc-tr"), i = add(tr, "i", null, s.usd >= 0 ? "gc-p" : "gc-n"), w = (50 * Math.abs(s.usd)) / big; i.style.left = `${s.usd >= 0 ? 50 : 50 - w}%`; i.style.width = `${w}%`; if (s.n) amount(mini, s.usd); else add(mini, "span", "none", "gc-mute"); }
    }
  });
  // the four side by side up to the last closed day, as really traded; never added up
  const lastClosed = () => [...per.D].reverse().find((d) => tradingDayEnd(d) <= Date.now()) ?? null;
  draw("lastday", (el) => { const d = head && lastClosed(); el.textContent = d ? longDay(d) : "—"; });
  draw("four", (tb) => {
    const d = lastClosed(); if (headState !== "ok" || !d) return waiting(tb, 4, headState === "ok" ? "loading" : headState); tb.replaceChildren();
    for (const p of CPS) {
      const tr = add(tb, "tr", null, p === S.p ? "gc-tot" : ""); button(add(tr, "td", null, "gc-nw"), CP_NAME[p].replace("Golden ", ""), "gc-day", () => setP(p));
      const starts: string[] = [d, monday(d), FIRST];
      for (const a0 of starts) {
        const s = { usd: 0, won: 0, lost: 0, days: 0, bad: 0 }; for (const [day, v] of Object.entries(booked(p))) if (day >= a0 && day <= d && v[1] + v[2]) { s.usd += v[3]; s.won += v[1]; s.lost += v[2]; s.days++; if (v[3] < 0) s.bad++; }
        const td = add(tr, "td", null, "num"); if (!s.days) { add(td, "span", "none", "gc-sub"); continue; } amount(td, s.usd); add(td, "span", `${Math.round((100 * s.won) / (s.won + s.lost))}% won`, "gc-sub"); if (a0 !== d) add(td, "span", `${s.bad}/${s.days} days lost`, "gc-sub");
      }
    }
  });

  // ---------- report ----------
  const cur = () => { const r = now(); return state() === "ok" ? sumOf(r.from, r.to) : null; };
  draw("b_usd", (el) => { const r = now(), v = headState === "ok" ? real(r.from, r.to).usd : null; show(el, money(v), v); });
  draw("b_n", (el) => { const r = now(); el.textContent = headState === "ok" ? count(real(r.from, r.to).n) : "—"; });
  // the usual result of as many days as the chosen period has, from the closed days
  const usual = () => { const t = today(), D = per.D.filter((d) => d < t), r = now(), n = D.length; if (!n) return null; const own = per.D.filter((d) => d >= r.from && d <= r.to).length || 1, g = sumOf(D[0], D[n - 1]), k = own / n; return { own, f: (id: string): Sum => { const q = g(id); return { ...q, n: Math.round(q.n * k * 10) / 10, usd: q.usd * k }; } }; };
  for (const id of ["taken", "skipped"]) {
    draw(`x_${id}`, (el) => { const q = cur()?.(id); show(el, q ? money(q.usd) : "—", q ? q.usd : null); });
    draw(`n_${id}`, (el) => { const q = cur()?.(id); el.textContent = q ? n1(q.n, "zone", "zones") : "—"; });
    draw(`w_${id}`, (el) => { const q = cur()?.(id); el.textContent = q ? record(q.won, q.lost) : "—"; });
    draw(`v_${id}`, (el) => { const r = now(), u = cur() && r.span !== "all" ? usual() : null; el.textContent = u ? `average ${u.own === 1 ? "day " : `${u.own} days `}${short(u.f(id).usd)}` : ""; });
    draw(`b_${id}`, (el) => { const r = now(); el.textContent = ""; if (r.span === "all" || r.from <= per.D[0] || state() !== "ok") return; const p = per.period(r.span, per.step(r.from, -1)); el.textContent = `${r.span === "day" ? "day" : r.span} before ${money(sumOf(p.from, p.to)(id).usd)}`; });
  }
  draw("a_n", (el) => { const g = cur(); el.textContent = g ? count(g("taken").n + g("skipped").n) : "—"; });
  draw("a_t", (el) => { const g = cur(); el.textContent = g ? count(g("taken").n) : "—"; });
  draw("a_s", (el) => { const g = cur(); el.textContent = g ? count(g("skipped").n) : "—"; });
  draw("a_o", (el) => { const g = cur(); el.textContent = g ? count(g("skipped").never) : "—"; });
  draw("beside", (el) => { const u = pick.a === "avg" && state() === "ok" ? usual() : null; el.textContent = pick.a !== "avg" ? "Since 26 Oct" : u && u.own !== 1 ? `Average, ${u.own} days` : "Average day"; });
  draw("falls", (el) => {
    if (headState !== "ok" || !head) { hold(el, headState); (el.firstChild as El).style.gridColumn = "1 / -1"; return; } el.replaceChildren();
    const r = now(), [u, ut, h, ht] = head.falls[S.p][keyOf(r.span, r.to)] ?? [null, 0, null, 0], q = real(r.from, r.to), tile = (name: string, text: string, v: number | null, sub: string) => { const d = add(el, "div", null, "gc-tile"); add(d, "span", name); add(d, "span", text, `gc-big ${v == null ? "" : tone(v)}`); add(d, "span", sub, "gc-sub"); };
    tile("Deepest under the best balance", money(u), u, u != null && u < 0 ? pkt(ut) : ""); tile("Fall from its highest point", money(h), h, h != null && h < 0 ? `open profit counted, ${pkt(ht)}` : "");
    if (r.span === "day") { const w = per.period("week", r.to), z = real(w.from, r.to); tile("The week up to this day", money(z.usd), z.usd, nameOf(w)); tile("Losing days that week", String(z.days - z.won), null, `of ${z.days}`); }
    else { const D = Object.entries(booked()).filter(([d, v]) => d >= r.from && d <= r.to && v[0]).sort((a, b) => a[1][3] - b[1][3])[0] as [string, [number, number, number, number]] | undefined; tile("Worst day", D ? money(D[1][3]) : "—", D ? D[1][3] : null, D ? longDay(D[0]) : ""); tile("Losing days", String(q.days - q.won), null, `of ${q.days}`); }
  });
  draw("r_pf", (el) => { const q = cur()?.("taken"); el.textContent = !q || !q.lost || !q.loss ? "—" : (q.win / -q.loss).toFixed(2); el.classList.toggle("gc-up", !!q && !!q.lost && q.win > -q.loss); el.classList.toggle("gc-down", !!q && q.win < -q.loss); });
  draw("r_pfs", (el) => { el.textContent = "won for each $1 lost"; });
  draw("r_avg", (el) => { const q = cur()?.("taken"); el.replaceChildren(); if (!q || !(q.won + q.lost)) { el.textContent = "—"; return; } add(el, "span", q.won ? short(q.win / q.won) : "—", "gc-up"); el.append(" / "); add(el, "span", q.lost ? short(q.loss / q.lost) : "—", "gc-down"); });
  draw("r_avgs", (el) => { el.textContent = "for each taken zone"; });
  for (const [id, sign] of [["r_best", 1], ["r_worst", -1]] as const) { draw(id, (el) => { const g = cur(), b = g && best(g, sign); show(el, b ? money(b.usd) : "—", b ? b.usd : null); }); draw(`${id}s`, (el) => { const g = cur(), b = g && best(g, sign); el.textContent = b ? b.name : "none"; }); }
  draw("bucket", (el) => { el.textContent = now().span === "day" ? "hour of entry" : "day"; });
  const points = (): Pt[] => { const r = now(); return r.span === "day" ? hours(r.to) : series("day", r.from, r.to); };
  draw("p_curve", (el) => (state() === "ok" ? curve(el, points()) : hold(el))); draw("p_bars", (el) => (state() === "ok" ? columns(el, points(), "taken") : hold(el)));
  type Cell = Sum & { text?: string; usual?: boolean };
  const cell = (tr: El, q: Cell, k: string) => {
    const td = add(tr, "td", null, "num"); if (!q.n) { add(td, "span", "none", "gc-sub"); return; }
    if (q.text) add(td, "span", q.text, `gc-m ${tone(q.usd)}`); else amount(td, q.usd);
    add(td, "span", q.n % 1 ? `${q.n.toFixed(1)} zones` : n1(q.n, "zone", "zones"), "gc-sub"); add(td, "span", q.usual ? `${Math.round((100 * q.won) / (q.won + q.lost || 1))}% won` : record(q.won, q.lost), "gc-sub"); if (q.usual) return;
    if (k === "taken" ? q.none : q.none > q.never) add(td, "span", `${count(k === "taken" ? q.none : q.none - q.never)}${k === "taken" ? " open" : " no result yet"}`, "gc-sub"); if (q.never) add(td, "span", `${count(q.never)} never entered`, "gc-sub");
  };
  for (const k of ["taken", "skipped"]) draw(`t_${k}list`, (tb) => {
    if (state() !== "ok") return waiting(tb, 3); const r = now(), g = sumOf(r.from, r.to), u = pick.a === "avg" ? usual() : null, a: (id: string) => Cell = u ? (id) => ({ ...u.f(id), usual: true }) : sumOf(FIRST, per.last); tb.replaceChildren();
    for (const [name, id, cls] of [[`All ${k}`, k, "gc-tot"], ...[-1, 1].flatMap((d) => [[`All ${sideName(d)}s`, `${k}|${d}`, "gc-side"], ...plays().map((p) => [`${PLAYS[p]} ${sideName(d)}`, `${k}|${p}|${d}`, ""])])]) { const tr = add(tb, "tr", null, cls); add(tr, "td", name); cell(tr, g(id), k); cell(tr, a(id), k); }
  });
  draw("partlist", (tb) => { if (state() !== "ok") return waiting(tb, 3); tb.replaceChildren(); const r = now(), g = sumOf(r.from, r.to), a = sumOf(FIRST, per.last); for (const p of kind().parts ?? []) { const tr = add(tb, "tr"); add(tr, "td", PART_NAME[p]); cell(tr, g(`taken|part|${p}`), "taken"); cell(tr, a(`taken|part|${p}`), "taken"); } });

  // ---------- charts ----------
  const chart = (name: string, f: (el: El, d: (Period & Pt)[]) => void) => draw(name, (el) => { if (state() !== "ok") return el.tagName === "TBODY" ? waiting(el, 3) : hold(el); f(el, series(pick.c as Span, FIRST, per.last)); });
  chart("c_taken", (el, d) => columns(el, d, "taken", 200)); chart("c_skipped", (el, d) => columns(el, d, "skipped", 170)); chart("c_win", winLine); chart("c_curve", curve);
  chart("c_list", (tb, d) => { tb.replaceChildren(); for (const r of d.reverse()) { const tr = add(tb, "tr"); button(add(tr, "td"), r.name, "gc-day", () => { go(r.span, r.to); openTab("report", true); }); cell(tr, r.taken, "taken"); cell(tr, r.skipped, "skipped"); } });

  // ---------- what works ----------
  const range = (): Period => (pick.p === "all" ? per.period("all", per.last) : now()), chosen = () => { const r = range(); return state() === "ok" ? zonesOf(r.from, r.to).filter((z) => (z[4] === 1) === (pick.k === "taken") && (!pick.s || sideName(z[2]) === pick.s)) : null; };
  type Grp = { k: string; n: number; won: number; lost: number; usd: number };
  const group = (list: ZRow[], key: (z: ZRow) => string) => { const m = new Map<string, Grp>(); for (const z of list) { const k = key(z); let g = m.get(k); if (!g) m.set(k, (g = { k, n: 0, won: 0, lost: 0, usd: 0 })); g.n++; if (z[5] != null) { g.usd += z[5]; g[z[5] > 0 ? "won" : "lost"]++; } } return [...m.values()]; };
  const asBar = (g: Grp): Bar => ({ name: g.k, v: g.usd, sub: n1(g.n, "zone", "zones"), sub2: record(g.won, g.lost) }), LEAST: Record<Span, number> = { all: 30, month: 30, week: 10, day: 3 };
  for (const [name, sign] of [["best", 1], ["worst", -1]] as const) draw(name, (el) => {
    const z = chosen(), s = range().span; if (!z) return hold(el); if (s === "day") { el.replaceChildren(); add(el, "p", "One day is too short for a ranking. Choose Week, Month or All.", "gc-mute"); return; }
    const g = group(z, (r) => `${PLAYS[r[1]]} ${sideName(r[2])} ${chartName(S.p, r[3])}`).filter((x) => x.n >= LEAST[s]);
    bars(el, g.filter((x) => x.usd * sign > 0).sort((a, b) => sign * (b.usd - a.usd)).slice(0, 5).map(asBar), !g.length ? "Too few zones for a ranking." : sign > 0 ? "None made money." : "None lost money.");
  });
  draw("plays", (el) => { const z = chosen(); if (!z) return hold(el); const g = new Map(group(z, (r) => `${PLAYS[r[1]]} ${sideName(r[2])}`).map((x) => [x.k, x])); bars(el, [-1, 1].flatMap((d) => plays().flatMap((k) => g.get(`${PLAYS[k]} ${sideName(d)}`) ?? [])).map(asBar)); });
  const heat = (el: El, rows: string[], key: (z: ZRow) => string) => {
    const z = chosen(); el.replaceChildren(); if (!z) { add(add(el, "tr"), "td", "Loading…").className = "gc-mute"; return; }
    const cols = plays().filter((k) => PLAYS[k] !== "Breakout"), m = new Map(group(z, (r) => `${key(r)}|${r[1]}`).map((g) => [g.k, g])), every = new Map(group(z, key).map((g) => [g.k, g])), v = [...m.values()].map((g) => Math.abs(g.usd)).sort((a, b) => a - b), ref = v[Math.floor(v.length * 0.85)] || 1;
    const h = add(add(el, "thead"), "tr"); for (const t of ["", ...cols.map((k) => PLAYS[k]), "All"]) add(h, "th", t); const tb = add(el, "tbody");
    for (const k of rows.filter((r) => every.has(r))) {
      const tr = add(tb, "tr"); add(tr, "td", k);
      for (const p of [...cols, -1]) { const g = p >= 0 ? m.get(`${k}|${p}`) : every.get(k), td = add(tr, "td"); if (!g || !(g.won + g.lost)) { add(td, "span", "·", "gc-mute"); continue; }
        const c = add(td, "span", pick.m === "win" ? `${Math.round((100 * g.won) / (g.won + g.lost))}%` : short(pick.m === "per" ? g.usd / (g.won + g.lost) : g.usd));
        if (p >= 0) c.style.background = `color-mix(in srgb, var(${g.usd >= 0 ? "--up" : "--down"}) ${Math.round(8 + 40 * Math.min(1, Math.abs(g.usd) / ref))}%, transparent)`; else c.className = tone(g.usd); }
    }
  };
  draw("hchart", (el) => heat(el, S.p === "breakout" ? [7, 6, 5, 4, 3, 2, 1, 0, -1, -2].map((n) => chartName("breakout", n)) : CHARTS, (r) => chartName(S.p, r[3])));
  const DAYPARTS: [string, number, number][] = [["05–09", 5, 9], ["09–18", 9, 18], ["18–24", 18, 24], ["00–05", 0, 5]];
  draw("hhour", (el) => (pick.h === "parts" ? heat(el, DAYPARTS.map((p) => p[0]), (r) => { const h = Number(hourOf(r[0])); return DAYPARTS.find(([, a, b]) => h >= a && h < b)![0]; }) : heat(el, dayHours(range().to).map((h) => `${h}:00`), (r) => `${hourOf(r[0])}:00`)));

  // ---------- the skip rules ----------
  type Miss = Sum & { missed: number; avoided: number }; type Rl = { name: string; line: string; site: Set<string>; script: boolean; d: Miss; s: Miss };
  const rules = () => {
    const m0 = mine(), r = now(), m = new Map<string, Rl>(), z = (): Miss => ({ ...blank(), missed: 0, avoided: 0 }); if (!m0) return null;
    for (const [day, l] of m0.days) for (const x of l) {
      if (x[4] === 1) continue; const why = reasonOf(x), u = rule(why); let g = m.get(u.name); if (!g) m.set(u.name, (g = { ...u, site: new Set(), script: true, d: z(), s: z() })); if (why) g.site.add(why); if (x[4] === 2) g.script = false;
      for (const q of day >= r.from && day <= r.to ? [g.d, g.s] : [g.s]) { addTo(q, x[5], x[4] === 0); if (x[5] != null) { if (x[5] > 0) q.missed += x[5]; else q.avoided -= x[5]; } }
    }
    return [...m.values()].sort((a, b) => Math.abs(b.d.usd) - Math.abs(a.d.usd) || Math.abs(b.s.usd) - Math.abs(a.s.usd));
  };
  draw("rulebars", (el) => { const d = rules(), p = pick.r as "d" | "s"; if (!d) return hold(el); bars(el, d.filter((g) => g[p].won + g[p].lost).sort((a, b) => a[p].usd - b[p].usd).map((g) => ({ name: g.name, v: -g[p].usd, text: saved(-g[p].usd), sub: `avoided ${short(-g[p].avoided)}`, sub2: `missed ${short(g[p].missed)}` })), "None in this period."); });
  for (const [name, script] of [["r_rule", false], ["r_script", true]] as const) draw(name, (tb) => {
    const d = rules(); if (!d) return waiting(tb, 3); const l = d.filter((g) => g.script === script); tb.replaceChildren(); if (!l.length) return emptyRow(tb, 3, "None.");
    for (const g of l) {
      const n = add(add(tb, "tr"), "td", null, "gc-rule") as HTMLTableCellElement; n.colSpan = 3; add(n, "b", g.name); if (g.line) add(n, "span", g.line, "gc-sub gc-line");
      const tr = add(tb, "tr"), own = [...g.site].filter((x) => x !== g.name); add(tr, "td", own.length ? `On the site: ${own.slice(0, 2).join(", ")}${own.length > 2 ? ` and ${own.length - 2} more` : ""}` : "", "gc-mute gc-code"); for (const p of ["d", "s"] as const) cell(tr, { ...g[p], text: saved(-g[p].usd), usd: -g[p].usd }, "skipped");
    }
  });

  // ---------- switches ----------
  type SwLine = { item: SwItem; now: SwRow | null; all: SwRow | null }; const moved = (r: SwRow | null) => (r ? r[6] + r[7] + r[8] : 0), worth = (r: SwRow | null) => (r ? r[0] - r[1] : null);
  const board = (): SwLine[] | null => { if (S.p === "breakout") return []; const f = sw[S.p]; if (!f) return null; const r = now(), a = f.per[keyOf(r.span, r.to)] ?? {}, b = f.per.all ?? {}; return f.items.map((item) => ({ item, now: a[item.k] ?? null, all: b[item.k] ?? null })).sort((x, y) => Number(y.item.now) - Number(x.item.now) || Math.abs(worth(y.now) ?? 0) - Math.abs(worth(x.now) ?? 0) || Math.abs(worth(y.all) ?? 0) - Math.abs(worth(x.all) ?? 0)); };
  const active = (s: SwLine) => moved(s.now) + moved(s.all) > 0, listed = (d: SwLine[]) => d.filter((s) => active(s) && (!swShow || (swShow === "on") === s.item.now)), swLoad = (): Load => (S.p === "breakout" ? "ok" : sw[S.p] ? "ok" : swState[S.p] ?? "loading");
  draw("swbars", (el) => { const d = board(), f = pick.w === "today" ? "now" : "all"; if (!d) return hold(el, swLoad()); bars(el, listed(d).filter((s) => Math.abs(worth(s[f]) ?? 0) >= 0.5).sort((a, b) => worth(b[f])! - worth(a[f])!).map((s) => ({ name: s.item.name, v: worth(s[f])!, sub: s.item.now ? "on" : "off" })), "No switch made a difference."); });
  draw("cards", (el) => {
    const d = board(); if (!d) return hold(el, swLoad()); el.replaceChildren();
    if (S.p === "breakout") { add(el, "p", "Golden Breakout has no switches. A breakout is taken with five points or more and the H1 trend on its side. Skips shows what these two conditions save or cost.", "gc-mute"); return; }
    const l = listed(d), r0 = now(), title = r0.span === "day" && r0.to === today() ? todayName() : nameOf(r0); if (!l.length) add(el, "p", "None.", "gc-mute");
    for (const s of l) {
      const card = add(el, "div", null, "gc-sw"), h = add(card, "div", null, "gc-swh"); add(h, "span", s.item.name); add(h, "span", s.item.now ? "on" : "off", `gc-pill${s.item.now ? " gc-is-on" : ""}`);
      const two = add(card, "div", null, "gc-row gc-c2"); for (const [name, r] of [[title, s.now], ["Since 26 Oct", s.all]] as [string, SwRow | null][]) { const b = add(two, "div", null, "gc-half"); add(b, "span", name, "gc-sub"); if (!r) { add(b, "span", "not worked out yet", "gc-sub"); continue; } amount(b, worth(r)); add(b, "span", `${count(r[6])} skipped`, "gc-sub"); add(b, "span", `${count(r[7])} taken`, "gc-sub"); add(b, "span", `${count(r[8])} changed`, "gc-sub"); }
      const foot = add(card, "div", null, "gc-foot"); add(foot, "span", "Since 26 Oct"); add(foot, "b", "with"); add(foot, "b", "without"); if (s.all) for (const [t, a, b] of [["Fall from the highest point", s.all[2], s.all[3]], ["Worst day", s.all[4], s.all[5]]] as [string, number, number][]) { add(foot, "span", t); add(foot, "b", money(a), tone(a)); add(foot, "b", money(b), tone(b)); }
    }
  });
  draw("idle", (el) => { const d = board(); el.textContent = d ? d.filter((x) => !active(x)).map((x) => `${x.item.name} (${x.item.now ? "on" : "off"})`).join(" · ") || "None." : "—"; });
  draw("changenote", (el) => {
    const r = now(), d = SW_P[S.p] ? (sw[S.p]?.log ?? []).filter((x) => { const t = tradingDayOf(Date.parse(x.at)); return t >= r.from && t <= r.to; }) : []; el.style.display = d.length ? "" : "none"; if (!d.length) { el.textContent = "—"; return; }
    const l = d.slice(0, 12).map((x) => { const m = Math.floor(Date.parse(x.at) / 60000); return `${x.what} ${x.on ? "on" : "off"}, ${dm(iso(m).slice(0, 10))} ${clock(m)} PKT`; }); el.textContent = `Switched in this period: ${l.join("; ")}${d.length > 12 ? ` and ${d.length - 12} more` : ""}. The figures of the period count these switches from its first minute, so not all of it was traded.`;
  });
  draw("swwait", (el) => { const s = swLoad(); el.style.display = s === "ok" ? "none" : ""; el.textContent = s === "ok" ? "—" : waitText(s); });

  // ---------- every zone ----------
  const picked = () => {
    const m = mine(), r = now(), v = (id: string) => one<HTMLSelectElement>(id)?.value ?? "", st = v("#gc-status"), pl = v("#gc-play"), sd = v("#gc-side"), rs = v("#gc-res"); if (!m) return null; const out: [string, ZRow][] = [];
    for (const [d, l] of m.days) if (d >= r.from && d <= r.to) for (const x of l) if ((!st || (st === "Taken" ? x[4] === 1 : st === "Skipped" ? x[4] !== 1 : x[4] === (st === "Refused by a rule" ? 2 : 0))) && (!pl || PLAYS[x[1]] === pl) && (!sd || sideName(x[2]) === sd) && (!rs || (rs === "none" ? x[5] == null : x[5] != null && (rs === "win" ? x[5] > 0 : x[5] <= 0)))) out.push([d, x]);
    return out;
  };
  draw("shown", (el) => { const d = picked(); el.textContent = d ? count(d.length) : "—"; });
  draw("shown_usd", (el) => { const d = picked(), v = d ? d.reduce((t, [, x]) => t + (x[5] ?? 0), 0) : null; show(el, money(v), v); });
  draw("zonelist", (tb) => {
    const d = picked(), span = now().span; if (!d) return waiting(tb, 3); tb.replaceChildren(); const more = one("#more"); if (more) more.style.display = d.length > limit ? "" : "none"; if (!d.length) return emptyRow(tb, 3, "Nothing matches.");
    for (const [day, r] of d.sort((a, b) => b[1][0] - a[1][0]).slice(0, limit)) {
      const tr = add(tb, "tr"), t = add(tr, "td", clock(r[0]), "gc-nw"); if (span !== "day") add(t, "span", dm(day), "gc-sub");
      const z = add(tr, "td", `${PLAYS[r[1]]} ${r[1] === 7 ? "" : `${chartName(S.p, r[3])} `}${sideName(r[2])}`), part = PART[r[8]]; add(z, "span", r[4] === 1 ? `Taken${part && part !== "Grid" ? `, ${part}${part === "Test" ? " list" : part === "Breakout" ? "" : " signal"}` : ""}` : `Skipped: ${rule(reasonOf(r)).name}`, "gc-mute").style.display = "block";
      const c = add(tr, "td", null, "num"); if (r[5] == null) add(c, "span", r[4] === 1 ? "open" : r[4] === 0 ? "never entered" : "no result yet", "gc-sub"); else amount(c, r[5]);
      add(c, "span", `${r[6].toFixed(2)} lots`, "gc-sub"); if (r[5] != null && r[4] !== 1 && !kind().exact && r[9] !== 1) add(c, "span", "estimate", "gc-sub");
    }
  });

  // ---------- the total check ----------
  let last: { k: unknown[]; out: CheckOut } | null = null;
  const checkNow = (): CheckOut | null => {
    const m = mine(), f = sw[S.p]; if (!m || !texts || (S.p !== "breakout" && !f && swState[S.p] !== "error")) return null; const k = [m, f, texts]; if (last && last.k.every((x, i) => x === k[i])) return last.out;
    const out = runCheck({ p: S.p, per, today: today(), first: FIRST, days: m.days, ruleOf: (r) => rule(reasonOf(r)).name, booked: booked(), tests: texts.tests, gaps: head!.gaps, sw: S.p === "breakout" ? [] : f ? f.items.flatMap((item) => (f.per.all?.[item.k] ? [{ item, row: f.per.all[item.k] }] : [])) : null });
    last = { k, out }; return out;
  };
  const checkLoad = (): Load => (state() !== "ok" ? state() : "loading");
  /** the check to show: as it was kept on the evening of the chosen day, else the one of now */
  const checkShown = (): { out: CheckOut | null; kept: KeptCheck | null; none: string } => {
    const r = now(), t = today(), d = r.to; if (d >= t && openDay()) return { out: checkNow(), kept: null, none: "" }; const k = `${S.p}|${d}`, c = checks.get(k);
    if (!c) { checks.set(k, "loading"); void api<KeptCheck>(`what=check&p=${S.p}&day=${d}`).then((x) => checks.set(k, x), () => checks.set(k, "none")).then(() => run()); return { out: null, kept: null, none: "" }; }
    return c === "loading" ? { out: null, kept: null, none: "" } : c === "none" ? { out: checkNow(), kept: null, none: d } : { out: c.out, kept: c, none: "" };
  };
  draw("checkday", (el) => { const c = checkShown(); el.style.display = c.kept || c.none ? "" : "none"; el.textContent = c.kept ? `As it was after the close of ${longDay(c.kept.day)}.` : c.none ? `No check was kept for ${longDay(c.none)}. This is the check of now.` : "—"; });
  for (const [name, f, none] of [["ck_must", "must", "Nothing."], ["ck_maybe", "maybe", "Nothing passes the bar."], ["ck_watch", "watch", "Nothing."], ["ck_good", "good", "Nothing yet."]] as [string, "must" | "maybe" | "watch" | "good", string][]) draw(name, (el) => {
    const a = checkShown().out; if (!a) return hold(el, checkLoad()); el.replaceChildren(); if (a.switches == null && f !== "watch") add(el, "p", "The switch figures could not be read.", "gc-mute"); if (!a[f].length) add(el, "p", none, "gc-mute");
    for (const l of a[f]) { const [title, why, next] = l.map((y) => y.replace(/−\$/g, "−\u2060$")) as Line3, i = add(el, "div", null, "gc-item"); add(i, "b", title); add(i, "p", why); if (next) add(i, "p", next, "gc-mute gc-next"); }
  });
  draw("checksum", (el) => {
    const a = checkShown().out; el.replaceChildren(); if (!a) { el.textContent = waitText(checkLoad()); return; }
    add(el, "b", `${n1(a.must.length, "thing", "things")} must be done`); el.append(" and "); add(el, "b", `${n1(a.maybe.length, "thing is", "things are")} worth considering`); el.append(`. Checked: ${count(a.n)} zones, ${n1(a.looked, "combination", "combinations")}${a.switches ? `, ${a.switches} switches` : ""}. `);
    el.append(a.found ? `${n1(a.found, "combination passes", "combinations pass")} the bar; luck alone would give about ${Math.round(a.luck)}. So treat ${a.found === 1 ? "it" : "them"}${a.found > 2 * a.luck ? " as real until a test says otherwise." : " as a lead, not as proof."}` : "No combination passes the bar, so no new switch stands out.");
  });
  // on the overview the check is worked out only after the page stands
  let idleAsked = false;
  draw("checkline", (el) => { const m = mine(), done = last && last.k[0] === m; if (!done) { el.textContent = "—"; if (m && texts && !idleAsked && (S.p === "breakout" || swLoad() !== "loading")) { idleAsked = true; setTimeout(() => { idleAsked = false; if (!dead && checkNow()) run("checkline"); }, 60); } return; } const a = last!.out; el.textContent = `${a.must.length} to do, ${a.maybe.length} to consider`; });

  // ---------- tests and findings ----------
  const send = async (body: object, note: El) => { note.textContent = "Saving…"; try { const r = await fetch("/api/compass", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = (await r.json()) as { error?: string }; if (!r.ok) throw new Error(j.error); note.textContent = "Saved."; await loadTexts(); } catch (e) { note.textContent = e instanceof Error && e.message ? e.message : "It could not be saved."; } };
  const field = (f: El, name: string, label: string, v = "", area = false, choice?: string[]) => { const l = add(f, "label", label), i = add(l, area ? "textarea" : choice ? "select" : "input") as HTMLInputElement; for (const c of choice ?? []) (i as unknown as HTMLSelectElement).append(new Option(c || "—", c)); i.name = name; i.value = v; return i; };
  draw("testcards", (el) => {
    el.replaceChildren(); if (!texts) { add(el, "p", waitText("loading"), "gc-mute"); return; } const l = [...texts.tests].sort((a, b) => b.order - a.order); if (!l.length) add(el, "p", "No test is written down yet.", "gc-mute");
    for (const t of l) {
      const card = add(el, "div", null, "gc-sw"), h = add(card, "div", null, "gc-swh"); h.style.flex = "none"; add(h, "span", t.title); add(h, "span", t.state, `gc-pill${t.state === "on" ? " gc-is-on" : t.state === "on paper" ? " gc-is-paper" : ""}`); add(card, "p", t.what, "gc-mute");
      const b = [...t.blocks.map((x) => ({ ...x, ten: false })), ...(t.ten == null ? [] : [{ name: "10 weeks", v: t.ten, ten: true }])].filter((x) => Number.isFinite(x.v));
      if (b.length) { const max = Math.max(...b.map((x) => Math.abs(x.v))) || 1, row = add(card, "div", null, "gc-blk"); for (const x of b) { const c = add(row, "div"); add(c, "b", `${x.v > 0 ? "+" : x.v < 0 ? "−" : ""}${t.unit === "points" ? `${Math.abs(x.v)} pt` : `$${Math.abs(x.v)}k`}`, tone(x.v * 1000)); const box = add(c, "div", null, "gc-col"), i = add(box, "i"); if (x.ten) { box.style.background = "var(--gsoft)"; box.style.outline = "1px solid var(--gline)"; } i.style.height = `${Math.max(2, (46 * Math.abs(x.v)) / max)}%`; i.style[x.v >= 0 ? "bottom" : "top"] = "50%"; i.style.background = `var(${x.v >= 0 ? "--up" : "--down"})`; add(c, "span", x.name); } }
      add(card, "p", t.verdict).style.fontWeight = "700"; if (t.note) add(card, "p", t.note, "gc-mute"); if (texts.may) button(card, "Change", "gc-lite", () => testForm(t));
    }
  });
  const testForm = (t?: TestCard) => {
    const el = one('[data-draw="testform"]'); if (!el) return; el.replaceChildren(); const f = add(el, "div", null, "gc-card gc-form"); add(f, "h3", t ? "Change this test" : "A new test");
    const i = { order: field(f, "order", "Order (the highest first)", String(t?.order ?? (texts ? Math.max(0, ...texts.tests.map((x) => x.order)) + 1 : 1))), title: field(f, "title", "Title", t?.title), state: field(f, "state", "State", t?.state ?? "off", false, ["on", "off", "on paper"]), what: field(f, "what", "What it does", t?.what, true), blocks: field(f, "blocks", "Results of the older years, one a line: name = number (thousands of dollars, or points)", t?.blocks.map((b) => `${b.name} = ${b.v}`).join("\n"), true), ten: field(f, "ten", "The ten weeks", t?.ten == null ? "" : String(t.ten)), unit: field(f, "unit", "Unit", t?.unit ?? "money", false, ["money", "points"]), verdict: field(f, "verdict", "Verdict", t?.verdict, true), note: field(f, "note", "Note", t?.note, true), switch: field(f, "switch", "Switch it belongs to (its short name)", t?.switch), rule: field(f, "rule", "Skip rule it belongs to (its plain name)", t?.rule), decided: field(f, "decided", "Decided position", t?.decided, false, ["", "on", "off"]) };
    const note = document.createElement("p"); note.className = "gc-mute"; button(f, "Save", "gc-btn gc-on", () => void send({ kind: "test", id: t?.id, ...Object.fromEntries(Object.entries(i).map(([k, x]) => [k, x.value])) }, note)); if (t) button(f, "Delete this test", "gc-btn", () => { if (confirm(`Delete the test "${t.title}"?`)) void send({ kind: "test", id: t.id, gone: true }, note); }); f.appendChild(note); el.scrollIntoView({ block: "start" });
  };
  draw("testform", (el) => { if (!texts?.may) { el.replaceChildren(); return; } if (!el.firstChild) button(el, "Add a test", "gc-btn", () => testForm()); });
  draw("note", (el) => { const n = texts?.findings.find((x) => x.day === now().to), e = one("#nonote"); el.replaceChildren(); if (e) e.hidden = !texts || !!n; if (!n) return; add(el, "h3", n.headline); if (n.text) add(el, "div", n.text, "gc-note"); if (n.by) add(el, "p", `Checked by ${n.by}`, "gc-mute"); });
  let noteDay = "";
  draw("noteform", (el) => {
    if (!texts?.may) { el.replaceChildren(); noteDay = ""; return; } const d = now().to; if (noteDay === d && el.firstChild) return; noteDay = d; el.replaceChildren(); const n = texts.findings.find((x) => x.day === d), f = add(el, "div", null, "gc-card gc-form"); add(f, "h3", `Write for ${longDay(d)}`);
    const h = field(f, "headline", "Headline", n?.headline), t = field(f, "text", "Text", n?.text, true), b = field(f, "by", "Checked by", n?.by), note = document.createElement("p"); note.className = "gc-mute"; button(f, "Save", "gc-btn gc-on", () => void send({ kind: "finding", day: d, headline: h.value, text: t.value, by: b.value }, note)); f.appendChild(note);
  });

  // ---------- start ----------
  let shown = "overview"; const before = () => { shown = all(".gc-sec").find((s) => !s.hidden)?.id ?? "overview"; for (const s of all(".gc-sec")) s.hidden = false; run(); }, after = () => openTab(shown);
  let width = innerWidth; const resize = () => { if (innerWidth !== width) { width = innerWidth; run(); } }, wake = () => { if (!document.hidden) tick(); };
  let lastTick = Date.now(), swAt = 0; const tick = () => { if (document.hidden || Date.now() - lastTick < 20000) return; lastTick = Date.now(); void loadHead(); if (Date.now() - swAt > 5 * 60000) { swAt = Date.now(); if (sw[S.p]) void loadSw(S.p); } };
  addEventListener("beforeprint", before); addEventListener("afterprint", after); addEventListener("resize", resize); document.addEventListener("visibilitychange", wake); const timer = setInterval(tick, 60000);
  const tab = location.hash.slice(1); if (all("[data-tab]").some((b) => b.dataset.tab === tab)) openTab(tab); else run();
  void loadHead().then(() => { if (dead) return; swAt = Date.now(); void loadTexts(); void loadSw(S.p); });
  return () => { dead = true; clearInterval(timer); removeEventListener("beforeprint", before); removeEventListener("afterprint", after); removeEventListener("resize", resize); document.removeEventListener("visibilitychange", wake); };
}
