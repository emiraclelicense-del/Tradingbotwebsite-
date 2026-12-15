import { redirect } from "next/navigation";

// the Best 3 page is now Statistics
export default function Best3Redirect() {
  redirect("/statistics");
}
