import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcceptTermsForm } from "@/components/legal/AcceptTermsForm";
import { missingAcceptances } from "@/lib/legal/acceptance";
import { LEGAL_DOCS, LEGAL_DOC_IDS } from "@/lib/legal/config";
import { safeNextPath } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Review our terms · InkConvert" };

export default async function AcceptTermsPage({ searchParams }: PageProps<"/accept-terms">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null, "/onboarding");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/accept-terms")}`);

  const missing = await missingAcceptances(supabase, user.id);
  if (!missing.length) redirect(next);

  const { count } = await supabase
    .from("legal_acceptances")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  const isUpdate = (count ?? 0) > 0;

  return (
    <div className="mx-auto w-full max-w-xl px-5 pb-20 pt-6 md:pt-12">
      <div className="panel space-y-6 p-6 sm:p-8">
        <div>
          <h1 className="font-display text-3xl text-ink">
            {isUpdate ? "We’ve updated our terms" : "Before you continue"}
          </h1>
          <p className="mt-2 leading-relaxed text-ink-muted">
            {isUpdate
              ? "Please review the updated documents below. You need to accept them to keep using InkConvert."
              : "Please review and accept our Terms of Service and Privacy Policy to use InkConvert."}
          </p>
        </div>

        <ul className="divide-y divide-line rounded-[12px] border border-line bg-white/60">
          {LEGAL_DOC_IDS.map((id) => {
            const doc = LEGAL_DOCS[id];
            return (
              <li key={id} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{doc.title}</p>
                  <p className="text-xs text-ink-faint">
                    Effective {doc.effective}
                    {missing.includes(id) && isUpdate ? " · Updated" : ""}
                  </p>
                </div>
                <a
                  href={doc.href}
                  target="_blank"
                  className="shrink-0 text-sm font-semibold text-accent underline-offset-2 hover:underline"
                >
                  Read
                </a>
              </li>
            );
          })}
        </ul>

        <AcceptTermsForm
          next={next}
          withAge={!isUpdate}
          versions={Object.fromEntries(LEGAL_DOC_IDS.map((id) => [id, LEGAL_DOCS[id].version]))}
        />
      </div>
    </div>
  );
}
