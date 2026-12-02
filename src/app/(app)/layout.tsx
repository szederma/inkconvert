import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/legal/LegalLinks";
import { getHeaderState } from "@/lib/headerState";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { signedIn, ready, isAdmin } = await getHeaderState();

  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader signedIn={signedIn} ready={ready} isAdmin={isAdmin} />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-2 sm:px-6 md:px-8">{children}</div>
      <SiteFooter />
    </div>
  );
}
