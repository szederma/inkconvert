import { redirect } from "next/navigation";
import { AccountClient } from "@/components/AccountClient";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Account · InkConvert" };

export default async function AccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/account");

  const { data: acceptances } = await supabase
    .from("legal_acceptances")
    .select("document, version, accepted_at")
    .eq("user_id", user.id)
    .order("accepted_at", { ascending: false });

  return <AccountClient email={user.email ?? "your account"} acceptances={acceptances ?? []} />;
}
