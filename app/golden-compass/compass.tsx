"use client";
// Golden Compass (31 Dec, team note): for each strategy and every day, week and month the zones taken and skipped, what came of them, and which
// rules and switches earn money. The fixed part stands in markup.ts, view.ts fills it.
import { useEffect, useRef } from "react";
import SiteNav from "../site-nav";
import { MARKUP } from "./markup";
import { mountCompass } from "./view";
import "./compass.css";

export default function Compass() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; el.innerHTML = `<div class="gc-in">${MARKUP}</div>`; const off = mountCompass(el); return () => { off(); el.replaceChildren(); }; }, []);
  return <main className="gc-main">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" precedence="default" />
    <SiteNav />
    <div className="gc" data-gd="light" ref={ref} />
  </main>;
}
