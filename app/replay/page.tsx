// Golden Replay moved into the Golden Dashboard (user 22 Dec): /replay opens the dashboard's Replay tab
import { redirect } from "next/navigation";

export default function ReplayPage() {
  redirect("/#replay");
}
