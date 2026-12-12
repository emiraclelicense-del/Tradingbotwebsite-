"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// Alexior Research: strategies to study - name, YouTube link, explanation (table research_strategies).
// Everyone can read; adding / editing / deleting needs the admin login (same as the Dashboard).

type Item = { id: string; name: string; youtube_url: string | null; explanation: string; created_at: string; updated_at: string };

// video id of a YouTube link (watch?v=, youtu.be/, /shorts/, /embed/, /live/), null when it is not one
function youtubeId(link: string | null) {
  if (!link) return null;
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "music.youtube.com") {
      id = u.searchParams.get("v");
      const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/?]+)/);
      if (!id && m) id = m[2];
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch { return null; }
}
const okLink = (link: string) => { try { const u = new URL(link); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; } };
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default function ResearchPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});

  async function load() {
    setLoading(true);
    const [{ data, error: loadError }, { data: { session } }] = await Promise.all([
      supabase.from("research_strategies").select("*").order("created_at", { ascending: false }),
      supabase.auth.getSession(),
    ]);
    setIsAdmin(Boolean(session));
    if (loadError) setError(/relation|does not exist|schema cache/i.test(loadError.message) ? "The research table is not set up yet: run the Alexior Research block of supabase-schema.sql in the Supabase SQL Editor." : loadError.message);
    else { setItems((data ?? []) as Item[]); setError(""); }
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((it) => it.name.toLowerCase().includes(q) || it.explanation.toLowerCase().includes(q)) : items;
  }, [items, query]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: String(data.get("email")), password: String(data.get("password")) });
    if (loginError) { setError(loginError.message); return; }
    setIsAdmin(true); setLoginOpen(false); setError("");
  }
  async function signOut() { await supabase.auth.signOut(); setIsAdmin(false); setShowForm(false); setEditing(null); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const link = String(data.get("youtube") ?? "").trim();
    const explanation = String(data.get("explanation") ?? "").trim();
    if (!name) { setError("Strategy name is required."); return; }
    if (link && !okLink(link)) { setError("The YouTube link must start with https://"); return; }
    setSaving(true);
    const row = { name, youtube_url: link || null, explanation, updated_at: new Date().toISOString() };
    const { error: saveError } = editing
      ? await supabase.from("research_strategies").update(row).eq("id", editing.id)
      : await supabase.from("research_strategies").insert(row);
    setSaving(false);
    if (saveError) { setError(saveError.message); return; }
    setShowForm(false); setEditing(null); setError("");
    await load();
  }

  async function remove(it: Item) {
    if (!confirm(`Delete "${it.name}"?`)) return;
    const { error: deleteError } = await supabase.from("research_strategies").delete().eq("id", it.id);
    if (deleteError) { setError(deleteError.message); return; }
    await load();
  }

  function startEdit(it: Item) { setEditing(it); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" }); }

  return <main>
    <SiteNav />
    <section className="hero"><div className="hero-copy"><div className="hero-top"><p className="eyebrow">STRATEGY LIBRARY</p><div className="hero-actions">
      <button className="primary" onClick={() => isAdmin ? (setEditing(null), setShowForm((v) => !v)) : setLoginOpen(true)}>{isAdmin ? (showForm ? "Close form" : "+ Add strategy") : "Admin Login"}</button>
    </div></div><h1>Alexior <span>Research</span></h1><p className="subhead">Strategies to study: the idea, the video, the explanation.</p></div></section>

    {error && <p className="notice">{error}</p>}
    {loginOpen && <section className="login-card"><h2>Admin sign in</h2><form onSubmit={signIn}><input name="email" type="email" placeholder="Email" required /><input name="password" type="password" placeholder="Password" required /><button className="primary">Sign in</button></form></section>}
    {isAdmin && <button className="signout" onClick={signOut}>Sign out of admin</button>}

    {isAdmin && showForm && <section className="form-card research-form">
      <h2>{editing ? "Edit strategy" : "Add strategy"}</h2>
      <form key={editing?.id ?? "new"} onSubmit={save}>
        <label>Strategy name<input name="name" defaultValue={editing?.name} placeholder="e.g. London Breakout" required /></label>
        <label>YouTube link<input name="youtube" type="url" defaultValue={editing?.youtube_url ?? ""} placeholder="https://www.youtube.com/watch?v=..." /></label>
        <label className="research-wide">Explanation of the strategy<textarea name="explanation" defaultValue={editing?.explanation} rows={10} placeholder="Entry, stop, target, time of day, filters, notes ..." /></label>
        <div className="research-actions"><button className="primary submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add strategy"}</button>{editing && <button type="button" className="research-cancel" onClick={() => { setEditing(null); setShowForm(false); }}>Cancel</button>}</div>
      </form>
    </section>}

    <section className="table-card research-card">
      <div className="table-title"><h2>Strategies</h2><span>{loading ? "Loading…" : `${shown.length} of ${items.length}`}</span></div>
      <div className="research-search"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or explanation…" /></div>
      {!loading && shown.length === 0 && <p className="empty">{items.length ? "No strategy matches the search." : "No strategies yet."}</p>}
      <div className="research-list">
        {shown.map((it) => {
          const vid = youtubeId(it.youtube_url);
          const long = it.explanation.length > 600;
          const full = open[it.id] || !long;
          return <article key={it.id} className="research-item">
            <div className="research-head">
              <div><h3>{it.name}</h3><span className="research-date">Added {dateText(it.created_at)}{it.updated_at !== it.created_at ? ` · updated ${dateText(it.updated_at)}` : ""}</span></div>
              {isAdmin && <div className="research-admin"><button className="edit" onClick={() => startEdit(it)}>Edit</button><button className="delete" onClick={() => remove(it)} aria-label={`Delete ${it.name}`}>×</button></div>}
            </div>
            <div className={vid ? "research-body with-video" : "research-body"}>
              {vid && <div className="research-video"><iframe src={`https://www.youtube-nocookie.com/embed/${vid}`} title={it.name} loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>}
              <div className="research-text">
                {it.youtube_url && <a className="research-link" href={it.youtube_url} target="_blank" rel="noopener noreferrer">▶ {it.youtube_url}</a>}
                {it.explanation ? <p className="research-expl">{full ? it.explanation : it.explanation.slice(0, 600) + "…"}</p> : <p className="research-expl muted">No explanation yet.</p>}
                {long && <button className="research-more" onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}>{open[it.id] ? "Show less" : "Read more"}</button>}
              </div>
            </div>
          </article>;
        })}
      </div>
    </section>
  </main>;
}
