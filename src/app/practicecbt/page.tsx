import { redirect } from "next/navigation";
import { PracticeCbtPage } from "@/components/practice-cbt-page";
import { getSession } from "@/lib/session";

export default async function PracticeCbtRoute() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    redirect("/login");
  }

  return (
    <PracticeCbtPage
      displayName={process.env.APP_DISPLAY_NAME ?? "Sarthak"}
    />
  );
}
