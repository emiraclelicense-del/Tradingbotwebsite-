import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "eMiracle Bot | Trade Results",
  description: "Daily trading performance dashboard"
};

// 30 Dec: a page kept open (or kept by the browser) from before an update asks for program files that are gone: it stayed half drawn until a hard
// refresh. Such a file that does not load starts the page again, once a minute at most
const FRESH = `(function(){function go(){try{var k="reload-at",n=Date.now();if(n-(+sessionStorage.getItem(k)||0)<60000)return;sessionStorage.setItem(k,String(n))}catch(e){return}location.reload()}
addEventListener("error",function(e){var t=e.target,u=t&&(t.src||t.href);if(typeof u==="string"&&u.indexOf("/_next/static/")>0)go()},true);
addEventListener("unhandledrejection",function(e){var r=e.reason;if(r&&(r.name==="ChunkLoadError"||/Failed to load chunk|Loading chunk|dynamically imported module/i.test(String(r.message))))go()})})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><head><script dangerouslySetInnerHTML={{ __html: FRESH }} /></head><body>{children}</body></html>;
}
