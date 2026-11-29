import { redirect } from "next/navigation";

/** One handwriting profile per account — first-time setup lives on /onboarding. */
export default function HandsPage() {
  redirect("/onboarding");
}
