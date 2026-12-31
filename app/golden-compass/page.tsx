// Golden Compass on its test address (31 Dec, team note: "put it on a test address first"): no menu item yet
import type { Metadata } from "next";
import Compass from "./compass";

export const metadata: Metadata = { title: "Golden Compass", robots: { index: false } };
export default function Page() { return <Compass />; }
