"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { clearDraft } from "@/lib/draft";

export function SignOutButton({ className = "", label = "Sign out" }: { className?: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={`rounded-full px-2.5 py-1.5 hover:bg-white/50 sm:px-3 ${className}`}
      onClick={async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        clearDraft();
        router.push("/");
        router.refresh();
      }}
    >
      {label}
    </button>
  );
}
