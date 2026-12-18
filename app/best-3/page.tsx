import { redirect } from "next/navigation";

// the Best 3 page became Statistics, and Statistics became the Golden Dashboard (the opening page)
export default function Best3Redirect() {
  redirect("/");
}
