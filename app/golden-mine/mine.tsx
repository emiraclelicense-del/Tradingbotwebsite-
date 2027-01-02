"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import SiteNav from "../site-nav";
import type { Save } from "./store";
import "./mine.css";

type Door = { in: boolean; /** every visitor may see the page */ open?: boolean; login?: boolean; ready?: boolean; saves?: Save[]; key?: string | null; error?: string };
const pkt = (iso: string) => { const d = new Date(Date.parse(iso) + 5 * 3600e3); return Number.isNaN(d.getTime()) ? "" : `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}, ${d.toISOString().slice(11, 16)}`; };
const ask = async (body?: unknown): Promise<Door & { ok?: boolean }> => {
  const r = await fetch("/golden-mine/door", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" } : { cache: "no-store" });
  return r.json();
};

export default function Mine() {
  const [door, setDoor] = useState<Door | null>(null), [code, setCode] = useState<string | null>(null), [codeOk, setCodeOk] = useState(true);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [panel, setPanel] = useState(false), [owner, setOwner] = useState(false), [seen, setSeen] = useState(0);

  const load = useCallback(() => ask().then(setDoor, () => setMsg("The page does not answer. Please try again.")), []);
  useEffect(() => {
    // the set-up link carries its code behind the #, which no server log ever sees
    const c = /^#setup=([\w-]{32,})$/.exec(location.hash)?.[1];
    if (c) { setCode(c); history.replaceState(null, "", location.pathname); ask({ do: "setup", look: true, code: c }).then((r) => setCodeOk(!!r.ok), () => undefined); }
    // while every visitor sees the page, its owner signs in at /golden-mine#owner (for the saves and the connector)
    const own = () => setOwner(location.hash === "#owner"); own(); addEventListener("hashchange", own);
    void load(); return () => removeEventListener("hashchange", own);
  }, [load]);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setMsg("");
    try { const r = await ask(body); if (r.error) setMsg(r.error); else { setDoor(r); return true; } } catch { setMsg("The page does not answer. Please try again."); } finally { setBusy(false); }
    return false;
  }
  async function signIn(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (await send({ do: "in", password: String(new FormData(e.currentTarget).get("password") ?? "") }) && owner) { setOwner(false); setPanel(true); history.replaceState(null, "", location.pathname); } }
  async function setUp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget), p = String(d.get("password") ?? "");
    if (p !== String(d.get("again") ?? "")) { setMsg("The two passwords are not the same."); return; }
    if (await send({ do: "setup", code, password: p })) { setCode(null); setPanel(true); }
  }
  async function back(s: Save) { if (confirm(`Go back to ${s.path} of ${pkt(s.from)} PKT? The file in use now is kept as a save.`) && await send({ do: "back", id: s.id })) setSeen((n) => n + 1); }
  const address = door?.key ? `${typeof location === "undefined" ? "" : location.origin}/api/mcp?key=${door.key}` : "";

  return <main className="gmi">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" precedence="default" />
    <div className="gmi-top"><SiteNav />
      {door?.in && !code && <div className="gmi-bar"><button type="button" aria-expanded={panel} onClick={() => { if (!panel) void load(); setPanel(!panel); }}>{panel ? "Back to the page" : "Saves and connector"}</button><button type="button" disabled={busy} onClick={() => { setPanel(false); void send({ do: "out" }); }}>Sign out</button></div>}
    </div>
    {msg && <p className="gmi-msg" role="alert">{msg}</p>}
    {!door ? !msg && <p className="gmi-wait">loading…</p>
      : code ? <section className="gmi-card"><h1>Golden Mine</h1>{codeOk ? <><p>Choose your own password for this page. Only this password opens it.</p>
        <form onSubmit={setUp}><input type="text" name="username" autoComplete="username" defaultValue="golden-mine" readOnly hidden /><label>New password, at least 10 characters<input name="password" type="password" minLength={10} maxLength={200} autoComplete="new-password" required autoFocus /></label><label>The same password again<input name="again" type="password" minLength={10} maxLength={200} autoComplete="new-password" required /></label><button type="submit" disabled={busy}>Save and open</button></form></>
        : <><p>This set-up link was used already or is too old. Please ask for a new one.</p><button type="button" onClick={() => setCode(null)}>To the sign-in</button></>}</section>
      : !door.in && (!door.open || owner) ? <section className="gmi-card"><h1>Golden Mine</h1><p>{door.open ? "For the owner of this page: the saves and the connector." : "This page is private."}</p>
        {door.login && <form onSubmit={signIn}><input type="text" name="username" autoComplete="username" defaultValue="golden-mine" readOnly hidden /><label>Password<input name="password" type="password" maxLength={200} autoComplete="current-password" required autoFocus /></label><button type="submit" disabled={busy}>{busy ? "one moment…" : "Open"}</button></form>}</section>
      : door.in && panel ? <div className="gmi-panel">
        <section><h2>Saves</h2><p>Each time a file of this page is replaced, the version before it is kept here. The last 50. Times in PKT.</p>
          {door.saves?.length ? <ul>{door.saves.map((s) => <li key={s.id}><div><b>{s.path}</b><span>version of {pkt(s.from)}{s.fromNote ? `: ${s.fromNote}` : ""}</span><span>replaced {pkt(s.at)}{s.note ? `: ${s.note}` : ""}</span></div><button type="button" disabled={busy} onClick={() => void back(s)}>Go back to this one</button></li>)}</ul> : <p>No save yet.</p>}</section>
        <section><h2>Connector for your own Claude sessions</h2><p>This address is the Alexior connector with the two tools of this page, weeks_page_read and weeks_page_write. Please keep it for yourself: who has it can change the files of this page. Every other tool only reads.</p>
          {address ? <><input readOnly value={address} aria-label="Connector address" onFocus={(e) => e.currentTarget.select()} /><div className="gmi-two"><button type="button" onClick={() => { navigator.clipboard.writeText(address).then(() => setMsg("The address is copied."), () => setMsg("Please mark the address and copy it by hand.")); }}>Copy</button><button type="button" disabled={busy} onClick={() => { if (confirm("Make a new address? The one of now stops working at once.")) void send({ do: "key" }); }}>New address</button></div></> : <button type="button" disabled={busy} onClick={() => void send({ do: "key" })}>Make the address</button>}</section>
      </div>
      : door.ready ? <iframe key={seen} className="gmi-page" src="/golden-mine/files/index.html" title="Golden Mine" />
      : <section className="gmi-card"><h1>Golden Mine</h1><p>The files of this page are not on the server yet.</p></section>}
  </main>;
}
