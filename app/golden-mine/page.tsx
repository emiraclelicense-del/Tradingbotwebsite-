// Golden Mine, a private page: the frame around the files on the server (store.ts) with the site's menu, its own login and the list of saves
import type { Metadata } from "next";
import Mine from "./mine";

export const metadata: Metadata = { title: "Golden Mine", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function Page() { return <Mine />; }
