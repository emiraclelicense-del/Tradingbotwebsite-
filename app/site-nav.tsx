"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AlertBar from "./alert-bar";

const LINKS = [
  { href: "/", label: "Golden Dashboard" },
  { href: "/trade-results", label: "Trade Results" },
  { href: "/trade-history", label: "Trade History" },
  { href: "/tv-history", label: "Touch & Go (All OBs)" },
  // Bounce Back (/bounce-history) and Bounce Schedule (/schedule-history) are hidden from the menu; the pages still work by URL
  { href: "/gate-history", label: "Golden Gate" },
  { href: "/golden-demos", label: "Golden Grid" },
  { href: "/golden-signals", label: "Golden Signals" },
  { href: "/golden-harvest", label: "Golden Harvest" },
  { href: "/m1-data", label: "M1 Data" },
  { href: "/data-series", label: "Data Series" },
  { href: "/tick-data", label: "Tick Data" },
  { href: "/demo-accounts", label: "Demo Accounts" },
  { href: "/research", label: "Alexior Research" },
  { href: "/news", label: "News" },
];

export default function SiteNav() {
  const pathname = usePathname();
  return <><nav className="site-nav" aria-label="Main menu">
    {/* Alexior brand (20 Dec pack): the X mark at the start of the page menu */}
    <span className="site-nav-mark" aria-hidden><img src="/brand/alexior_x_gold.png" alt="" width={44} height={24} /></span>
    {LINKS.map(({ href, label }) => {
      const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
      return <Link key={href} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>{label}</Link>;
    })}
  </nav><AlertBar /></>;
}
