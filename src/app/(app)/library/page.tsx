import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LibraryClient } from "@/components/LibraryClient";

export const metadata = { title: "Library · InkConvert" };

export default async function LibraryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: ready } = await supabase
    .from("hands")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "ready")
    .limit(1);
  if (!ready?.length) redirect("/onboarding?required=1");

  const { data: gens } = await supabase
    .from("generations")
    .select("id, created_at, input_text, settings, output_path")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(40);

  return <LibraryClient items={gens ?? []} />;
}
