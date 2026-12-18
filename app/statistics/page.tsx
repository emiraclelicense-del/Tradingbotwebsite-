import { redirect } from "next/navigation";

// Kaiser 18 Dec: the Statistics page became the Golden Dashboard, the website's opening page (the connector's statistics tool keeps
// using stats.ts until it becomes golden_dashboard)
export default function StatisticsRedirect() {
  redirect("/");
}
