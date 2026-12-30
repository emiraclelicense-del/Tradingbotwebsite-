"use client";
// 30 Dec: a page that stops on an error says so and starts again by itself (once a minute at most); before, it stayed half drawn
import { useEffect } from "react";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error); let last = 0; try { last = Number(sessionStorage.getItem("reload-at")) || 0; } catch { /* */ }
    if (Date.now() - last < 60000) return; try { sessionStorage.setItem("reload-at", String(Date.now())); } catch { return; }
    window.location.reload();
  }, [error]);
  return <main style={{ padding: 32, fontFamily: "system-ui, sans-serif" }}><h1 style={{ fontSize: 20 }}>This page stopped on an error</h1><p>It is loaded again by itself. If this text stays, press the button.</p>
    <p><button type="button" onClick={() => reset()}>Try again</button> <button type="button" onClick={() => window.location.reload()}>Load the page again</button></p></main>;
}
