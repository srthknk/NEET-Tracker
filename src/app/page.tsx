import { redirect } from "next/navigation";
import { TrackerDashboard } from "@/components/tracker-dashboard";
import { getSession } from "@/lib/session";

export default async function Home() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    redirect("/login");
  }

  return (
    <TrackerDashboard
      displayName={process.env.APP_DISPLAY_NAME ?? "Sarthak"}
    />
  );
}
